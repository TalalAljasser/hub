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
import { ackPayments, deletePayLink, getPayments, newPayLink, pay, payLinkStatus } from './applepay'
import { bankCallback, bankDisconnect, bankStart, bankStatus, bankTransactions } from './bank'
import { ackHealthDays, deleteHealthLink, getHealthDays, healthLinkStatus, healthPost, newHealthLink } from './health'
import { ackInbox, capture, captureStatus, deleteCaptureToken, getInbox, newCaptureToken, proxyCalendar } from './extras'
import { AI_RUN_MAX_BODY, aiDraft, aiRun } from './ai'
import { gcalRoute } from './gcal'
import { MAIL_ACTIONS, isProvider, mailAct, mailCallback, mailDisconnect, mailKeepAlive, mailList, mailMessage, mailSend, mailStart, mailStatus, type MailAction } from './mail'
import { HttpError, MINUTE, allowedOrigins, json, parseJson, readBody, sha256hex, type Env } from './util'
import { b64uDecode, b64uEncode, sendPush, type PushSubscriptionJSON, type Vapid } from './webpush'
import { whoopCallback, whoopDisconnect, whoopKeepAlive, whoopStart, whoopSummary } from './whoop'

export type { Env }

export interface Reminder {
  at: number
  title: string
  body: string
  url: string
  tag: string
  /** Number to show on the app icon. */
  badge?: number
}

interface Device {
  id: string
  keyHash: string
  name: string
  createdAt: number
  sub?: PushSubscriptionJSON | null
  /** Prayer-time reminders, worked out on (and only sent to) this device. */
  prayers?: Reminder[]
  /** One-off reminders for this device only (e.g. the end of a focus session). */
  once?: Reminder[]
}

type Devices = Record<string, Device>

interface Schedule {
  hash: string
  updatedAt: number
  items: Reminder[]
}

const MAX_ITEMS = 1500
/** At most this many notifications per device per minute. */
const MAX_PER_RUN = 8

