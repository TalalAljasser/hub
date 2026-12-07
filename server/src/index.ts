/**
 * Hub reminders: a small Cloudflare Worker that sends web push notifications.
 *
 * The app works out what to remind you about (it has the tasks, calendar and prayer
 * settings) and uploads a list of { at, title, body } for the next two weeks. Once a
 * minute a cron trigger sends whatever falls due to every device that turned
 * reminders on.
 *
 * Only the Hub owner can register a device: the app proves it with its Dexie Cloud
 * sign-in token, and each device then gets its own key for later requests.
 */
import { b64uDecode, b64uEncode, sendPush, type PushSubscriptionJSON, type Vapid } from './webpush'

interface KVNamespace {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
}

export interface Env {
  HUB: KVNamespace
  /** Dexie Cloud database the app syncs with. */
  DEXIE_URL: string
  /** Comma-separated origins allowed to call the API (the app's addresses). */
  ALLOWED_ORIGINS: string
  VAPID_PUBLIC_KEY: string
  VAPID_SUBJECT: string
  /** Secret: VAPID private key as JWK JSON. */
  VAPID_PRIVATE_JWK: string
  /** Secret: SHA-256 (hex) of the Dexie Cloud user id that owns this Hub. */
  OWNER_SUB_SHA256: string
  /** '1' only for local testing: lets a fake push service on localhost receive pushes. */
  ALLOW_LOCAL_PUSH?: string
}

export interface Reminder {
  at: number
  title: string
  body: string
  url: string
  tag: string
}

interface Device {
  id: string
  keyHash: string
  name: string
  createdAt: number
  sub?: PushSubscriptionJSON | null
  /** Prayer-time reminders, worked out on (and only sent to) this device. */
  prayers?: Reminder[]
}

type Devices = Record<string, Device>

interface Schedule {
  hash: string
  updatedAt: number
  items: Reminder[]
}

const MINUTE = 60_000
const MAX_ITEMS = 1500
const MAX_BODY = 512 * 1024
/** At most this many notifications per device per minute. */
const MAX_PER_RUN = 8

const PUSH_HOSTS = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/]

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    const path = new URL(req.url).pathname.replace(/\/devices\/[\w-]+/, '/devices/:id')
    try {
      const res = await route(req, env)
      console.log(req.method, path, res.status)
      return withHeaders(res, cors)
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500
      if (status === 500) console.error(e)
      console.log(req.method, path, status, e instanceof Error ? e.message : '')
      return withHeaders(json({ error: e instanceof Error ? e.message : 'Error' }, status), cors)
    }
  },

  async scheduled(controller: { scheduledTime: number }, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(sendDue(env, controller.scheduledTime))
  },
}

async function route(req: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(req.url)
  const parts = pathname.split('/').filter(Boolean)
  const m = req.method

  if (m === 'GET' && parts.length === 0) return new Response('Hub reminders are running.\n')

  // Lets a signed-in device know whether it should upload the schedule.
  if (m === 'GET' && pathname === '/status') {
    const devices = await getDevices(env)
    return json({ active: Object.values(devices).some((d) => d.sub) })
  }

  if (m === 'POST' && pathname === '/devices') return register(req, env)

  // The app reports why turning reminders on failed (no personal data), to the Worker logs.
  if (m === 'POST' && pathname === '/report') {
    const text = (await req.text()).slice(0, 1500)
    console.warn('app report', text)
    return new Response(null, { status: 204 })
  }

  const { device, devices } = await authDevice(req, env)

  if (m === 'GET' && pathname === '/devices') {
    return json(
      Object.values(devices).map((d) => ({ id: d.id, name: d.name, subscribed: !!d.sub, prayers: (d.prayers?.length ?? 0) > 0, me: d.id === device.id })),
    )
  }

  if (m === 'PUT' && pathname === '/schedule') {
    const text = await readBody(req)
    const items = validReminders((parseJson(text) as { items?: unknown }).items)
    const hash = await sha256hex(JSON.stringify(items))
    const current = await getSchedule(env)
    // Both devices upload the same schedule after a sync; only write when it changed.
    if (current?.hash !== hash) await env.HUB.put('schedule', JSON.stringify({ hash, updatedAt: Date.now(), items } satisfies Schedule))
    return json({ ok: true, count: items.length, changed: current?.hash !== hash })
  }

  if (parts[0] === 'devices' && parts[1] === device.id) {
    if (m === 'PUT' && parts.length === 2) {
      const body = parseJson(await readBody(req)) as { sub?: unknown; prayers?: unknown; name?: unknown }
      if ('sub' in body) device.sub = body.sub === null ? null : validSubscription(body.sub, env)
      if ('prayers' in body) device.prayers = body.prayers === null ? [] : validReminders(body.prayers)
      if (typeof body.name === 'string') device.name = body.name.slice(0, 40)
      await putDevices(env, devices)
      return json({ ok: true })
    }
    if (m === 'DELETE' && parts.length === 2) {
      delete devices[device.id]
      await putDevices(env, devices)
      return json({ ok: true })
    }
    if (m === 'POST' && parts[2] === 'test') {
      if (!device.sub) throw new HttpError(409, 'Reminders are off on this device.')
      const res = await sendPush(
        device.sub,
        { title: 'Reminders are on', body: 'Hub will remind you here.', url: '#/settings', tag: 'hub-test' },
        vapid(env),
        { ttl: 300 },
      )
      console.log('test push', new URL(device.sub.endpoint).host, res.status, res.text ?? '')
      if (res.gone) {
        device.sub = null
        await putDevices(env, devices)
      }
      return json({ ok: res.status < 300, status: res.status, error: res.text })
    }
  }

  throw new HttpError(404, 'Not found')
}

