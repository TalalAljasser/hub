/**
 * A whole Hub server for tests: a real local D1 (wrangler's getPlatformProxy, nothing
 * remote), an in-memory KV, and stand-ins for everything it calls (Dexie Cloud, push
 * services, Google, Whoop, Enable Banking, Claude).
 *
 * Call setUpServer() at the top of a test file; `h` then holds the server's env and what it did.
 */
import { createECDH, randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest'
// @ts-expect-error no types; the reference implementation the `web-push` library uses
import ece from 'http_ece'
import { getPlatformProxy } from 'wrangler'
import worker from '../src/index'
import { resetMigration } from '../src/migrate'
import { sha256hex, type D1Database, type Env } from '../src/util'
import { b64uEncode, type Vapid } from '../src/webpush'

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..')

export const DEXIE = 'https://db.dexie.example'
export const ORIGIN = 'https://hub.example'
export const APP = 'https://app.example/'
export const OWNER = 'owner@example.com'
/** 32 bytes, base64url: what users' own Claude API keys are encrypted with in tests. */
export const AI_KEY_SECRET = 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY'
/** A user's own Claude API key that Anthropic accepts (in tests). */
export const USER_KEY = 'sk-ant-api03-user-own-key-for-tests-0000AbCd'
export const FRIEND = 'friend@example.com'
export const STRANGER = 'stranger@example.com'
export const GMAIL_SCOPES = 'openid email profile https://www.googleapis.com/auth/gmail.modify'
export const CALENDAR_SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly'
export const EB = 'https://api.enablebanking.com'

const TABLES = ['devices', 'reminders', 'schedules', 'briefs', 'accounts', 'ai_daily', 'ai_spend', 'ai_keys', 'rate', 'connections', 'meta']

/** One Claude request as the server sent it. */
export interface ClaudeRequest {
  model: string
  max_tokens: number
  system: string
  messages: { role: string; content: { type: string; text?: string }[] }[]
  output_config?: { effort?: string; format?: { schema: Record<string, unknown> } }
  fallbacks?: string
  beta: string
  /** The Claude API key it was sent with. */
  apiKey: string
}

export interface ClaudeReply {
  text?: string
  stop_reason?: string
  usage?: Record<string, unknown>
  status?: number
}

export const h = {
  env: {} as Env,
  db: {} as D1Database,
  kv: new Map<string, string>(),
  /** How long each key was saved for (seconds), when it was given an expiry. */
  ttls: new Map<string, number>(),
  /** Keys read, in order. */
  reads: [] as string[],
  vapid: {} as Vapid,
  ownerId: '',
  friendId: '',
  strangerId: '',
  bankKey: '',
  pushes: [] as { endpoint: string; body: Uint8Array }[],
  pushStatus: new Map<string, number>(),
  dexieChecks: 0,
  /** Calls to Dexie Cloud's admin API (client credentials, deleting users). */
  dexieAdmin: [] as string[],
  claude: [] as ClaudeRequest[],
  /** Claude API keys checked with Anthropic (listing models); keys with "bad" in them are refused. */
  keyChecks: [] as string[],
  /** What Claude answers; by default 'Done.', or {"ok":true} when asked for JSON. */
  claudeReply: null as null | ((req: ClaudeRequest) => ClaudeReply),
  googleEmail: '',
  googleScopes: GMAIL_SCOPES,
  /** Sign-ins finished with a provider (codes swapped for tokens, bank sessions made). */
  tokenCalls: [] as string[],
  /** Access handed back to providers. */
  revoked: [] as string[],
}

export function makeEnv(over: Partial<Env> = {}): Env {
  return {
    HUB: {
      get: async (k: string) => {
        h.reads.push(k)
        return h.kv.get(k) ?? null
      },
      put: async (k: string, v: string, o?: { expirationTtl?: number }) => {
        h.kv.set(k, v)
        if (o?.expirationTtl) h.ttls.set(k, o.expirationTtl)
        else h.ttls.delete(k)
      },
      delete: async (k: string) => void h.kv.delete(k),
    },
    DB: h.db,
    DEXIE_URL: DEXIE,
    ALLOWED_ORIGINS: `${ORIGIN},https://app.example`,
    APP_URL: APP,
    VAPID_PUBLIC_KEY: h.vapid.publicKey,
    VAPID_PRIVATE_JWK: JSON.stringify(h.vapid.privateJwk),
    VAPID_SUBJECT: APP,
    OWNER_SUB_SHA256: h.ownerId,
    PUBLIC_PROVIDERS: 'gmail,outlook,gcal,whoop,bank',
    GOOGLE_CLIENT_ID: 'google-id',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    WHOOP_CLIENT_ID: 'whoop-id',
    WHOOP_CLIENT_SECRET: 'whoop-secret',
    EB_APP_ID: 'eb-app',
    EB_PRIVATE_KEY: h.bankKey,
    ANTHROPIC_API_KEY: 'test-key',
    AI_KEY_SECRET: AI_KEY_SECRET,
    DEXIE_CLIENT_ID: 'client-id',
    DEXIE_CLIENT_SECRET: 'client-secret',
    ...over,
  }
}

/** The Claude API key a request was sent with (the SDK sends it as a Bearer token). */
const apiKeyOf = (headers: Headers) => headers.get('x-api-key') ?? (headers.get('authorization') ?? '').replace(/^Bearer /, '')

async function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const req = input instanceof Request ? input : null
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const method = (init?.method ?? req?.method ?? 'GET').toUpperCase()
  if (url === `${DEXIE}/my/lists/hub-push-check`) {
    // A genuine sign-in token: Dexie Cloud says the made-up list doesn't exist.
    h.dexieChecks++
    return Response.json({}, { status: 404 })
  }
  if (url === `${DEXIE}/token`) {
    const body = JSON.parse(String(init?.body))
    h.dexieAdmin.push(`token ${body.grant_type} ${body.client_id}`)
    return Response.json({ accessToken: 'admin-token' })
  }
  if (url.startsWith(`${DEXIE}/users/`)) {
    h.dexieAdmin.push(`${method} ${decodeURIComponent(url.slice(DEXIE.length))}`)
    return new Response(null, { status: 204 })
  }
  if (url.startsWith('https://web.push.apple.com/')) {
    h.pushes.push({ endpoint: url, body: new Uint8Array(init!.body as Uint8Array) })
    return new Response(null, { status: h.pushStatus.get(url) ?? 201 })
  }
  if (url === 'https://oauth2.googleapis.com/token') {
    h.tokenCalls.push('google')
    return Response.json({ access_token: 'g-access', refresh_token: 'g-refresh', expires_in: 3600, scope: h.googleScopes })
  }
  if (url.startsWith('https://oauth2.googleapis.com/revoke')) {
    h.revoked.push('google')
    return new Response(null, { status: 200 })
  }
  if (url.startsWith('https://openidconnect.googleapis.com/')) return Response.json({ email: h.googleEmail, name: 'Someone' })
  if (url === 'https://api.prod.whoop.com/oauth/oauth2/token') {
    h.tokenCalls.push('whoop')
    return Response.json({ access_token: 'w-access', refresh_token: 'w-refresh', expires_in: 3600 })
  }
  if (url === 'https://api.prod.whoop.com/developer/v2/user/access' || url.endsWith('/user/access')) {
    h.revoked.push('whoop')
    return new Response(null, { status: 204 })
  }
  // Enable Banking (the bank link): its sign-in page carries the state, as the real one does.
  if (url.startsWith(`${EB}/aspsps?`)) return Response.json({ aspsps: [{ name: 'Revolut', country: 'GB', maximum_consent_validity: 90 * 86400 }] })
  if (url === `${EB}/auth`) return Response.json({ url: `https://bank.example/auth?state=${JSON.parse(String(init!.body)).state}` })
  if (url === `${EB}/sessions`) {
    h.tokenCalls.push('bank')
    return Response.json({ session_id: 'session-1', aspsp: { name: 'Revolut', country: 'GB' }, accounts: [{ uid: 'acc-1', name: 'Main', currency: 'gbp' }], access: { valid_until: '2027-03-01T00:00:00Z' } })
  }
  if (url.startsWith(`${EB}/sessions/`) && method === 'DELETE') {
    h.revoked.push('bank')
    return new Response(null, { status: 200 })
  }
  if (url.startsWith('https://api.anthropic.com/v1/models')) {
    const key = apiKeyOf(new Headers(init?.headers ?? req?.headers))
    h.keyChecks.push(key)
    if (key.includes('bad')) return Response.json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, { status: 401 })
    return Response.json({ data: [{ type: 'model', id: 'claude-haiku-5-5', display_name: 'Claude Haiku 5.5', created_at: '2026-01-01T00:00:00Z' }], has_more: false, first_id: 'claude-haiku-5-5', last_id: 'claude-haiku-5-5' })
  }
  if (url.startsWith('https://api.anthropic.com/')) {
    const headers = new Headers(init?.headers ?? req?.headers)
    const body = JSON.parse(String(init?.body)) as ClaudeRequest
    const sent: ClaudeRequest = { ...body, system: typeof body.system === 'string' ? body.system : JSON.stringify(body.system), beta: headers.get('anthropic-beta') ?? '', apiKey: apiKeyOf(headers) }
    h.claude.push(sent)
    const reply = h.claudeReply?.(sent) ?? {}
    if (reply.status) return Response.json({ type: 'error', error: { type: 'api_error', message: 'boom' } }, { status: reply.status })
    return Response.json({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: sent.model,
      content: [{ type: 'text', text: reply.text ?? (sent.output_config?.format ? '{"ok":true}' : 'Done.') }],
      stop_reason: reply.stop_reason ?? 'end_turn',
      stop_sequence: null,
      usage: reply.usage ?? { input_tokens: 1000, output_tokens: 100 },
    })
  }
  throw new Error(`unexpected fetch ${method} ${url}`)
}

