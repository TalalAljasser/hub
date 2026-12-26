/**
 * Who is calling, and which part of the store is theirs.
 *
 * Anyone signed in to Hub's sync (Dexie Cloud) may use the server. A user is the SHA-256
 * (hex) of their Dexie Cloud user id ("sub"), and everything of theirs in KV is kept under
 * u:<id>:<name> (userKey), the owner's included. The other modules keep using env.HUB:
 * forUser hands them an env whose HUB is the caller's part of the store, and the few keys
 * everyone shares go through rootEnv / rootKv.
 *
 * The owner (OWNER_SUB_SHA256) only differs in having no AI limits and the strongest
 * model; the owner and testers (TESTER_SUBS_SHA256) can also use connections that aren't
 * public yet (providers.ts).
 */
import { allowedOrigins, getJson, listVar, putJson, randomToken, sha256hex, type Env, type KVNamespace } from './util'
import { b64uDecode } from './webpush'

const HEX64 = /^[0-9a-f]{64}$/

/** The one place a user's key is made. */
export const userKey = (uid: string, name: string) => `u:${uid}:${name}`

/**
 * Every fixed key a user has in KV (each module's own). Used to move the owner's keys from
 * before everyone had a prefix, and to delete an account. Keys made up as they go
 * ('mail-sent:…', a day long) expire by themselves.
 */
export const USER_KEYS = [
  'whoop',
  'whoop-summary',
  'mail:google',
  'mail:microsoft',
  'bank',
  'bank-cache',
  'bank-keys',
  'capture',
  'inbox',
  'pay-link',
  'payments',
  'health-link',
  'health-days',
] as const

export function ownerId(env: Env): string {
  const id = (env.OWNER_SUB_SHA256 ?? '').trim().toLowerCase()
  return HEX64.test(id) ? id : ''
}

/** Testers: they can use connections that aren't public yet. */
export function testerIds(env: Env): string[] {
  return [...new Set(listVar(env.TESTER_SUBS_SHA256))].filter((s) => HEX64.test(s))
}

/** The store as this user sees it (call with the Worker's own env). */
export function forUser(env: Env, uid: string): Env {
  const root = rootKv(env)
  const owner = !!uid && uid === ownerId(env)
  return { ...env, HUB: scoped(root, uid), user: { id: uid, owner, tester: owner || testerIds(env).includes(uid), root } }
}

function scoped(kv: KVNamespace, uid: string): KVNamespace {
  return {
    get: (k) => kv.get(userKey(uid, k)),
    put: (k, v, options) => kv.put(userKey(uid, k), v, options),
    delete: (k) => kv.delete(userKey(uid, k)),
  }
}

/** A store with nothing in it, for a secret link nobody owns: its module then refuses it as it would any wrong link. */
export function nobody(env: Env): Env {
  const empty: KVNamespace = {
    get: async () => null,
    put: async () => {
      throw new Error('Nobody’s store')
    },
    delete: async () => {},
  }
  return { ...rootEnv(env), HUB: empty }
}

/** The whole store. */
export function rootKv(env: Env): KVNamespace {
  return env.user?.root ?? env.HUB
}

/** env for keys everyone shares. */
export function rootEnv(env: Env): Env {
  return env.user ? { ...env, HUB: env.user.root, user: undefined } : env
}

/** The owner: no AI limits. */
export function isOwner(env: Env): boolean {
  return !!env.user?.owner
}

/** The owner or a tester: connections that aren't public yet. */
export function isTester(env: Env): boolean {
  return !!env.user?.tester
}

/* ---------- Signing in ---------- */

/** Who a Dexie Cloud sign-in token belongs to: the hashed id the server goes by, and Dexie Cloud's own id (for Delete account). */
export interface TokenUser {
  uid: string
  sub: string
}

/**
 * The user a Dexie Cloud sign-in token belongs to (null for anything that isn't one).
 * The claims are checked here, then Dexie Cloud itself confirms the signature: a valid
 * token gets "not found" for a made-up object, a forged or expired one gets 401.
 */
export async function tokenUser(token: string, env: Env): Promise<TokenUser | null> {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  let claims: { sub?: unknown; aud?: unknown; exp?: unknown }
  try {
    claims = JSON.parse(new TextDecoder().decode(b64uDecode(parts[1])))
  } catch {
    return null
  }
  if (!claims || typeof claims !== 'object') return null
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (!aud.includes(env.DEXIE_URL)) return null
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now()) return null
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 200) return null
  const res = await fetch(`${env.DEXIE_URL}/my/lists/hub-push-check`, { headers: { Authorization: `Bearer ${token}` } })
  if (res.status !== 404 && res.status !== 200) return null
  return { uid: await sha256hex(claims.sub), sub: claims.sub }
}

/** The token in "Authorization: Bearer …", if any. */
export function bearer(req: Request): string | null {
  return /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '')?.[1] ?? null
}

/* ---------- Secret links (Siri, Apple Pay, Apple Health) ---------- */

export type LinkKind = 'capture' | 'pay' | 'health'

/** The record each kind of link keeps in its user's part of the store. */
export const LINK_RECORDS: Record<LinkKind, string> = { capture: 'capture', pay: 'pay-link', health: 'health-link' }

