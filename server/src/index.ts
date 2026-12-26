/**
 * The Hub server: a Cloudflare Worker for what the app can't do on its own: reminders as
 * web push notifications, AI, and connections to email, calendars, Whoop and banks.
 *
 * The app works out what to remind you about (it has the tasks, calendar and prayer
 * settings) and uploads a list of { at, title, body } for the next two weeks. Once a
 * minute a cron trigger sends whatever falls due to every device that turned reminders on.
 *
 * Anyone signed in to Hub's sync can use it: the app proves who it is with its Dexie Cloud
 * sign-in token, and each device then gets its own key for later requests. Everything a
 * device does is kept in its user's part of the store (users.ts); devices, reminders and AI
 * counts are in D1 (devices.ts, limits.ts).
 */
import { deleteAccount } from './account'
import { aiRoute } from './ai'
import { keyRoute, keyStatus, ownKeysOn } from './aikeys'
import { ackPayments, deletePayLink, getPayments, newPayLink, pay, payLinkStatus } from './applepay'
import { bankCallback, bankClaim, bankConfigured, bankDisconnect, bankStart, bankStatus, bankTransactions, type BankSignIn } from './bank'
import { deleteBrief, getBrief, putBrief, sendBriefs } from './brief'
import {
  addDevice,
  deleteDevice,
  dropSubscription,
  dueReminders,
  forgetScheduleIfUnheard,
  getDevice,
  hasPushDevice,
  replaceReminders,
  saveDevice,
  tidy,
  userDevices,
  vapid,
  type Device,
  type Reminder,
} from './devices'
import { crashReport } from './crash'
import { ackHealthDays, deleteHealthLink, getHealthDays, healthLinkStatus, healthPost, newHealthLink } from './health'
import { ackInbox, capture, captureStatus, deleteCaptureToken, getInbox, newCaptureToken, proxyCalendar } from './extras'
import { gcalRoute } from './gcal'
import { aiPaused } from './limits'
import { MAIL_ACTIONS, isProvider, mailAct, mailCallback, mailClaim, mailConfigured, mailDisconnect, mailKeepAlive, mailList, mailMessage, mailSend, mailStart, mailStatus, type MailAction, type MailSignIn } from './mail'
import { ensureMigrated } from './migrate'
import { TEST_PUSH } from './prompts'
import { PROVIDER_IDS, providerOpen, type ProviderId } from './providers'
import { bearer, dropSignIn, forUser, linkUser, takeSignIn, tokenUser } from './users'
import { HttpError, MINUTE, allowedOrigins, json, parseJson, readBody, sameHex, sha256hex, type Env } from './util'
import { b64uDecode, b64uEncode, sendPush, type PushSubscriptionJSON } from './webpush'
import { whoopCallback, whoopClaim, whoopConfigured, whoopDisconnect, whoopKeepAlive, whoopStart, whoopSummary, type WhoopSignIn } from './whoop'

export type { Env, Reminder }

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
      // Until the older store is moved across, devices aren't in D1 yet: answering "unknown
      // device" would sign them out, so wait instead.
      await ensureMigrated(env).catch(() => {
        throw new HttpError(503, 'The Hub server is updating. Try again in a minute.')
      })
      const res = await route(req, env)
      console.log(req.method, path, res.status)
      return withHeaders(res, cors)
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500
      if (status === 500) console.error(e)
      console.log(req.method, path, status, e instanceof Error ? e.message : '')
      const code = e instanceof HttpError && e.code ? { code: e.code } : {}
      return withHeaders(json({ error: e instanceof Error ? e.message : 'Error', ...code }, status), cors)
    }
  },

  async scheduled(controller: { scheduledTime: number }, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    const now = controller.scheduledTime
    const minute = Math.floor(now / MINUTE)
    ctx.waitUntil(
      (async () => {
        await ensureMigrated(env)
        await Promise.all([
          sendDue(env, now),
          sendBriefs(env, now).catch((e: unknown) => console.warn('briefs failed', e)),
          // Every half hour: keep everyone's Whoop and Outlook sign-ins fresh.
          minute % 30 === 0 ? keepAlive(env) : null,
          // Every hour: clear out what's past.
          minute % 60 === 7 ? tidy(env.DB, now).catch((e: unknown) => console.warn('tidy failed', e)) : null,
        ])
      })(),
    )
  },
}

