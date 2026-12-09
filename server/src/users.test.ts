import { createECDH, randomBytes } from 'node:crypto'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error no types; the reference implementation the `web-push` library uses
import ece from 'http_ece'
import { aiDailyLimit } from './ai'
import worker, { sendDue } from './index'
import { CLAIM_TTL, friendIds, userKey } from './users'
import { MINUTE, sha256hex, type Env } from './util'
import { b64uEncode, type Vapid } from './webpush'

/* ---------- A whole Hub server, with an in-memory store and stand-ins for everything it calls ---------- */

const DEXIE = 'https://db.dexie.example'
const ORIGIN = 'https://hub.example'
const APP = 'https://app.example/'
const OWNER = 'owner@example.com'
const FRIEND = 'friend@example.com'
const STRANGER = 'stranger@example.com'
const GMAIL_SCOPES = 'openid email profile https://www.googleapis.com/auth/gmail.modify'
const CALENDAR_SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly'
const EB = 'https://api.enablebanking.com'

const kv = new Map<string, string>()
/** How long each key was saved for (seconds), when it was given an expiry. */
const ttls = new Map<string, number>()
/** Keys read, in order. */
const reads: string[] = []
let vapid: Vapid
let ownerId: string
let friendId: string
let bankKey: string
let env: Env

/** What the server sent out. */
const pushes: { endpoint: string; body: Uint8Array }[] = []
const pushStatus = new Map<string, number>()
let dexieChecks = 0
let claudeCalls = 0
let googleEmail = ''
/** Sign-ins finished with a provider (codes swapped for tokens, bank sessions made). */
let tokenCalls: string[] = []
/** The permissions Google says it gave. */
let googleScopes = GMAIL_SCOPES

function makeEnv(over: Partial<Env> = {}): Env {
  return {
    HUB: {
      get: async (k: string) => {
        reads.push(k)
        return kv.get(k) ?? null
      },
      put: async (k: string, v: string, o?: { expirationTtl?: number }) => {
        kv.set(k, v)
        if (o?.expirationTtl) ttls.set(k, o.expirationTtl)
      },
      delete: async (k: string) => void kv.delete(k),
    },
    DEXIE_URL: DEXIE,
    ALLOWED_ORIGINS: `${ORIGIN},https://app.example`,
    APP_URL: APP,
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_JWK: JSON.stringify(vapid.privateJwk),
    VAPID_SUBJECT: APP,
    OWNER_SUB_SHA256: ownerId,
    ALLOWED_SUBS_SHA256: friendId,
    GOOGLE_CLIENT_ID: 'google-id',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    WHOOP_CLIENT_ID: 'whoop-id',
    WHOOP_CLIENT_SECRET: 'whoop-secret',
    EB_APP_ID: 'eb-app',
    EB_PRIVATE_KEY: bankKey,
    ANTHROPIC_API_KEY: 'test-key',
    ...over,
  }
}

async function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (url === `${DEXIE}/my/lists/hub-push-check`) {
    // A genuine sign-in token: Dexie Cloud says the made-up list doesn't exist.
    dexieChecks++
    return Response.json({}, { status: 404 })
  }
  if (url.startsWith('https://web.push.apple.com/')) {
    pushes.push({ endpoint: url, body: new Uint8Array(init!.body as Uint8Array) })
    return new Response(null, { status: pushStatus.get(url) ?? 201 })
  }
  if (url === 'https://oauth2.googleapis.com/token') {
    tokenCalls.push('google')
    return Response.json({ access_token: 'g-access', refresh_token: 'g-refresh', expires_in: 3600, scope: googleScopes })
  }
  if (url.startsWith('https://openidconnect.googleapis.com/')) return Response.json({ email: googleEmail, name: 'Someone' })
  if (url === 'https://api.prod.whoop.com/oauth/oauth2/token') {
    tokenCalls.push('whoop')
    return Response.json({ access_token: 'w-access', refresh_token: 'w-refresh', expires_in: 3600 })
  }
  // Enable Banking (the bank link): its sign-in page carries the state, as the real one does.
  if (url.startsWith(`${EB}/aspsps?`)) return Response.json({ aspsps: [{ name: 'Revolut', country: 'GB', maximum_consent_validity: 90 * 86400 }] })
  if (url === `${EB}/auth`) return Response.json({ url: `https://bank.example/auth?state=${JSON.parse(String(init!.body)).state}` })
  if (url === `${EB}/sessions`) {
    tokenCalls.push('bank')
    return Response.json({ session_id: 'session-1', aspsp: { name: 'Revolut', country: 'GB' }, accounts: [{ uid: 'acc-1', name: 'Main', currency: 'gbp' }], access: { valid_until: '2027-03-01T00:00:00Z' } })
  }
  if (url.startsWith('https://api.anthropic.com/')) {
    claudeCalls++
    return Response.json({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-5',
      content: [{ type: 'text', text: 'Done.' }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    })
  }
  throw new Error(`unexpected fetch ${url}`)
}