export const linkKey = (kind: LinkKind, hash: string) => `link:${kind}:${hash}`

/**
 * Remembers whose secret link a token is: call before saving the link's new record at
 * `recordKey` (hash null when the link is deleted).
 */
export async function rememberLink(env: Env, kind: LinkKind, recordKey: string, hash: string | null): Promise<void> {
  // Every request that makes a link is a user's; without one there's no one to point it at.
  if (!env.user) return
  const root = rootKv(env)
  const old = await getJson<{ hash?: string }>(env, recordKey)
  if (old?.hash && old.hash !== hash) await root.delete(linkKey(kind, old.hash))
  if (hash) await root.put(linkKey(kind, hash), env.user.id)
}

/**
 * The store a secret link posts into: its user's, or nobody's for a link no one has. Either
 * way the link's module then checks the token against the record kept there.
 */
export async function linkUser(env: Env, kind: LinkKind, token: string): Promise<Env> {
  if (!token || token.length > 200) return nobody(env)
  const uid = await rootKv(env).get(linkKey(kind, await sha256hex(token)))
  return uid && HEX64.test(uid) ? forUser(env, uid) : nobody(env)
}

/* ---------- Sign-ins with other services (OAuth) ---------- */

/** Saved with an OAuth state (which stays in the shared part of the store): the user who started the sign-in. */
export function stateUser(env: Env): { uid?: string } {
  return env.user ? { uid: env.user.id } : {}
}

/**
 * Where a sign-in sends the browser back (`asked` is what the app sent): the app itself
 * (APP_URL), or for the owner and testers, a copy running on their own computer (an
 * allowed localhost origin). Anything else gets APP_URL, so a sign-in can't be aimed at some
 * other page on an allowed site, where no app would claim (or drop) it.
 */
export function signInReturn(env: Env, asked: unknown): string {
  if (typeof asked !== 'string') return env.APP_URL
  try {
    const u = new URL(asked)
    const app = new URL(env.APP_URL)
    if (u.origin === app.origin && u.pathname === app.pathname) return u.origin + u.pathname
    const local = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
    if (local && isTester(env) && allowedOrigins(env).includes(u.origin)) return u.origin + u.pathname
  } catch {
    /* not an address */
  }
  return env.APP_URL
}

/*
 * A provider's callback doesn't save anything. Whoever approved on the provider's page needn't
 * be the user who started: a sign-in link can be passed on, and saving at the callback would put
 * the approver's Gmail, Whoop or bank in the account of whoever sent the link. So the callback
 * parks what came back (the provider's one-time code) under a fresh claim code and sends the
 * browser back to the app with it; the app there claims it with its own device sign-in, and the
 * sign-in is finished only when that device's user is the one who started it.
 */

export type SignInKind = 'whoop' | 'mail' | 'bank'

/** How long a parked sign-in waits for the app (seconds). */
export const CLAIM_TTL = 300

const claimKey = (code: string) => `claim:${code}`

interface Parked {
  kind: SignInKind
  /** Who started it ('' when the state named no one). */
  uid: string
  at: number
  data: unknown
}

/** What a claim tells the app: the result, and the page to show it on (hash route). */
export interface Claimed {
  result: string
  hash?: string
}

/**
 * Parks a sign-in that came back from a provider (`saved` is its state) and sends the browser
 * back to the app at `page` (e.g. '#/mail') with the claim code. A state that names no one
 * can't be claimed by anyone.
 */
export async function parkSignIn(env: Env, saved: { returnTo: string; uid?: unknown }, kind: SignInKind, page: string, data: object): Promise<Response> {
  const code = randomToken(16)
  const uid = typeof saved.uid === 'string' ? saved.uid : ''
  await putJson(rootEnv(env), claimKey(code), { kind, uid, at: Date.now(), data } satisfies Parked, { expirationTtl: CLAIM_TTL })
  return Response.redirect(`${saved.returnTo}${page}${page.includes('?') ? '&' : '?'}claim=${code}`, 302)
}

const validCode = (code: unknown): code is string => typeof code === 'string' && /^[\w-]{16,64}$/.test(code)

/**
 * The parked sign-in for this device's user (`env` is theirs): 'other' when someone else
 * started it, 'expired' when it's gone or too old. One try: the code is gone afterwards,
 * whoever tried, so one that came back to the wrong Hub can't be claimed later.
 */
export async function takeSignIn(env: Env, code: unknown): Promise<{ kind: SignInKind; data: unknown } | 'expired' | 'other'> {
  if (!validCode(code)) return 'expired'
  const root = rootEnv(env)
  const parked = await getJson<Parked>(root, claimKey(code))
  if (!parked) return 'expired'
  await root.HUB.delete(claimKey(code))
  if (!(Date.now() - parked.at <= CLAIM_TTL * 1000)) return 'expired'
  const me = env.user?.id
  if (!me || !parked.uid || parked.uid !== me) return 'other'
  return { kind: parked.kind, data: parked.data }
}

/** A sign-in that came back to a Hub that can't claim it (not signed in there): dropped, so it can't be claimed anywhere else. */
export async function dropSignIn(env: Env, code: unknown): Promise<void> {
  if (validCode(code)) await rootKv(env).delete(claimKey(code))
}