/* ---------- Registering a device ---------- */

async function register(req: Request, env: Env): Promise<Response> {
  const token = /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '')?.[1]
  if (!token || !(await isOwnerToken(token, env))) throw new HttpError(401, 'Sign in to sync on this device first.')
  const body = parseJson(await readBody(req)) as { name?: unknown }
  const key = b64uEncode(crypto.getRandomValues(new Uint8Array(32)))
  const device: Device = {
    id: crypto.randomUUID(),
    keyHash: await sha256hex(key),
    name: typeof body.name === 'string' ? body.name.slice(0, 40) : 'Device',
    createdAt: Date.now(),
  }
  const devices = await getDevices(env)
  devices[device.id] = device
  await putDevices(env, devices)
  return json({ id: device.id, key })
}

/**
 * Is this a genuine Dexie Cloud token for the Hub owner? The claims are checked here,
 * then Dexie Cloud itself confirms the signature: a valid token gets "not found" for a
 * made-up object, a forged or expired one gets 401.
 */
async function isOwnerToken(token: string, env: Env): Promise<boolean> {
  const parts = token.split('.')
  if (parts.length !== 3) return false
  let claims: { sub?: unknown; aud?: unknown; exp?: unknown }
  try {
    claims = JSON.parse(new TextDecoder().decode(b64uDecode(parts[1])))
  } catch {
    return false
  }
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (!aud.includes(env.DEXIE_URL)) return false
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now()) return false
  if (typeof claims.sub !== 'string' || (await sha256hex(claims.sub)) !== env.OWNER_SUB_SHA256.trim().toLowerCase()) return false
  const res = await fetch(`${env.DEXIE_URL}/my/lists/hub-push-check`, { headers: { Authorization: `Bearer ${token}` } })
  return res.status === 404 || res.status === 200
}

async function authDevice(req: Request, env: Env): Promise<{ device: Device; devices: Devices }> {
  const m = /^Device ([\w-]+)\.([\w-]+)$/.exec(req.headers.get('Authorization') ?? '')
  if (!m) throw new HttpError(401, 'Not signed in')
  const devices = await getDevices(env)
  const device = devices[m[1]]
  if (!device || device.keyHash !== (await sha256hex(m[2]))) throw new HttpError(401, 'Unknown device')
  return { device, devices }
}

/* ---------- Sending what's due ---------- */

