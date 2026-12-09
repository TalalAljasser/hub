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
import { getJson, putJson, sha256hex, type Env, type KVNamespace } from './util'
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

/** Saved with an OAuth state (which stays in the shared part of the store), so the callback saves to the user who started. */
export function stateUser(env: Env): { uid?: string } {
  return env.user ? { uid: env.user.id } : {}
}

/**
 * Where an OAuth callback saves: the user who started the sign-in, as saved with its state.
 * States saved before Hub had more users say no one: those were the owner's. Null when that
 * user isn't allowed in any more.
 */
export function callbackUser(env: Env, saved: { uid?: unknown }): Env | null {
  if (saved.uid === undefined) return rootEnv(env)
  return typeof saved.uid === 'string' && isAllowed(env, saved.uid) ? forUser(env, saved.uid) : null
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