/** A Dexie Cloud sign-in token (its signature is Dexie Cloud's to check, faked above). */
export function signInToken(sub: string): string {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ sub, aud: DEXIE, exp: Math.floor(Date.now() / 1000) + 3600 })}.signature`
}

/** Calls the server; `data` is the answer read as JSON (or its text). */
export async function call<T = unknown>(method: string, path: string, opts: { auth?: string; body?: unknown } = {}): Promise<{ status: number; data: T; text: string }> {
  const body = opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)
  const res = await worker.fetch(new Request(`${ORIGIN}${path}`, { method, headers: opts.auth ? { Authorization: opts.auth } : {}, body }), h.env)
  const text = await res.text()
  let data: unknown = text
  try {
    data = JSON.parse(text)
  } catch {
    /* plain text */
  }
  return { status: res.status, data: data as T, text }
}

export interface TestDevice {
  id: string
  auth: string
}

export async function register(sub: string, name = 'iPhone'): Promise<TestDevice> {
  const res = await call<{ id: string; key: string }>('POST', '/devices', { auth: `Bearer ${signInToken(sub)}`, body: { name } })
  expect(res.status).toBe(200)
  expect(Object.keys(res.data).sort()).toEqual(['id', 'key'])
  return { id: res.data.id, auth: `Device ${res.data.id}.${res.data.key}` }
}

/** A device of someone who has added their own Claude API key. */
export async function withKey(sub = STRANGER, name = 'iPhone'): Promise<TestDevice> {
  const d = await register(sub, name)
  expect(await call('PUT', '/ai/key', { auth: d.auth, body: { key: USER_KEY } })).toMatchObject({ status: 200 })
  return d
}

/** A browser's side of a push subscription. */
export function fakeBrowser(name: string) {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const auth = randomBytes(16)
  return { ecdh, auth, sub: { endpoint: `https://web.push.apple.com/${name}`, keys: { p256dh: b64uEncode(ecdh.getPublicKey()), auth: b64uEncode(auth) } } }
}

