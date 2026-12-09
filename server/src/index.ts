/**
 * Hub reminders: a small Cloudflare Worker that sends web push notifications.
 *
 * The app works out what to remind you about (it has the tasks, calendar and prayer
 * settings) and uploads a list of { at, title, body } for the next two weeks. Once a
 * minute a cron trigger sends whatever falls due to every device that turned
 * reminders on.
 *
 * Only the Hub owner, and the users they allow (users.ts), can register a device: the app
 * proves who it is with its Dexie Cloud sign-in token, and each device then gets its own
 * key for later requests. Everything a device does is kept in its user's part of the store.
 */
import { ackPayments, deletePayLink, getPayments, newPayLink, pay, payLinkStatus } from './applepay'
import { bankCallback, bankClaim, bankDisconnect, bankStart, bankStatus, bankTransactions, type BankSignIn } from './bank'
import { ackHealthDays, deleteHealthLink, getHealthDays, healthLinkStatus, healthPost, newHealthLink } from './health'
import { ackInbox, capture, captureStatus, deleteCaptureToken, getInbox, newCaptureToken, proxyCalendar } from './extras'
import { AI_RUN_MAX_BODY, aiDraft, aiRun } from './ai'
import { gcalRoute } from './gcal'
import { MAIL_ACTIONS, isProvider, mailAct, mailCallback, mailClaim, mailDisconnect, mailKeepAlive, mailList, mailMessage, mailSend, mailStart, mailStatus, type MailAction, type MailSignIn } from './mail'
import { cronUsers, dropSignIn, forUser, isAllowed, isOwner, linkUser, listUser, ownerId, rootEnv, takeSignIn, tokenUser } from './users'
import { HttpError, MINUTE, allowedOrigins, getJson, json, parseJson, putJson, readBody, sameHex, sha256hex, type Env } from './util'
import { b64uDecode, b64uEncode, sendPush, type PushSubscriptionJSON, type Vapid } from './webpush'
import { whoopCallback, whoopClaim, whoopDisconnect, whoopKeepAlive, whoopStart, whoopSummary, type WhoopSignIn } from './whoop'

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
  /** Whose device it is (users.ts). Missing on the owner's devices from before Hub had more users. */
  uid?: string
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
    // Every half hour: keep everyone's Whoop and Outlook sign-ins fresh.
    if (Math.floor(controller.scheduledTime / MINUTE) % 30 === 0) ctx.waitUntil(keepAlive(env))
  },
}

async function keepAlive(env: Env): Promise<void> {
  const users = await cronUsers(env)
  const quietly = (p: Promise<void>) => p.catch((e) => console.warn('keep-alive failed', e))
  await Promise.all(users.flatMap((user) => [quietly(whoopKeepAlive(user)), quietly(mailKeepAlive(user))]))
}

async function route(req: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(req.url)
  const parts = pathname.split('/').filter(Boolean)
  const m = req.method

  if (m === 'GET' && parts.length === 0) return new Response('Hub reminders are running.\n')

  // Lets a signed-in device know whether it should upload the schedule (answers for the owner, as before).
  if (m === 'GET' && pathname === '/status') {
    const devices = await userDevices(env)
    return json({ active: devices.some((d) => d.sub), ai: !!env.ANTHROPIC_API_KEY })
  }

  if (m === 'POST' && pathname === '/devices') return register(req, env)

  // Secret links post into the Hub of whoever made them (users.ts finds whose link it is).
  // "Hey Siri, add to Hub": an Apple Shortcut posts to the secret capture link.
  if ((m === 'POST' || m === 'GET') && parts[0] === 'capture' && parts.length === 2) return capture(req, await linkUser(env, 'capture', parts[1]), parts[1])
  // Apple Pay auto-log: an iPhone automation posts each card tap to the secret pay link.
  if ((m === 'POST' || m === 'GET') && parts[0] === 'pay' && parts.length === 2) return pay(req, await linkUser(env, 'pay', parts[1]), parts[1])
  // Apple Health: an iPhone Shortcut posts the day's numbers to the secret health link (key in the query).
  if ((m === 'POST' || m === 'GET') && pathname === '/apple-health') return healthPost(req, await linkUser(env, 'health', new URL(req.url).searchParams.get('key') ?? ''))

  // Whoop sends the browser back here after you connect; the callback keeps what came back
  // for the app to claim (users.ts), since whoever approved may not be whoever started.
  if (m === 'GET' && pathname === '/whoop/callback') return whoopCallback(req, env)
  // …Google or Microsoft, after you connect your email.
  if (m === 'GET' && parts[0] === 'mail' && parts[2] === 'callback' && parts.length === 3 && isProvider(parts[1])) return mailCallback(req, env, parts[1])
  // …and the bank, after you approve the link.
  if (m === 'GET' && pathname === '/bank/callback') return bankCallback(req, env)
  // A sign-in that came back to a Hub that isn't signed in, so can't claim it: dropped.
  if (m === 'POST' && pathname === '/oauth/drop') {
    await dropSignIn(env, parseJson(await readBody(req)).code)
    return json({ ok: true })
  }

  // The app reports why turning reminders on failed (no personal data), to the Worker logs.
  if (m === 'POST' && pathname === '/report') {
    const text = (await req.text()).slice(0, 1500)
    console.warn('app report', text)
    return new Response(null, { status: 204 })
  }

  const { device, user } = await authDevice(req, env)
  return userRoute(req, user, device)
}