/** A Dexie Cloud sign-in token (its signature is Dexie Cloud's to check, faked above). */
function signInToken(sub: string): string {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ sub, aud: DEXIE, exp: Math.floor(Date.now() / 1000) + 3600 })}.signature`
}

/** Calls the server; `data` is the answer read as JSON (or its text). */
async function call<T = unknown>(method: string, path: string, opts: { auth?: string; body?: unknown } = {}): Promise<{ status: number; data: T; text: string }> {
  const body = opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)
  const res = await worker.fetch(new Request(`${ORIGIN}${path}`, { method, headers: opts.auth ? { Authorization: opts.auth } : {}, body }), env)
  const text = await res.text()
  let data: unknown = text
  try {
    data = JSON.parse(text)
  } catch {
    /* plain text */
  }
  return { status: res.status, data: data as T, text }
}

interface TestDevice {
  id: string
  auth: string
}

async function register(sub: string, name = 'iPhone'): Promise<TestDevice> {
  const res = await call<{ id: string; key: string }>('POST', '/devices', { auth: `Bearer ${signInToken(sub)}`, body: { name } })
  expect(res.status).toBe(200)
  expect(Object.keys(res.data).sort()).toEqual(['id', 'key'])
  return { id: res.data.id, auth: `Device ${res.data.id}.${res.data.key}` }
}

/** A browser's side of a push subscription. */
function fakeBrowser(name: string) {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const auth = randomBytes(16)
  return { ecdh, auth, sub: { endpoint: `https://web.push.apple.com/${name}`, keys: { p256dh: b64uEncode(ecdh.getPublicKey()), auth: b64uEncode(auth) } } }
}

async function subscribe(d: TestDevice, name: string) {
  const browser = fakeBrowser(name)
  expect((await call('PUT', `/devices/${d.id}`, { auth: d.auth, body: { sub: browser.sub } })).data).toEqual({ ok: true })
  return browser
}

/** The notifications a browser got, opened. */
function received(browser: ReturnType<typeof fakeBrowser>): { title: string }[] {
  return pushes
    .filter((p) => p.endpoint === browser.sub.endpoint)
    .map((p) => JSON.parse(ece.decrypt(Buffer.from(p.body), { version: 'aes128gcm', privateKey: browser.ecdh, authSecret: b64uEncode(browser.auth) }).toString('utf8')))
}

async function newLink(d: TestDevice, path: string): Promise<string> {
  return (await call<{ url: string }>('POST', path, { auth: d.auth })).data.url
}

function post(url: string, body: unknown): Promise<Response> {
  return worker.fetch(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env)
}

async function startSignIn(d: TestDevice, path: string, returnTo: unknown = APP): Promise<string> {
  const res = await call<{ url: string }>('POST', path, { auth: d.auth, body: { returnTo } })
  return new URL(res.data.url).searchParams.get('state')!
}

/** The provider sends the browser back to the server: where it goes on to, and the claim code in that address. */
async function comeBack(path: string): Promise<{ location: string; claim: string }> {
  const res = await worker.fetch(new Request(`${ORIGIN}${path}`), env)
  expect(res.status).toBe(302)
  const location = res.headers.get('Location')!
  return { location, claim: /[?&]claim=([\w-]+)$/.exec(location)?.[1] ?? '' }
}

/** The app that came back claims the sign-in, as device `d`. */
async function claimAs(d: TestDevice, code: string): Promise<{ result: string; hash?: string }> {
  const res = await call<{ result: string; hash?: string }>('POST', '/oauth/claim', { auth: d.auth, body: { code } })
  expect(res.status).toBe(200)
  return res.data
}

const stored = (key: string) => JSON.parse(kv.get(key) ?? 'null')
const keysLike = (prefix: string) => [...kv.keys()].filter((k) => k.startsWith(prefix))

beforeAll(async () => {
  const rsa = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', rsa.privateKey)).toString('base64')
  bankKey = `-----BEGIN PRIVATE KEY-----\n${der}\n-----END PRIVATE KEY-----`
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  vapid = {
    publicKey: b64uEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
    subject: APP,
  }
  ownerId = await sha256hex(OWNER)
  friendId = await sha256hex(FRIEND)
})