/** The users with Whoop or Outlook connected (D1 connections), each signed in afresh if needed. */
async function keepAlive(env: Env): Promise<void> {
  const { results } = await env.DB.prepare('SELECT uid, provider FROM connections').all<{ uid: string; provider: string }>()
  const quietly = (p: Promise<void>) => p.catch((e: unknown) => console.warn('keep-alive failed', e))
  await Promise.all(
    results.map(async ({ uid, provider }) => {
      const user = forUser(env, uid)
      const key = provider === 'whoop' ? 'whoop' : 'mail:microsoft'
      if (!(await user.HUB.get(key))) return forget(env, uid, provider)
      await quietly(provider === 'whoop' ? whoopKeepAlive(user) : mailKeepAlive(user))
    }),
  )
}

function remember(env: Env, uid: string, provider: 'whoop' | 'microsoft'): Promise<unknown> {
  return env.DB.prepare('INSERT OR IGNORE INTO connections (uid, provider) VALUES (?1, ?2)').bind(uid, provider).run()
}

async function forget(env: Env, uid: string, provider: string): Promise<void> {
  await env.DB.prepare('DELETE FROM connections WHERE uid = ?1 AND provider = ?2').bind(uid, provider).run()
}

async function route(req: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(req.url)
  const parts = pathname.split('/').filter(Boolean)
  const m = req.method

  if (m === 'GET' && parts.length === 0) return new Response('Hub server is running.\n')

  // What this server offers; signed in (a device key), also what this user has and may use.
  if (m === 'GET' && pathname === '/status') {
    if (!req.headers.get('Authorization')) return json(await publicStatus(env))
    const { device, user } = await authDevice(req, env)
    return json(await userStatus(user, device))
  }

  if (m === 'POST' && pathname === '/devices') return register(req, env)
  if (m === 'POST' && pathname === '/account/delete') return deleteAccount(req, env)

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

  // Crash reports, from people who turned them on: to the Worker logs (crash.ts).
  if (m === 'POST' && pathname === '/crash') return crashReport(req, env)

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
  const uid = env.user!.id

  if (m === 'GET' && pathname === '/devices') {
    const devices = await userDevices(env.DB, uid)
    return json(devices.map((d) => ({ id: d.id, name: d.name, subscribed: !!d.sub, prayers: d.prayers, me: d.id === device.id })))
  }

  if (m === 'PUT' && pathname === '/schedule') {
    const items = validReminders((parseJson(await readBody(req)) as { items?: unknown }).items)
    // Kept only while one of the user's devices can receive them.
    if (!(await hasPushDevice(env.DB, uid))) {
      await forgetScheduleIfUnheard(env.DB, uid)
      return json({ ok: true, count: items.length, changed: false })
    }
    const hash = await sha256hex(JSON.stringify(items))
    const current = await env.DB.prepare('SELECT hash FROM schedules WHERE uid = ?1').bind(uid).first<{ hash: string }>()
    // Both devices upload the same schedule after a sync; only write when it changed.
    const changed = current?.hash !== hash
    if (changed) {
      await replaceReminders(env.DB, uid, '', 'schedule', items)
      await env.DB.prepare('INSERT INTO schedules (uid, hash, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (uid) DO UPDATE SET hash = excluded.hash, updated_at = excluded.updated_at')
        .bind(uid, hash, Date.now())
        .run()
    }
    return json({ ok: true, count: items.length, changed })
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
  if (m === 'DELETE' && pathname === '/whoop') {
    await forget(env, uid, 'whoop')
    return whoopDisconnect(env)
  }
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
  // AI: runs on the user's own Claude key, within each device's rate limits; the owner's cost is recorded by month (limits.ts).
  if (m === 'POST' && pathname === '/ai/draft') return aiRoute(req, env, device.id, 'draft')
  if (m === 'POST' && pathname === '/ai/run') return aiRoute(req, env, device.id, 'run')
  if (pathname === '/ai/key') {
    if (m === 'GET') return json(await keyStatus(env))
    if (m === 'PUT' || m === 'DELETE') return keyRoute(req, env, async () => parseJson(await readBody(req, 4096)))
  }
  if (pathname === '/brief') {
    if (m === 'GET') return getBrief(env)
    if (m === 'PUT') return putBrief(env, parseJson(await readBody(req, 128 * 1024)))
    if (m === 'DELETE') return deleteBrief(env)
  }
  if (parts[0] === 'mail') {
    if (m === 'GET' && parts.length === 2 && parts[1] === 'status') return mailStatus(env)
    const p = parts[1]
    if (isProvider(p)) {
      if (m === 'POST' && parts[2] === 'start' && parts.length === 3) return mailStart(env, origin, p, parseJson(await readBody(req)))
      if (m === 'DELETE' && parts.length === 2) {
        if (p === 'microsoft') await forget(env, uid, 'microsoft')
        return mailDisconnect(env, p)
      }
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
      if (typeof body.name === 'string') device.name = body.name.slice(0, 40)
      await saveDevice(env.DB, device)
      if ('prayers' in body) await replaceReminders(env.DB, uid, device.id, 'prayer', body.prayers === null ? [] : validReminders(body.prayers))
      if ('once' in body) await replaceReminders(env.DB, uid, device.id, 'once', body.once === null ? [] : validReminders(body.once).slice(0, 50))
      if (!device.sub) await forgetScheduleIfUnheard(env.DB, uid)
      return json({ ok: true })
    }
    if (m === 'DELETE' && parts.length === 2) {
      await deleteDevice(env.DB, uid, device.id)
      await forgetScheduleIfUnheard(env.DB, uid)
      return json({ ok: true })
    }
    if (m === 'POST' && parts[2] === 'test') {
      if (!device.sub) throw new HttpError(409, 'Reminders are off on this device.')
      // Older apps send nothing: they get English.
      const lang = parseJson(await readBody(req)).lang === 'ar' ? 'ar' : 'en'
      const res = await sendPush(device.sub, { ...TEST_PUSH[lang], url: '#/settings', tag: 'hub-test' }, vapid(env), { ttl: 300 })
      console.log('test push', new URL(device.sub.endpoint).host, res.status, res.text ?? '')
      if (res.gone) await dropSubscription(env.DB, device.id, device.sub.endpoint)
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
  const uid = env.user!.id
  if (taken.kind === 'whoop') {
    const done = await whoopClaim(env, taken.data as WhoopSignIn)
    if (done.result === 'connected') await remember(env, uid, 'whoop')
    return json(done)
  }
  if (taken.kind === 'mail') {
    const s = taken.data as MailSignIn
    const done = await mailClaim(env, s)
    if (s.p === 'microsoft' && done.result === 'connected') await remember(env, uid, 'microsoft')
    return json(done)
  }
  return json(await bankClaim(env, taken.data as BankSignIn))
}

/* ---------- What the server offers ---------- */

function configured(env: Env, p: ProviderId): boolean {
  if (p === 'gmail' || p === 'gcal') return mailConfigured(env, 'google')
  if (p === 'outlook') return mailConfigured(env, 'microsoft')
  if (p === 'whoop') return whoopConfigured(env)
  return bankConfigured(env)
}

/** Which connections this user can start (set up on the server, and open to them). */
function providers(env: Env): Record<ProviderId, boolean> {
  return Object.fromEntries(PROVIDER_IDS.map((p) => [p, configured(env, p) && providerOpen(env, p)])) as Record<ProviderId, boolean>
}

/** For anyone: is AI set up, and which connections are open to everyone. */
async function publicStatus(env: Env) {
  return { active: false, ai: aiOn(env), aiPaused: aiPaused(env), providers: providers(env) }
}

/** AI can be used here: users can add their own keys (or, for the owner, the server has one). */
function aiOn(env: Env): boolean {
  return ownKeysOn(env) || !!env.ANTHROPIC_API_KEY
}

/** For a signed-in device: also whether its user has reminders on somewhere, and which Claude key their AI uses. */
async function userStatus(env: Env, device: Device) {
  const user = env.user!
  const [active, key] = await Promise.all([hasPushDevice(env.DB, user.id), keyStatus(env)])
  return {
    active,
    device: device.id,
    ai: aiOn(env),
    aiPaused: aiPaused(env) && !user.owner,
    providers: providers(env),
    aiKey: key.key,
    ...(key.hint ? { aiKeyHint: key.hint } : {}),
  }
}

/* ---------- Registering a device ---------- */

async function register(req: Request, env: Env): Promise<Response> {
  const token = bearer(req)
  const who = token ? await tokenUser(token, env) : null
  if (!who) throw new HttpError(401, 'Sign in to sync on this device first.')
  const body = parseJson(await readBody(req)) as { name?: unknown }
  const key = b64uEncode(crypto.getRandomValues(new Uint8Array(32)))
  const device: Device = {
    id: crypto.randomUUID(),
    uid: who.uid,
    keyHash: await sha256hex(key),
    name: typeof body.name === 'string' ? body.name.slice(0, 40) : 'Device',
    createdAt: Date.now(),
    sub: null,
  }
  if (!(await addDevice(env.DB, device))) throw new HttpError(409, 'Too many devices have reminders on. Turn them off on one you no longer use.')
  return json({ id: device.id, key })
}

/** The device a request comes from, and its user's view of the store. */
async function authDevice(req: Request, env: Env): Promise<{ device: Device; user: Env }> {
  const m = /^Device ([\w-]+)\.([\w-]+)$/.exec(req.headers.get('Authorization') ?? '')
  if (!m) throw new HttpError(401, 'Not signed in')
  const device = await getDevice(env.DB, m[1])
  if (!device || !sameHex(device.keyHash, await sha256hex(m[2]))) throw new HttpError(401, 'Unknown device')
  return { device, user: forUser(env, device.uid) }
}

/* ---------- Sending what's due ---------- */

/** Sends everything due in the minute up to `now` (cron runs once a minute), reading only what's due. */
export async function sendDue(env: Env, now: number): Promise<{ sent: number; failed: number }> {
  // Runs can start a few seconds into the minute; reminders are on whole minutes, so
  // each run covers exactly the minute that just started and none is sent twice.
  const minute = Math.floor(now / MINUTE) * MINUTE
  const due = await dueReminders(env.DB, minute - MINUTE, minute)
  if (!due.length) return { sent: 0, failed: 0 }
  const byDevice = new Map<string, typeof due>()
  for (const r of due) byDevice.set(r.device, [...(byDevice.get(r.device) ?? []), r])
  const keys = vapid(env)
  let sent = 0
  let failed = 0

  await Promise.all(
    [...byDevice.values()].map(async (list) => {
      for (const r of list.slice(0, MAX_PER_RUN)) {
        try {
          const res = await sendPush(r.sub, { title: r.title, body: r.body, url: r.url, tag: r.tag, badge: r.badge }, keys, { ttl: 1800 })
          if (res.gone) {
            // Unless the device has a new subscription by now.
            await dropSubscription(env.DB, r.device, r.sub.endpoint)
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
  if (sent || failed) console.log('cron', { sent, failed })
  return { sent, failed }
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