const PUSH_HOSTS = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/]

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    const path = new URL(req.url).pathname.replace(/\/devices\/[\w-]+/, '/devices/:id').replace(/\/capture\/.+/, '/capture/:token').replace(/\/pay\/.+/, '/pay/:token').replace(/\/message\/[^/]+/, '/message/:id')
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
    // Every half hour: keep the Whoop sign-in fresh.
    if (Math.floor(controller.scheduledTime / MINUTE) % 30 === 0) {
      ctx.waitUntil(whoopKeepAlive(env))
      ctx.waitUntil(mailKeepAlive(env))
    }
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
    return json({ active: Object.values(devices).some((d) => d.sub), ai: !!env.ANTHROPIC_API_KEY })
  }

  if (m === 'POST' && pathname === '/devices') return register(req, env)

  // "Hey Siri, add to Hub": an Apple Shortcut posts to the secret capture link.
  if ((m === 'POST' || m === 'GET') && parts[0] === 'capture' && parts.length === 2) return capture(req, env, parts[1])
  // Apple Pay auto-log: an iPhone automation posts each card tap to the secret pay link.
  if ((m === 'POST' || m === 'GET') && parts[0] === 'pay' && parts.length === 2) return pay(req, env, parts[1])
  // Apple Health: an iPhone Shortcut posts the day's numbers to the secret health link (key in the query).
  if ((m === 'POST' || m === 'GET') && pathname === '/apple-health') return healthPost(req, env)

  // Whoop sends the browser back here after you connect.
  if (m === 'GET' && pathname === '/whoop/callback') return whoopCallback(req, env)
  // …Google or Microsoft, after you connect your email.
  if (m === 'GET' && parts[0] === 'mail' && parts[2] === 'callback' && parts.length === 3 && isProvider(parts[1])) return mailCallback(req, env, parts[1])
  // …and the bank, after you approve the link.
  if (m === 'GET' && pathname === '/bank/callback') return bankCallback(req, env)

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

  const origin = new URL(req.url).origin
  if (pathname === '/capture-link') {
    if (m === 'GET') return captureStatus(env)
    if (m === 'POST') return newCaptureToken(env, origin)
    if (m === 'DELETE') return deleteCaptureToken(env)
  }
  if (m === 'GET' && pathname === '/inbox') return getInbox(env)
  if (m === 'POST' && pathname === '/inbox/ack') return ackInbox(env, parseJson(await readBody(req)))
  if (m === 'GET' && pathname === '/ical') return proxyCalendar(new URL(req.url).searchParams.get('url'))
  // Roughly where this device is (Cloudflare's guess from its IP), so Hub can set prayer
  // times and weather without asking. The app lets you switch to exact GPS.
  if (m === 'GET' && pathname === '/whereami') {
    const cf = (req as Request & { cf?: Record<string, unknown> }).cf ?? {}
    const lat = Number(cf.latitude)
    const lng = Number(cf.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new HttpError(404, 'Location unknown')
    return json({ lat, lng, city: typeof cf.city === 'string' ? cf.city : '', country: typeof cf.country === 'string' ? cf.country : '', timezone: typeof cf.timezone === 'string' ? cf.timezone : '' })
  }
  if (m === 'POST' && pathname === '/whoop/start') return whoopStart(env, origin, parseJson(await readBody(req)))
  if (m === 'GET' && pathname === '/whoop/summary') return whoopSummary(env)
  if (m === 'DELETE' && pathname === '/whoop') return whoopDisconnect(env)
  if (pathname === '/pay-link') {
    if (m === 'GET') return payLinkStatus(env)
    if (m === 'POST') return newPayLink(env, origin)
    if (m === 'DELETE') return deletePayLink(env)
  }
  if (m === 'GET' && pathname === '/payments') return getPayments(env)
  if (m === 'POST' && pathname === '/payments/ack') return ackPayments(env, parseJson(await readBody(req)))
  if (pathname === '/health-link') {
    if (m === 'GET') return healthLinkStatus(env)
    if (m === 'POST') return newHealthLink(env, origin)
    if (m === 'DELETE') return deleteHealthLink(env)
  }
  if (m === 'GET' && pathname === '/health-days') return getHealthDays(env)
  if (m === 'POST' && pathname === '/health-days/ack') return ackHealthDays(env, parseJson(await readBody(req)))
  if (m === 'POST' && pathname === '/ai/draft') return aiDraft(env, parseJson(await readBody(req)))
  if (m === 'POST' && pathname === '/ai/run') return aiRun(env, parseJson(await readBody(req, AI_RUN_MAX_BODY)))
  if (parts[0] === 'mail') {
    if (m === 'GET' && parts.length === 2 && parts[1] === 'status') return mailStatus(env)
    const p = parts[1]
    if (isProvider(p)) {
      if (m === 'POST' && parts[2] === 'start' && parts.length === 3) return mailStart(env, origin, p, parseJson(await readBody(req)))
      if (m === 'DELETE' && parts.length === 2) return mailDisconnect(env, p)
      if (m === 'GET' && parts[2] === 'list' && parts.length === 3) return mailList(env, p, new URL(req.url).searchParams.get('page'))
      if (m === 'POST' && parts[2] === 'send' && parts.length === 3) return mailSend(env, p, parseJson(await readBody(req)))
      if (parts[2] === 'message' && parts.length >= 4) {
        const id = decodeURIComponent(parts[3])
        if (m === 'GET' && parts.length === 4) return mailMessage(env, p, id)
        if (m === 'POST' && parts.length === 5 && MAIL_ACTIONS.includes(parts[4] as MailAction)) return mailAct(env, p, id, parts[4] as MailAction)
      }
    }
  }
  // Google Calendar: calendars, events, and allowing calendar access (gcal.ts).
  if (parts[0] === 'gcal') {
    const res = await gcalRoute(req, env, origin)
    if (res) return res
  }
  if (m === 'GET' && pathname === '/bank/status') return bankStatus(env)
  if (m === 'POST' && pathname === '/bank/start') return bankStart(env, origin, parseJson(await readBody(req)))
  if (m === 'GET' && pathname === '/bank/transactions') return bankTransactions(req, env)
  if (m === 'DELETE' && pathname === '/bank') return bankDisconnect(env)

  if (parts[0] === 'devices' && parts[1] === device.id) {
    if (m === 'PUT' && parts.length === 2) {
      const body = parseJson(await readBody(req))
      if ('sub' in body) device.sub = body.sub === null ? null : validSubscription(body.sub, env)
      if ('prayers' in body) device.prayers = body.prayers === null ? [] : validReminders(body.prayers)
      if ('once' in body) device.once = body.once === null ? [] : validReminders(body.once).slice(0, 50)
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
  const gone = new Set<string>()

  await Promise.all(
    Object.values(devices).map(async (d) => {
      const sub = d.sub
      if (!sub) return
      const due = [...shared, ...(d.prayers ?? []).filter(isDue), ...(d.once ?? []).filter(isDue)]
        .sort((a, b) => a.at - b.at)
        .slice(0, MAX_PER_RUN)
      for (const r of due) {
        try {
          const res = await sendPush(sub, { title: r.title, body: r.body, url: r.url, tag: r.tag, badge: r.badge }, keys, { ttl: 1800 })
          if (res.gone) {
            gone.add(sub.endpoint)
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
  if (gone.size) {
    // Read again: a device may have registered or changed its settings while the pushes went
    // out, and writing back the copy from the start would undo that (or drop the new device).
    const fresh = await getDevices(env)
    for (const d of Object.values(fresh)) if (d.sub && gone.has(d.sub.endpoint)) d.sub = null
    await putDevices(env, fresh)
  }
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
      ...(typeof r.badge === 'number' && Number.isFinite(r.badge) ? { badge: Math.max(0, Math.min(999, Math.round(r.badge))) } : {}),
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

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  if (!allowedOrigins(env).includes(origin)) return {}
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