beforeEach(() => {
  kv.clear()
  ttls.clear()
  tokenCalls = []
  googleScopes = GMAIL_SCOPES
  reads.length = 0
  pushes.length = 0
  pushStatus.clear()
  dexieChecks = 0
  claudeCalls = 0
  vi.stubGlobal('fetch', fakeFetch)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  env = makeEnv()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/* ---------- Who gets in ---------- */

describe('who can use the server', () => {
  it('reads the allowed list leniently, never counting the owner twice', () => {
    const e = { OWNER_SUB_SHA256: 'A'.repeat(64), ALLOWED_SUBS_SHA256: ` ${'B'.repeat(64)}, ${'a'.repeat(64)},not-a-hash,,${'b'.repeat(64)}\n${'c'.repeat(64)} ` } as Env
    expect(friendIds(e)).toEqual(['b'.repeat(64), 'c'.repeat(64)])
    expect(friendIds({ OWNER_SUB_SHA256: 'a'.repeat(64) } as Env)).toEqual([])
  })

  it('refuses anyone else exactly as before (same status and words), without asking Dexie Cloud', async () => {
    for (const auth of [`Bearer ${signInToken(STRANGER)}`, 'Bearer not-a-token', undefined]) {
      const res = await call('POST', '/devices', { auth, body: { name: 'iPhone' } })
      expect(res).toMatchObject({ status: 401, data: { error: 'Sign in to sync on this device first.' } })
    }
    // A friend not on the list (yet) is turned away the same way.
    env = makeEnv({ ALLOWED_SUBS_SHA256: undefined })
    expect(await call('POST', '/devices', { auth: `Bearer ${signInToken(FRIEND)}` })).toMatchObject({ status: 401, data: { error: 'Sign in to sync on this device first.' } })
    expect(dexieChecks).toBe(0)
    expect(kv.size).toBe(0)
  })

  it('signs out a friend taken off the list, who then gets the same refusal as a stranger', async () => {
    const theirs = await register(FRIEND)
    env = makeEnv({ ALLOWED_SUBS_SHA256: '' })
    expect(await call('GET', '/devices', { auth: theirs.auth })).toMatchObject({ status: 401, data: { error: 'Unknown device' } })
    expect(await call('POST', '/devices', { auth: `Bearer ${signInToken(FRIEND)}` })).toMatchObject({ status: 401, data: { error: 'Sign in to sync on this device first.' } })
  })
})

/* ---------- The owner ---------- */

describe('the owner', () => {
  const soon = () => Date.now() + 3_600_000

  it('stays on the keys they always had, with the same answers', async () => {
    const oldDevice = { id: 'old-iphone', keyHash: await sha256hex('old-key'), name: 'iPhone', createdAt: 1, sub: fakeBrowser('owner-old').sub, prayers: [{ at: soon(), title: 'Fajr', body: '', url: '#/', tag: 'p' }] }
    const seeded: Record<string, unknown> = {
      devices: { 'old-iphone': oldDevice },
      inbox: [{ id: 'i1', text: 'call mum', at: 1 }],
      payments: [{ id: 'p1', merchant: 'Pret', amount: '£4.20', at: 1 }],
      'health-days': [{ id: 'h1', date: null, steps: 100, at: 1 }],
      'mail:google': { access: 'a', refresh: 'r', expiresAt: soon(), email: 'owner@gmail.com', name: 'Owner' },
      whoop: { access: 'w', refresh: 'wr', expiresAt: soon() },
      capture: { hash: await sha256hex('owner-capture'), createdAt: 1 },
    }
    for (const [k, v] of Object.entries(seeded)) kv.set(k, JSON.stringify(v))
    const auth = 'Device old-iphone.old-key'

    expect((await call('GET', '/devices', { auth })).data).toEqual([{ id: 'old-iphone', name: 'iPhone', subscribed: true, prayers: true, me: true }])
    expect((await call('GET', '/inbox', { auth })).data).toEqual(seeded.inbox)
    expect((await call('GET', '/payments', { auth })).data).toEqual(seeded.payments)
    expect((await call('GET', '/health-days', { auth })).data).toEqual(seeded['health-days'])
    expect((await call('GET', '/mail/status', { auth })).data).toMatchObject({ google: { connected: true, email: 'owner@gmail.com' }, ai: true })
    expect((await call('GET', '/capture-link', { auth })).data).toEqual({ exists: true, createdAt: 1 })
    expect((await call('POST', '/capture/owner-capture', { body: 'buy milk' })).text).toBe('Added to Hub: buy milk')
    expect(stored('inbox').map((i: { text: string }) => i.text)).toEqual(['call mum', 'buy milk'])
    const items = [{ at: soon(), title: 'Essay', body: 'Due at 5', url: '#/tasks', tag: 't1' }]
    expect((await call('PUT', '/schedule', { auth, body: { items } })).data).toEqual({ ok: true, count: 1, changed: true })
    expect((await call('PUT', '/schedule', { auth, body: { items } })).data).toEqual({ ok: true, count: 1, changed: false })
    expect(stored('schedule').items).toEqual(items)
    expect((await call('GET', '/status')).data).toEqual({ active: true, ai: true })

    // The device map was copied to a key per device (the map itself is left as it was); nothing else moved.
    expect(stored('devices')).toEqual(seeded.devices)
    expect(stored('device:old-iphone')).toEqual(oldDevice)
    expect(stored('device-ids')).toEqual(['old-iphone'])
    expect([...kv.keys()].sort()).toEqual([...Object.keys(seeded), 'schedule', 'device:old-iphone', 'device-ids'].sort())
  })

  it('a new device joins the old ones', async () => {
    kv.set('devices', JSON.stringify({ old: { id: 'old', keyHash: await sha256hex('k'), name: 'Mac', createdAt: 1 } }))
    const mine = await register(OWNER, 'iPhone')
    expect(dexieChecks).toBe(1)
    expect((await call('GET', '/devices', { auth: mine.auth })).data).toEqual([
      { id: 'old', name: 'Mac', subscribed: false, prayers: false, me: false },
      { id: mine.id, name: 'iPhone', subscribed: false, prayers: false, me: true },
    ])
    expect(stored(`device:${mine.id}`)).toMatchObject({ name: 'iPhone', uid: ownerId })
    expect(keysLike('u:')).toEqual([])
    expect(kv.has('users')).toBe(false)
  })

  it('copies the old device map over without losing a device, even from two requests at once', async () => {
    const old = { d1: { id: 'd1', keyHash: await sha256hex('k1'), name: 'iPhone', createdAt: 1 }, d2: { id: 'd2', keyHash: await sha256hex('k2'), name: 'Mac', createdAt: 2 } }
    kv.set('devices', JSON.stringify(old))
    const [one, two] = await Promise.all([call<{ id: string }[]>('GET', '/devices', { auth: 'Device d1.k1' }), call<{ id: string }[]>('GET', '/devices', { auth: 'Device d2.k2' })])
    expect(one.data.map((d) => d.id)).toEqual(['d1', 'd2'])
    expect(two.data.map((d) => d.id)).toEqual(['d1', 'd2'])
    expect(stored('device-ids')).toEqual(['d1', 'd2'])

    // Removing one takes it out of the old map too, so putting the older server back can't revive it.
    expect((await call('DELETE', '/devices/d1', { auth: 'Device d1.k1' })).data).toEqual({ ok: true })
    expect(stored('devices')).toEqual({ d2: old.d2 })
    expect(stored('device-ids')).toEqual(['d2'])
    expect(kv.has('device:d1')).toBe(false)
    expect((await call('GET', '/devices', { auth: 'Device d1.k1' })).status).toBe(401)
    expect((await call('GET', '/devices', { auth: 'Device d2.k2' })).data).toHaveLength(1)
  })

  it('costs nothing extra while nobody else is allowed in', async () => {
    env = makeEnv({ ALLOWED_SUBS_SHA256: '' })
    kv.set('capture', JSON.stringify({ hash: await sha256hex('owner-capture'), createdAt: 1 }))
    await post(`${ORIGIN}/capture/owner-capture`, { text: 'hello' })
    await sendDue(env, Date.now())
    expect(reads.filter((k) => k === 'users' || k.startsWith('link:'))).toEqual([])
  })
})

/* ---------- A second user ---------- */

describe('a second allowed user', () => {
  it('is kept apart from the owner: devices, reminders, Siri inbox, Apple Pay and Apple Health', async () => {
    const mine = await register(OWNER)
    const theirs = await register(FRIEND)
    expect(dexieChecks).toBe(2)

    // Reminders
    const at = Date.now() + 3_600_000
    expect((await call('PUT', '/schedule', { auth: mine.auth, body: { items: [{ at, title: 'Owner essay' }] } })).data).toMatchObject({ ok: true, changed: true })
    expect((await call('PUT', '/schedule', { auth: theirs.auth, body: { items: [{ at, title: 'Friend gym' }] } })).data).toMatchObject({ ok: true, changed: true })
    expect(stored('schedule').items[0].title).toBe('Owner essay')
    expect(stored(userKey(friendId, 'schedule')).items[0].title).toBe('Friend gym')

    // Devices: each sees only their own, and can't change the other's.
    expect((await call('GET', '/devices', { auth: theirs.auth })).data).toEqual([{ id: theirs.id, name: 'iPhone', subscribed: false, prayers: false, me: true }])
    expect((await call<{ id: string }[]>('GET', '/devices', { auth: mine.auth })).data.map((d) => d.id)).toEqual([mine.id])
    expect((await call('PUT', `/devices/${mine.id}`, { auth: theirs.auth, body: { name: 'Mine now' } })).status).toBe(404)
    expect((await call('DELETE', `/devices/${mine.id}`, { auth: theirs.auth })).status).toBe(404)
    expect(stored(`device:${mine.id}`).name).toBe('iPhone')

    // Siri inbox: each secret link posts into its own user's Hub.
    const myCapture = await newLink(mine, '/capture-link')
    const theirCapture = await newLink(theirs, '/capture-link')
    expect(await (await post(theirCapture, { text: 'friend thing' })).text()).toBe('Added to Hub: friend thing')
    expect(await (await post(myCapture, { text: 'owner thing' })).text()).toBe('Added to Hub: owner thing')
    const texts = (items: { text: string }[]) => items.map((i) => i.text)
    expect(texts((await call<{ text: string }[]>('GET', '/inbox', { auth: theirs.auth })).data)).toEqual(['friend thing'])
    expect(texts((await call<{ text: string }[]>('GET', '/inbox', { auth: mine.auth })).data)).toEqual(['owner thing'])

    // Apple Pay
    const theirPay = await newLink(theirs, '/pay-link')
    const myPay = await newLink(mine, '/pay-link')
    expect(await (await post(theirPay, { merchant: 'Gym', amount: '£30' })).text()).toBe('Logged in Hub: £30 at Gym')
    expect(await (await post(myPay, { merchant: 'Pret', amount: '£4.20' })).text()).toBe('Logged in Hub: £4.20 at Pret')
    expect((await call<{ merchant: string }[]>('GET', '/payments', { auth: theirs.auth })).data.map((p) => p.merchant)).toEqual(['Gym'])
    expect((await call<{ merchant: string }[]>('GET', '/payments', { auth: mine.auth })).data.map((p) => p.merchant)).toEqual(['Pret'])

    // Apple Health
    const theirHealth = await newLink(theirs, '/health-link')
    const myHealth = await newLink(mine, '/health-link')
    expect(await (await post(theirHealth, { steps: 1234 })).text()).toBe('Saved in Hub: 1,234 steps')
    expect(await (await post(myHealth, { steps: 99 })).text()).toBe('Saved in Hub: 99 steps')
    expect((await call<{ steps: number }[]>('GET', '/health-days', { auth: theirs.auth })).data.map((d) => d.steps)).toEqual([1234])
    expect((await call<{ steps: number }[]>('GET', '/health-days', { auth: mine.auth })).data.map((d) => d.steps)).toEqual([99])

    // Acknowledging only touches your own list.
    const theirInbox = (await call<{ id: string }[]>('GET', '/inbox', { auth: theirs.auth })).data
    await call('POST', '/inbox/ack', { auth: theirs.auth, body: { ids: theirInbox.map((i) => i.id) } })
    expect((await call('GET', '/inbox', { auth: theirs.auth })).data).toEqual([])
    expect(texts((await call<{ text: string }[]>('GET', '/inbox', { auth: mine.auth })).data)).toEqual(['owner thing'])

    // The owner's things are on the old keys; the friend's all under u:<their id>:, apart from
    // their device record, their links' index entries and their place on the cron's list.
    for (const k of ['schedule', 'capture', 'inbox', 'pay-link', 'payments', 'health-link', 'health-days', 'device-ids']) {
      expect(kv.has(k), k).toBe(true)
      expect(kv.has(userKey(friendId, k)), k).toBe(true)
    }
    const shared = [...kv.keys()].filter((k) => !k.startsWith('u:')).sort()
    expect(shared).toEqual(
      [
        ...['schedule', 'capture', 'inbox', 'pay-link', 'payments', 'health-link', 'health-days', 'device-ids'],
        `device:${mine.id}`,
        `device:${theirs.id}`,
        'users',
        ...keysLike('link:'),
      ].sort(),
    )
    expect(keysLike('link:').map((k) => kv.get(k))).toEqual([friendId, friendId, friendId])
    expect(stored('users')).toEqual([friendId])
  })

  it('has secret links that stop working when replaced, deleted, or once they’re no longer allowed in', async () => {
    const theirs = await register(FRIEND)
    const first = await newLink(theirs, '/capture-link')
    const second = await newLink(theirs, '/capture-link')
    expect((await post(first, { text: 'x' })).status).toBe(401)
    expect((await post(second, { text: 'y' })).status).toBe(200)
    expect(keysLike('link:capture:')).toHaveLength(1)
    await call('DELETE', '/capture-link', { auth: theirs.auth })
    expect(keysLike('link:capture:')).toHaveLength(0)
    expect((await post(second, { text: 'z' })).status).toBe(401)

    const third = await newLink(theirs, '/capture-link')
    env = makeEnv({ ALLOWED_SUBS_SHA256: '' })
    expect((await post(third, { text: 'z' })).status).toBe(401)
    // …and it didn't land with the owner instead.
    expect(kv.has('inbox')).toBe(false)
  })

  it('gets an email or Whoop sign-in once their own app claims it', async () => {
    const mine = await register(OWNER)
    const theirs = await register(FRIEND)

    // Gmail, started by the friend: the state says who started it, and the callback only parks what came back…
    const state = await startSignIn(theirs, '/mail/google/start')
    expect(stored(`mail-state:${state}`)).toMatchObject({ p: 'google', uid: friendId })
    googleEmail = 'friend@gmail.com'
    const back = await comeBack(`/mail/google/callback?state=${state}&code=c&scope=${encodeURIComponent(GMAIL_SCOPES)}`)
    expect(back.location).toBe(`${APP}#/mail?claim=${back.claim}`)
    expect(back.claim).not.toBe(state)
    expect(tokenCalls).toEqual([])
    expect([...keysLike('mail:'), ...keysLike(userKey(friendId, 'mail:'))]).toEqual([])
    // …until the friend's app claims it.
    expect(await claimAs(theirs, back.claim)).toEqual({ result: 'connected', hash: '#/mail?link=google-connected' })
    expect(stored(userKey(friendId, 'mail:google'))).toMatchObject({ email: 'friend@gmail.com', refresh: 'g-refresh' })
    expect(kv.has('mail:google')).toBe(false)
    expect((await call<{ google: unknown }>('GET', '/mail/status', { auth: theirs.auth })).data.google).toMatchObject({ connected: true, email: 'friend@gmail.com' })
    expect((await call<{ google: unknown }>('GET', '/mail/status', { auth: mine.auth })).data.google).toMatchObject({ connected: false, email: '' })
    // A claim is used once.
    expect(await claimAs(theirs, back.claim)).toEqual({ result: 'expired' })

    // The owner's goes to the old key, and so does one started on the older server (no user saved with it).
    kv.set('mail-state:from-before', JSON.stringify({ returnTo: APP, p: 'google' }))
    for (const s of [await startSignIn(mine, '/mail/google/start'), 'from-before']) {
      kv.delete('mail:google')
      googleEmail = 'owner@gmail.com'
      const { claim } = await comeBack(`/mail/google/callback?state=${s}&code=c&scope=${encodeURIComponent(GMAIL_SCOPES)}`)
      expect(await claimAs(mine, claim)).toEqual({ result: 'connected', hash: '#/mail?link=google-connected' })
      expect(stored('mail:google')).toMatchObject({ email: 'owner@gmail.com' })
      expect(stored(userKey(friendId, 'mail:google'))).toMatchObject({ email: 'friend@gmail.com' })
    }

    // Whoop
    const ws = await startSignIn(theirs, '/whoop/start')
    expect(stored(`whoop-state:${ws}`)).toMatchObject({ returnTo: APP, uid: friendId })
    const wb = await comeBack(`/whoop/callback?state=${ws}&code=c`)
    expect(wb.location).toBe(`${APP}#/health?tab=whoop&claim=${wb.claim}`)
    expect(await claimAs(theirs, wb.claim)).toEqual({ result: 'connected', hash: '#/health?tab=whoop&whoop=connected' })
    expect(stored(userKey(friendId, 'whoop'))).toMatchObject({ access: 'w-access', refresh: 'w-refresh' })
    expect(kv.has('whoop')).toBe(false)
    // A state is used once.
    expect((await comeBack(`/whoop/callback?state=${ws}&code=c`)).location).toBe(`${APP}#/health?tab=whoop&whoop=expired`)
  })

  it('doesn’t get a sign-in saved once they’re no longer allowed in', async () => {
    const mine = await register(OWNER)
    const theirs = await register(FRIEND)
    const state = await startSignIn(theirs, '/whoop/start')
    env = makeEnv({ ALLOWED_SUBS_SHA256: '' })
    const { claim } = await comeBack(`/whoop/callback?state=${state}&code=c`)
    expect((await call('POST', '/oauth/claim', { auth: theirs.auth, body: { code: claim } })).status).toBe(401)
    expect(await claimAs(mine, claim)).toEqual({ result: 'other' })
    expect(tokenCalls).toEqual([])
    expect([...kv.keys()].filter((k) => k.endsWith('whoop'))).toEqual([])
  })

  it('keeps both of two devices that register at the same moment', async () => {
    const [a, b] = await Promise.all([register(FRIEND, 'iPhone'), register(FRIEND, 'Mac')])
    // The store can't add to a list atomically: say the Mac's write of the list lost to the iPhone's,
    // and the same happened to the cron's list of users.
    kv.set(userKey(friendId, 'device-ids'), JSON.stringify([a.id]))
    kv.set('users', '[]')
    // The Mac still signs in (its own key was written first)…
    expect((await call('GET', '/inbox', { auth: b.auth })).status).toBe(200)
    // …and is back on both lists once it saves its settings, as turning reminders on does, so the cron finds it.
    expect((await call('PUT', `/devices/${b.id}`, { auth: b.auth, body: { name: 'Mac' } })).data).toEqual({ ok: true })
    expect(stored(userKey(friendId, 'device-ids'))).toEqual([a.id, b.id])
    expect(stored('users')).toEqual([friendId])
    expect((await call<{ name: string }[]>('GET', '/devices', { auth: a.auth })).data.map((d) => d.name)).toEqual(['iPhone', 'Mac'])
    // Listing devices mends the list too.
    kv.set(userKey(friendId, 'device-ids'), JSON.stringify([b.id]))
    expect((await call<{ name: string }[]>('GET', '/devices', { auth: a.auth })).data.map((d) => d.name)).toEqual(['Mac', 'iPhone'])
    expect(stored(userKey(friendId, 'device-ids'))).toEqual([b.id, a.id])
  })
})

/* ---------- Sign-ins with other services ---------- */

describe('signing in with another service', () => {
  /** Each way in: what the app starts, how the provider sends the browser back, where it ends up, and the key it's saved under. */
  const FLOWS = [
    {
      name: 'Gmail',
      start: '/mail/google/start',
      back: (s: string) => `/mail/google/callback?state=${s}&code=c&scope=${encodeURIComponent(GMAIL_SCOPES)}`,
      scopes: GMAIL_SCOPES,
      done: '#/mail?link=google-connected',
      key: 'mail:google',
    },
    {
      name: 'Google Calendar',
      start: '/gcal/start',
      back: (s: string) => `/mail/google/callback?state=${s}&code=c&scope=${encodeURIComponent(CALENDAR_SCOPES)}`,
      scopes: CALENDAR_SCOPES,
      done: '#/calendar?gcal=connected',
      key: 'mail:google',
    },
    { name: 'Whoop', start: '/whoop/start', back: (s: string) => `/whoop/callback?state=${s}&code=c`, done: '#/health?tab=whoop&whoop=connected', key: 'whoop' },
    { name: 'bank link', start: '/bank/start', back: (s: string) => `/bank/callback?state=${s}&code=c`, done: '#/money?tab=import&bank=connected', key: 'bank' },
  ]
  /** Keys a finished sign-in would be saved under, anyone's. */
  const signInKeys = () => [...kv.keys()].filter((k) => /(^|:)(mail:|whoop$|bank$)/.test(k))

  beforeEach(() => {
    googleEmail = 'owner@gmail.com'
  })

  it.each(FLOWS)('never puts the owner’s $name in a friend’s Hub when the friend’s link is passed on', async (f) => {
    const mine = await register(OWNER)
    const theirs = await register(FRIEND)
    googleScopes = f.scopes ?? GMAIL_SCOPES
    // The friend starts, and sends the owner the provider's page; the owner approves there and
    // comes back to their own Hub, which claims it.
    const state = await startSignIn(theirs, f.start)
    const { claim } = await comeBack(f.back(state))
    expect(claim).toMatch(/^[\w-]{22}$/)
    expect(await claimAs(mine, claim)).toEqual({ result: 'other' })
    // Nothing was fetched with the owner's approval, and nothing saved for either of them.
    expect(tokenCalls).toEqual([])
    expect(signInKeys()).toEqual([])
    // The friend can't claim it afterwards, nor with the state from the link they sent.
    expect(await claimAs(theirs, claim)).toEqual({ result: 'expired' })
    expect(await claimAs(theirs, state)).toEqual({ result: 'expired' })
    expect(signInKeys()).toEqual([])
    expect(keysLike('claim:')).toEqual([])
  })

  it.each(FLOWS)('finishes a friend’s own $name in their part of the store', async (f) => {
    const theirs = await register(FRIEND)
    googleScopes = f.scopes ?? GMAIL_SCOPES
    const { claim } = await comeBack(f.back(await startSignIn(theirs, f.start)))
    expect(await claimAs(theirs, claim)).toEqual({ result: 'connected', hash: f.done })
    expect(stored(userKey(friendId, f.key))).not.toBeNull()
    expect(kv.has(f.key)).toBe(false)
  })

  it.each(FLOWS)('works as before for the owner’s $name while nobody else is allowed in', async (f) => {
    env = makeEnv({ ALLOWED_SUBS_SHA256: '' })
    const mine = await register(OWNER)
    googleScopes = f.scopes ?? GMAIL_SCOPES
    const { location, claim } = await comeBack(f.back(await startSignIn(mine, f.start)))
    expect(location).toBe(`${APP}${f.done.split('?')[0]}${f.name === 'Whoop' ? '?tab=whoop&' : f.name === 'bank link' ? '?tab=import&' : '?'}claim=${claim}`)
    expect(await claimAs(mine, claim)).toEqual({ result: 'connected', hash: f.done })
    expect(stored(f.key)).not.toBeNull()
    expect(keysLike('u:')).toEqual([])
    expect(keysLike('claim:')).toEqual([])
  })

  it.each(FLOWS)('sends the browser back from $name to the app only (or the owner’s own computer)', async (f) => {
    env = makeEnv({ ALLOWED_ORIGINS: `${ORIGIN},https://app.example,http://localhost:5173` })
    const mine = await register(OWNER)
    const theirs = await register(FRIEND)
    googleScopes = f.scopes ?? GMAIL_SCOPES
    const returnOf = async (d: TestDevice, asked: unknown) => {
      const state = await startSignIn(d, f.start, asked)
      return stored([...kv.keys()].find((k) => k.endsWith(`-state:${state}`))!).returnTo
    }
    for (const d of [mine, theirs]) {
      expect(await returnOf(d, 'https://app.example/?from=home#/health')).toBe(APP)
      // Another page on an allowed site, the server itself, a site that isn't allowed, or not an address: the app.
      for (const elsewhere of ['https://app.example/other-page/', `${ORIGIN}/`, 'https://elsewhere.example/', 'http://localhost:5174/', 'javascript:alert(1)', 42, undefined]) {
        expect(await returnOf(d, elsewhere)).toBe(APP)
      }
    }
    // Only the owner, working on Hub on their own computer, is sent back to localhost.
    expect(await returnOf(mine, 'http://localhost:5173/')).toBe('http://localhost:5173/')
    expect(await returnOf(theirs, 'http://localhost:5173/')).toBe(APP)
    const { location } = await comeBack(f.back(await startSignIn(theirs, f.start, 'https://app.example/other-page/')))
    expect(location.startsWith(`${APP}#/`)).toBe(true)
  })

  it('forgets a sign-in nobody claims within minutes', async () => {
    const theirs = await register(FRIEND)
    const first = await comeBack(`/whoop/callback?state=${await startSignIn(theirs, '/whoop/start')}&code=c`)
    const second = await comeBack(`/whoop/callback?state=${await startSignIn(theirs, '/whoop/start')}&code=c`)
    // The store lets it go after a few minutes…
    expect(ttls.get(`claim:${first.claim}`)).toBe(CLAIM_TTL)
    expect(CLAIM_TTL).toBeLessThanOrEqual(10 * 60)
    // …and should it still be there, it isn't taken any later.
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + CLAIM_TTL * 1000 + 1000)
    expect(await claimAs(theirs, first.claim)).toEqual({ result: 'expired' })
    expect(tokenCalls).toEqual([])
    expect(kv.has(userKey(friendId, 'whoop'))).toBe(false)
    vi.spyOn(Date, 'now').mockReturnValue(now + CLAIM_TTL * 1000 - 5000)
    expect(await claimAs(theirs, second.claim)).toMatchObject({ result: 'connected' })
  })

  it('drops a sign-in that comes back to a Hub that isn’t signed in', async () => {
    const theirs = await register(FRIEND)
    const { claim } = await comeBack(`/whoop/callback?state=${await startSignIn(theirs, '/whoop/start')}&code=c`)
    // Claiming needs a device sign-in; dropping doesn't.
    expect((await call('POST', '/oauth/claim', { body: { code: claim } })).status).toBe(401)
    expect((await post(`${ORIGIN}/oauth/drop`, { code: claim })).status).toBe(200)
    expect(await claimAs(theirs, claim)).toEqual({ result: 'expired' })
    expect(tokenCalls).toEqual([])
  })

  it('sends a refusal straight back, with nothing to claim', async () => {
    const theirs = await register(FRIEND)
    const ws = await startSignIn(theirs, '/whoop/start')
    expect((await comeBack(`/whoop/callback?state=${ws}&error=access_denied`)).location).toBe(`${APP}#/health?tab=whoop&whoop=denied`)
    const ms = await startSignIn(theirs, '/mail/google/start')
    expect((await comeBack(`/mail/google/callback?state=${ms}&code=c&scope=openid`)).location).toBe(`${APP}#/mail?link=google-scopes`)
    expect(keysLike('claim:')).toEqual([])
    expect(await claimAs(theirs, 'made-up-code-made-up-code')).toEqual({ result: 'expired' })
    expect(await claimAs(theirs, '../whoop')).toEqual({ result: 'expired' })
  })
})

/* ---------- The cron ---------- */

describe('sending what’s due', () => {
  async function twoUsers() {
    const mine = await register(OWNER)
    const theirs = await register(FRIEND)
    const myPhone = await subscribe(mine, 'owner-phone')
    const theirPhone = await subscribe(theirs, 'friend-phone')
    const at = (Math.floor(Date.now() / MINUTE) + 5) * MINUTE
    await call('PUT', '/schedule', { auth: mine.auth, body: { items: [{ at, title: 'Owner essay' }] } })
    await call('PUT', '/schedule', { auth: theirs.auth, body: { items: [{ at, title: 'Friend gym' }] } })
    return { mine, theirs, myPhone, theirPhone, at }
  }

  it('sends each user’s reminders to their own devices only', async () => {
    const { myPhone, theirPhone, at } = await twoUsers()
    expect(await sendDue(env, at + 5000)).toEqual({ sent: 2, failed: 0 })
    expect(received(myPhone).map((n) => n.title)).toEqual(['Owner essay'])
    expect(received(theirPhone).map((n) => n.title)).toEqual(['Friend gym'])

    // Nothing for someone taken off the list.
    pushes.length = 0
    env = makeEnv({ ALLOWED_SUBS_SHA256: '' })
    expect(await sendDue(env, at + 5000)).toEqual({ sent: 1, failed: 0 })
    expect(received(myPhone).map((n) => n.title)).toEqual(['Owner essay'])
    expect(received(theirPhone)).toEqual([])
  })

  it('stops sending to a phone that’s gone, without touching anyone else’s', async () => {
    const { mine, theirs, myPhone, theirPhone, at } = await twoUsers()
    pushStatus.set(theirPhone.sub.endpoint, 410)
    expect(await sendDue(env, at + 5000)).toEqual({ sent: 1, failed: 0 })
    expect(stored(`device:${theirs.id}`).sub).toBeNull()
    expect(stored(`device:${mine.id}`).sub).toEqual(myPhone.sub)
  })
})

/* ---------- AI ---------- */

describe('the AI limit', () => {
  it('gives users other than the owner a daily limit, and the owner none', async () => {
    env = makeEnv({ AI_DAILY_LIMIT: '2' })
    const mine = await register(OWNER)
    const theirs = await register(FRIEND)
    const ask = (d: TestDevice) => call('POST', '/ai/run', { auth: d.auth, body: { system: 'Be brief.', prompt: 'Hi' } })

    for (let i = 0; i < 2; i++) expect(await ask(theirs)).toMatchObject({ status: 200, data: { text: 'Done.' } })
    expect(await ask(theirs)).toMatchObject({ status: 429, data: { error: 'You’ve used today’s 2 AI requests. They come back tomorrow.' } })
    expect(await call('POST', '/ai/draft', { auth: theirs.auth, body: { notes: 'say hi' } })).toMatchObject({ status: 429 })
    expect(claudeCalls).toBe(2)

    for (let i = 0; i < 4; i++) expect(await ask(mine)).toMatchObject({ status: 200, data: { text: 'Done.' } })
    expect(claudeCalls).toBe(6)
    expect([...kv.keys()].filter((k) => k.includes('ai-uses'))).toEqual([userKey(friendId, `ai-uses:${new Date().toISOString().slice(0, 10)}`)])
  })

  it('reads AI_DAILY_LIMIT, 40 when unset', () => {
    expect(aiDailyLimit({} as Env)).toBe(40)
    expect(aiDailyLimit({ AI_DAILY_LIMIT: '10' } as Env)).toBe(10)
    expect(aiDailyLimit({ AI_DAILY_LIMIT: ' ' } as Env)).toBe(40)
    expect(aiDailyLimit({ AI_DAILY_LIMIT: 'lots' } as Env)).toBe(40)
    expect(aiDailyLimit({ AI_DAILY_LIMIT: 25 as unknown as string } as Env)).toBe(25)
  })
})