export async function subscribe(d: TestDevice, name: string) {
  const browser = fakeBrowser(name)
  expect((await call('PUT', `/devices/${d.id}`, { auth: d.auth, body: { sub: browser.sub } })).data).toEqual({ ok: true })
  return browser
}

/** The notifications a browser got, opened. */
export function received(browser: ReturnType<typeof fakeBrowser>): { title: string; body: string; url: string; tag: string }[] {
  return h.pushes
    .filter((p) => p.endpoint === browser.sub.endpoint)
    .map((p) => JSON.parse(ece.decrypt(Buffer.from(p.body), { version: 'aes128gcm', privateKey: browser.ecdh, authSecret: b64uEncode(browser.auth) }).toString('utf8')))
}

export async function newLink(d: TestDevice, path: string): Promise<string> {
  return (await call<{ url: string }>('POST', path, { auth: d.auth })).data.url
}

export function post(url: string, body: unknown): Promise<Response> {
  return worker.fetch(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), h.env)
}

export async function startSignIn(d: TestDevice, path: string, returnTo: unknown = APP): Promise<string> {
  const res = await call<{ url: string }>('POST', path, { auth: d.auth, body: { returnTo } })
  expect(res.status).toBe(200)
  return new URL(res.data.url).searchParams.get('state')!
}