/** The routes behind device sign-in. `env` is the device's user's: all of it stays in their part of the store. */
async function userRoute(req: Request, env: Env, device: Device): Promise<Response> {
  const { pathname } = new URL(req.url)
  const parts = pathname.split('/').filter(Boolean)
  const m = req.method

  if (m === 'GET' && pathname === '/devices') {
    const devices = await userDevices(env)
    if (!devices.some((d) => d.id === device.id)) {
      // It dropped off its user's list (two devices registering at once): put it back.
      await listDevice(env, device.id)
      devices.push(device)
    }
    return json(devices.map((d) => ({ id: d.id, name: d.name, subscribed: !!d.sub, prayers: (d.prayers?.length ?? 0) > 0, me: d.id === device.id })))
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
  if (m === 'POST' && pathname === '/oauth/claim') return claimSignIn(env, parseJson(await readBody(req)))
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
  // Users other than the owner have a daily limit (ai.ts).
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
      await putDevice(env, device)
      // Back on the lists the cron goes by, if it dropped off them (two devices registering at once).
      await listDevice(env, device.id)
      await listUser(env)
      return json({ ok: true })
    }
    if (m === 'DELETE' && parts.length === 2) {
      await rootEnv(env).HUB.delete(deviceKey(device.id))
      await unlistDevice(env, device.id)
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
        await putDevice(env, device)
      }
      return json({ ok: res.status < 300, status: res.status, error: res.text })
    }
  }

  throw new HttpError(404, 'Not found')
}

/**
 * The app came back from a sign-in page with a claim code: the sign-in is finished (tokens
 * fetched and saved) only when this device's user started it (users.ts).
 */
async function claimSignIn(env: Env, body: Record<string, unknown>): Promise<Response> {
  const taken = await takeSignIn(env, body.code)
  if (taken === 'expired' || taken === 'other') return json({ result: taken })
  if (taken.kind === 'whoop') return json(await whoopClaim(env, taken.data as WhoopSignIn))
  if (taken.kind === 'mail') return json(await mailClaim(env, taken.data as MailSignIn))
  return json(await bankClaim(env, taken.data as BankSignIn))
}

/* ---------- Registering a device ---------- */

async function register(req: Request, env: Env): Promise<Response> {
  const token = /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '')?.[1]
  // Anyone who isn't the owner or on the allowed list gets the same answer as before Hub had more users.
  const uid = token ? await tokenUser(token, env) : null
  if (!uid) throw new HttpError(401, 'Sign in to sync on this device first.')
  const body = parseJson(await readBody(req)) as { name?: unknown }
  const key = b64uEncode(crypto.getRandomValues(new Uint8Array(32)))
  const device: Device = {
    id: crypto.randomUUID(),
    keyHash: await sha256hex(key),
    name: typeof body.name === 'string' ? body.name.slice(0, 40) : 'Device',
    createdAt: Date.now(),
    uid,
  }
  const user = forUser(env, uid)
  // Its own key first: if two devices register at once and one drops off its user's list, it
  // still signs in, and is put back on the list the next time it saves its settings.
  await putDevice(env, device)
  await listDevice(user, device.id)
  await listUser(user)
  return json({ id: device.id, key })
}

/** The device a request comes from, and its user's view of the store. */
async function authDevice(req: Request, env: Env): Promise<{ device: Device; user: Env }> {
  const m = /^Device ([\w-]+)\.([\w-]+)$/.exec(req.headers.get('Authorization') ?? '')
  if (!m) throw new HttpError(401, 'Not signed in')
  const device = await findDevice(env, m[1])
  if (!device || !sameHex(device.keyHash, await sha256hex(m[2]))) throw new HttpError(401, 'Unknown device')
  // Someone taken off the allowed list is signed out on all their devices (the app then finds it can't register).
  if (device.uid !== undefined && !isAllowed(env, device.uid)) throw new HttpError(401, 'Unknown device')
  return { device, user: forUser(env, deviceUser(env, device)) }
}

/* ---------- Sending what's due ---------- */

/** Sends everything due in the minute up to `now` (cron runs once a minute): each user's reminders to their own devices. */
export async function sendDue(env: Env, now: number): Promise<{ sent: number; failed: number }> {
  // One user's trouble (a broken record, a KV hiccup) mustn't stop everyone else's reminders.
  const settled = await Promise.allSettled((await cronUsers(env)).map((user) => sendDueFor(user, now)))
  const results = settled.flatMap((r) => {
    if (r.status === 'fulfilled') return [r.value]
    console.warn('cron: a user’s reminders failed', r.reason)
    return []
  })
  const sent = results.reduce((n, r) => n + r.sent, 0)
  const failed = results.reduce((n, r) => n + r.failed, 0)
  if (sent || failed) console.log('cron', { sent, failed })
  return { sent, failed }
}

