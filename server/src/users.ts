/**
 * Who is calling, and which part of the store is theirs.
 *
 * A user is the SHA-256 (hex) of their Dexie Cloud user id ("sub"). The owner is
 * OWNER_SUB_SHA256; anyone else has to be listed in ALLOWED_SUBS_SHA256 (empty: nobody).
 *
 * The owner's keys are the store's own, exactly as they were before Hub had more than one
 * user. Everyone else's are kept under u:<id>:<name> (userKey). The other modules keep using
 * env.HUB as before: forUser hands them an env whose HUB is the caller's part of the store,
 * and the few keys everyone shares go through rootEnv / rootKv.
 */
import { allowedOrigins, getJson, putJson, randomToken, sha256hex, type Env, type KVNamespace } from './util'
import { b64uDecode } from './webpush'

const HEX64 = /^[0-9a-f]{64}$/

/** The one place another user's key is made. */
export const userKey = (uid: string, name: string) => `u:${uid}:${name}`

export function ownerId(env: Env): string {
  return (env.OWNER_SUB_SHA256 ?? '').trim().toLowerCase()
}

/** Users allowed in besides the owner. */
export function friendIds(env: Env): string[] {
  const owner = ownerId(env)
  const ids = (env.ALLOWED_SUBS_SHA256 ?? '').split(/[\s,]+/).map((s) => s.trim().toLowerCase())
  return [...new Set(ids)].filter((s) => HEX64.test(s) && s !== owner)
}

export function isAllowed(env: Env, uid: string): boolean {
  return (!!uid && uid === ownerId(env)) || friendIds(env).includes(uid)
}

/** The store as this user sees it (call with the Worker's own env). */
export function forUser(env: Env, uid: string): Env {
  const root = rootKv(env)
  const owner = uid === ownerId(env)
  return { ...env, HUB: owner ? root : scoped(root, uid), user: { id: uid, owner, root } }
}

function scoped(kv: KVNamespace, uid: string): KVNamespace {
  return {
    get: (k) => kv.get(userKey(uid, k)),
    put: (k, v, options) => kv.put(userKey(uid, k), v, options),
    delete: (k) => kv.delete(userKey(uid, k)),
  }
}

/** The whole store. */
export function rootKv(env: Env): KVNamespace {
  return env.user?.root ?? env.HUB
}

/** env for keys everyone shares. */
export function rootEnv(env: Env): Env {
  return env.user ? { ...env, HUB: env.user.root, user: undefined } : env
}

/** The owner, or code that isn't acting for anyone in particular (which works on the owner's keys, as before). */
export function isOwner(env: Env): boolean {
  return !env.user || env.user.owner
}

/* ---------- Signing in ---------- */

/**
 * The user a Dexie Cloud sign-in token belongs to, when they're allowed in (else null).
 * The claims are checked here, then Dexie Cloud itself confirms the signature: a valid
 * token gets "not found" for a made-up object, a forged or expired one gets 401.
 */
export async function tokenUser(token: string, env: Env): Promise<string | null> {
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
  if (typeof claims.sub !== 'string') return null
  const uid = await sha256hex(claims.sub)
  if (!isAllowed(env, uid)) return null
  const res = await fetch(`${env.DEXIE_URL}/my/lists/hub-push-check`, { headers: { Authorization: `Bearer ${token}` } })
  return res.status === 404 || res.status === 200 ? uid : null
}

/* ---------- Secret links (Siri, Apple Pay, Apple Health) ---------- */

export type LinkKind = 'capture' | 'pay' | 'health'

/**
 * Remembers whose secret link a token is: call before saving the link's new record at
 * `recordKey` (hash null when the link is deleted). Only for users other than the owner,
 * whose links are found as before.
 */
export async function rememberLink(env: Env, kind: LinkKind, recordKey: string, hash: string | null): Promise<void> {
  if (isOwner(env)) return
  const root = rootKv(env)
  const old = await getJson<{ hash?: string }>(env, recordKey)
  if (old?.hash && old.hash !== hash) await root.delete(`link:${kind}:${old.hash}`)
  if (hash) await root.put(`link:${kind}:${hash}`, env.user!.id)
}

/**
 * The store a secret link posts into: its user's, or else the owner's. Either way the
 * link's module then checks the token against the record kept there, as before.
 */
export async function linkUser(env: Env, kind: LinkKind, token: string): Promise<Env> {
  if (!token || !friendIds(env).length) return env
  const uid = await rootKv(env).get(`link:${kind}:${await sha256hex(token)}`)
  return uid && isAllowed(env, uid) ? forUser(env, uid) : env
}

/* ---------- Sign-ins with other services (OAuth) ---------- */

/** Saved with an OAuth state (which stays in the shared part of the store): the user who started the sign-in. */
export function stateUser(env: Env): { uid?: string } {
  return env.user ? { uid: env.user.id } : {}
}

/**
 * Where a sign-in sends the browser back (`asked` is what the app sent): the app itself
 * (APP_URL), or for the owner, a copy running on their own computer (an allowed localhost
 * origin). Anything else gets APP_URL, so a sign-in can't be aimed at some other page on an
 * allowed site, where no app would claim (or drop) it.
 */
export function signInReturn(env: Env, asked: unknown): string {
  if (typeof asked !== 'string') return env.APP_URL
  try {
    const u = new URL(asked)
    const app = new URL(env.APP_URL)
    if (u.origin === app.origin && u.pathname === app.pathname) return u.origin + u.pathname
    const local = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
    if (local && isOwner(env) && allowedOrigins(env).includes(u.origin)) return u.origin + u.pathname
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
  /** Who started it ('' when the state named no one we know). */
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
 * back to the app at `page` (e.g. '#/mail') with the claim code. States saved before Hub had
 * more users say no one: those were the owner's.
 */
export async function parkSignIn(env: Env, saved: { returnTo: string; uid?: unknown }, kind: SignInKind, page: string, data: object): Promise<Response> {
  const code = randomToken(16)
  const uid = saved.uid === undefined ? ownerId(env) : typeof saved.uid === 'string' ? saved.uid : ''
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
  const me = env.user?.id ?? ownerId(env)
  if (!parked.uid || parked.uid !== me) return 'other'
  return { kind: parked.kind, data: parked.data }
}

/** A sign-in that came back to a Hub that can't claim it (not signed in there): dropped, so it can't be claimed anywhere else. */
export async function dropSignIn(env: Env, code: unknown): Promise<void> {
  if (validCode(code)) await rootKv(env).delete(claimKey(code))
}

/* ---------- Who the cron works for ---------- */

const USERS = 'users'

/** Puts a user other than the owner on the cron's list (the owner is always on it). */
export async function listUser(env: Env): Promise<void> {
  if (isOwner(env)) return
  const root = rootEnv(env)
  const ids = (await getJson<string[]>(root, USERS)) ?? []
  if (!ids.includes(env.user!.id)) await putJson(root, USERS, [...ids, env.user!.id])
}

/** The owner, then each allowed user who has registered a device. */
export async function cronUsers(env: Env): Promise<Env[]> {
  const owner = forUser(env, ownerId(env))
  const friends = friendIds(env)
  if (!friends.length) return [owner]
  const listed = (await getJson<string[]>(rootEnv(env), USERS)) ?? []
  return [owner, ...[...new Set(listed)].filter((uid) => friends.includes(uid)).map((uid) => forUser(env, uid))]
}