/** Sends everything due in the minute up to `now` (cron runs once a minute). */
export async function sendDue(env: Env, now: number): Promise<{ sent: number; failed: number }> {
  // Runs can start a few seconds into the minute; reminders are on whole minutes, so
  // each run covers exactly the minute that just started and none is sent twice.
  const minute = Math.floor(now / MINUTE) * MINUTE
  const isDue = (r: Reminder) => r.at > minute - MINUTE && r.at <= minute
  const [schedule, devices] = await Promise.all([getSchedule(env), getDevices(env)])
  const shared = (schedule?.items ?? []).filter(isDue)
  const keys = vapid(env)
  let sent = 0
  let failed = 0
  let changed = false

  await Promise.all(
    Object.values(devices).map(async (d) => {
      const sub = d.sub
      if (!sub) return
      const due = [...shared, ...(d.prayers ?? []).filter(isDue)].sort((a, b) => a.at - b.at).slice(0, MAX_PER_RUN)
      for (const r of due) {
        try {
          const res = await sendPush(sub, { title: r.title, body: r.body, url: r.url, tag: r.tag }, keys, { ttl: 1800 })
          if (res.gone) {
            d.sub = null
            changed = true
            return
          }
          if (res.status < 300) sent++
          else {
            failed++
            console.warn('push failed', res.status, res.text)
          }
        } catch (e) {
          failed++
          console.warn('push error', e)
        }
      }
    }),
  )
  if (changed) await putDevices(env, devices)
  if (sent || failed) console.log('cron', { sent, failed })
  return { sent, failed }
}

/* ---------- Storage ---------- */

async function getDevices(env: Env): Promise<Devices> {
  const raw = await env.HUB.get('devices')
  return raw ? (JSON.parse(raw) as Devices) : {}
}

function putDevices(env: Env, devices: Devices) {
  return env.HUB.put('devices', JSON.stringify(devices))
}

async function getSchedule(env: Env): Promise<Schedule | null> {
  const raw = await env.HUB.get('schedule')
  return raw ? (JSON.parse(raw) as Schedule) : null
}

/* ---------- Validation ---------- */

function validReminders(v: unknown): Reminder[] {
  if (!Array.isArray(v)) throw new HttpError(400, 'items must be a list')
  if (v.length > MAX_ITEMS) throw new HttpError(400, 'Too many reminders')
  const cutoff = Date.now() - 10 * MINUTE
  const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '')
  return v
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && typeof r.at === 'number' && Number.isFinite(r.at))
    .filter((r) => (r.at as number) > cutoff)
    .map((r) => ({
      at: r.at as number,
      title: str(r.title, 120) || 'Hub',
      body: str(r.body, 400),
      url: str(r.url, 120).startsWith('#') ? str(r.url, 120) : '#/',
      tag: str(r.tag, 80),
    }))
}

function validSubscription(v: unknown, env: Env): PushSubscriptionJSON {
  const s = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  if (!s || typeof s.endpoint !== 'string' || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') {
    throw new HttpError(400, 'Bad subscription')
  }
  let url: URL
  try {
    url = new URL(s.endpoint)
  } catch {
    throw new HttpError(400, 'Bad subscription endpoint')
  }
  const local = env.ALLOW_LOCAL_PUSH === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  if (!local && (url.protocol !== 'https:' || !PUSH_HOSTS.some((re) => re.test(url.hostname)))) {
    throw new HttpError(400, 'Unknown push service')
  }
  if (b64uDecode(s.keys.p256dh).length !== 65 || b64uDecode(s.keys.auth).length < 16) throw new HttpError(400, 'Bad subscription keys')
  return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }
}

/* ---------- Helpers ---------- */

function vapid(env: Env): Vapid {
  return { publicKey: env.VAPID_PUBLIC_KEY, privateJwk: JSON.parse(env.VAPID_PRIVATE_JWK) as JsonWebKey, subject: env.VAPID_SUBJECT }
}

async function readBody(req: Request): Promise<string> {
  const text = await req.text()
  if (text.length > MAX_BODY) throw new HttpError(413, 'Too large')
  return text
}

function parseJson(text: string): unknown {
  try {
    const v = JSON.parse(text || '{}')
    if (v && typeof v === 'object') return v
  } catch {
    /* fall through */
  }
  throw new HttpError(400, 'Expected JSON')
}

async function sha256hex(s: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim())
  if (!allowed.includes(origin)) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function withHeaders(res: Response, headers: Record<string, string>): Response {
  const out = new Response(res.body, res)
  for (const [k, v] of Object.entries(headers)) out.headers.set(k, v)
  return out
}