async function sendDueFor(user: Env, now: number): Promise<{ sent: number; failed: number }> {
  // Runs can start a few seconds into the minute; reminders are on whole minutes, so
  // each run covers exactly the minute that just started and none is sent twice.
  const minute = Math.floor(now / MINUTE) * MINUTE
  const isDue = (r: Reminder) => r.at > minute - MINUTE && r.at <= minute
  const devices = (await userDevices(user)).filter((d) => d.sub)
  if (!devices.length) return { sent: 0, failed: 0 }
  const shared = ((await getSchedule(user))?.items ?? []).filter(isDue)
  const keys = vapid(user)
  let sent = 0
  let failed = 0
  /** Device id → its subscription that's gone. */
  const gone = new Map<string, string>()

  await Promise.all(
    devices.map(async (d) => {
      const sub = d.sub
      if (!sub) return
      const due = [...shared, ...(d.prayers ?? []).filter(isDue), ...(d.once ?? []).filter(isDue)]
        .sort((a, b) => a.at - b.at)
        .slice(0, MAX_PER_RUN)
      for (const r of due) {
        try {
          const res = await sendPush(sub, { title: r.title, body: r.body, url: r.url, tag: r.tag, badge: r.badge }, keys, { ttl: 1800 })
          if (res.gone) {
            gone.set(d.id, sub.endpoint)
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
  for (const [id, endpoint] of gone) {
    // Read again: the device may have changed its settings while the pushes went out, and
    // writing back the copy from the start would undo that.
    const fresh = await getDevice(user, id)
    if (fresh?.sub?.endpoint === endpoint) await putDevice(user, { ...fresh, sub: null })
  }
  return { sent, failed }
}

/* ---------- Storage ---------- */

// Each device is kept at device:<id> in the shared part of the store: a request names its
// device before anyone knows whose it is (the id is random and its key is checked), and the
// record says whose it is. Each user has the list of their devices' ids, 'device-ids', in
// their own part. Before, the owner's devices were all in one 'devices' map, so two devices
// registering at once could lose one; that map is copied over the first time it's needed.

const deviceKey = (id: string) => `device:${id}`

function getDevice(env: Env, id: string): Promise<Device | null> {
  return getJson<Device>(rootEnv(env), deviceKey(id))
}

function putDevice(env: Env, device: Device): Promise<void> {
  return putJson(rootEnv(env), deviceKey(device.id), device)
}

/** Whose device it is: the owner's devices from the old map don't say. */
function deviceUser(env: Env, device: Device): string {
  return device.uid ?? ownerId(env)
}

/** The device a request names (copying the owner's old map over first, if that hasn't happened yet). */
async function findDevice(env: Env, id: string): Promise<Device | null> {
  const device = await getDevice(env, id)
  if (device) return device
  if (await getJson<string[]>(rootEnv(env), 'device-ids')) return null
  return (await moveOwnerDevices(env)).old[id] ?? null
}

/**
 * Copies the owner's devices from the old 'devices' map to a key each, then writes their
 * list. Runs while the owner has no list yet. Running it twice is harmless: a device already
 * copied isn't overwritten, and none is left out. The map itself stays (it only loses devices
 * removed later), so the older server could still be put back.
 */
async function moveOwnerDevices(env: Env): Promise<{ ids: string[]; old: Devices }> {
  const root = rootEnv(env)
  const old = (await getJson<Devices>(root, 'devices')) ?? {}
  const list = Object.values(old).filter((d) => d && typeof d.id === 'string')
  for (const d of list) if ((await root.HUB.get(deviceKey(d.id))) === null) await putDevice(root, d)
  const ids = list.map((d) => d.id)
  await putJson(root, 'device-ids', ids)
  return { ids, old }
}

async function deviceIds(user: Env): Promise<string[]> {
  const ids = await getJson<string[]>(user, 'device-ids')
  if (ids || !isOwner(user)) return ids ?? []
  return (await moveOwnerDevices(user)).ids
}

/** A user's devices, oldest first (the owner's, for an env that isn't anyone's in particular). */
async function userDevices(user: Env): Promise<Device[]> {
  const uid = user.user?.id ?? ownerId(user)
  const found = await Promise.all((await deviceIds(user)).map((id) => getDevice(user, id)))
  return found.filter((d): d is Device => !!d && deviceUser(user, d) === uid)
}

/** Puts a device on its user's list, if it isn't on it. */
async function listDevice(user: Env, id: string): Promise<void> {
  const ids = await deviceIds(user)
  if (!ids.includes(id)) await putJson(user, 'device-ids', [...ids, id])
}

async function unlistDevice(user: Env, id: string): Promise<void> {
  const ids = await deviceIds(user)
  if (ids.includes(id)) await putJson(user, 'device-ids', ids.filter((x) => x !== id))
  if (!isOwner(user)) return
  // Out of the old map too, so that putting the older server back couldn't revive it.
  const root = rootEnv(user)
  const old = await getJson<Devices>(root, 'devices')
  if (old?.[id]) {
    delete old[id]
    await putJson(root, 'devices', old)
  }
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