/** The provider sends the browser back to the server: where it goes on to, and the claim code in that address. */
export async function comeBack(path: string): Promise<{ location: string; claim: string }> {
  const res = await worker.fetch(new Request(`${ORIGIN}${path}`), h.env)
  expect(res.status).toBe(302)
  const location = res.headers.get('Location')!
  return { location, claim: /[?&]claim=([\w-]+)$/.exec(location)?.[1] ?? '' }
}

/** The app that came back claims the sign-in, as device `d`. */
export async function claimAs(d: TestDevice, code: string): Promise<{ result: string; hash?: string }> {
  const res = await call<{ result: string; hash?: string }>('POST', '/oauth/claim', { auth: d.auth, body: { code } })
  expect(res.status).toBe(200)
  return res.data
}

export const stored = (key: string) => JSON.parse(h.kv.get(key) ?? 'null')
export const keysLike = (prefix: string) => [...h.kv.keys()].filter((k) => k.startsWith(prefix))

/** Rows of a D1 table (or any query). */
export async function rows<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
  return (await h.db.prepare(sql).bind(...params).all<T>()).results
}

/** Sets up the server for the tests in this file. */
export function setUpServer(): void {
  let dispose: () => Promise<void> = async () => {}

  beforeAll(async () => {
    const proxy = await getPlatformProxy<{ DB: D1Database }>({ configPath: join(SERVER, 'wrangler.toml'), persist: false, remoteBindings: false, envFiles: [] })
    dispose = proxy.dispose
    h.db = proxy.env.DB
    for (const file of readdirSync(join(SERVER, 'migrations')).sort()) {
      const sql = readFileSync(join(SERVER, 'migrations', file), 'utf8').replace(/--.*$/gm, '')
      for (const statement of sql.split(';').map((s) => s.trim()).filter(Boolean)) await h.db.prepare(statement).run()
    }
    const rsa = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', rsa.privateKey)).toString('base64')
    h.bankKey = `-----BEGIN PRIVATE KEY-----\n${der}\n-----END PRIVATE KEY-----`
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    h.vapid = {
      publicKey: b64uEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
      privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
      subject: APP,
    }
    h.ownerId = await sha256hex(OWNER)
    h.friendId = await sha256hex(FRIEND)
    h.strangerId = await sha256hex(STRANGER)
  }, 30_000)

  beforeEach(async () => {
    await h.db.batch(TABLES.map((t) => h.db.prepare(`DELETE FROM ${t}`)))
    resetMigration()
    h.kv.clear()
    h.ttls.clear()
    h.reads.length = 0
    h.pushes.length = 0
    h.pushStatus.clear()
    h.dexieChecks = 0
    h.dexieAdmin = []
    h.claude = []
    h.keyChecks = []
    h.claudeReply = null
    h.googleEmail = 'someone@gmail.com'
    h.googleScopes = GMAIL_SCOPES
    h.tokenCalls = []
    h.revoked = []
    vi.stubGlobal('fetch', fakeFetch)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    h.env = makeEnv()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  afterAll(() => dispose())
}
