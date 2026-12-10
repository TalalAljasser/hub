/**
 * Delete account: everything the server keeps for a user goes, then their Dexie Cloud
 * account (and so everything Hub synced) is deleted too.
 *
 * POST /account/delete with "Authorization: Bearer <Dexie Cloud token>": a fresh sign-in
 * token, not a device key, so a lost or borrowed device alone can't delete an account.
 * Answers { ok: true, sync: 'deleted' | 'not-configured' | 'failed' }; for anything but
 * 'deleted' the app deletes the Dexie Cloud user itself (any user may delete themselves).
 */
import { bankDisconnect } from './bank'
import { mailDisconnect } from './mail'
import { LINK_RECORDS, USER_KEYS, bearer, forUser, linkKey, ownerId, rememberLink, rootKv, tokenUser, userKey, type LinkKind } from './users'
import { DAY, HttpError, json, type Env } from './util'
import { whoopDisconnect } from './whoop'

export async function deleteAccount(req: Request, env: Env): Promise<Response> {
  const token = bearer(req)
  const who = token ? await tokenUser(token, env) : null
  if (!who) throw new HttpError(401, 'Sign in again to delete your account.')
  await deleteServerData(env, who.uid)
  const sync = await deleteDexieUser(env, who.sub)
  console.log('account deleted', { sync })
  return json({ ok: true, sync })
}

/** Everything the server keeps for user `uid`, in KV and D1. Running it twice is harmless. */
export async function deleteServerData(rawEnv: Env, uid: string): Promise<void> {
  const env = forUser(rawEnv, uid)
  const root = rootKv(env)
  const quietly = (what: string, p: Promise<unknown>) => p.catch((e: unknown) => console.warn(`delete account: ${what} failed`, e instanceof Error ? e.message : e))

  // Connections first, handing their access back where the provider allows it.
  await quietly('whoop', whoopDisconnect(env))
  await quietly('gmail', mailDisconnect(env, 'google'))
  await quietly('outlook', mailDisconnect(env, 'microsoft'))
  await quietly('bank', bankDisconnect(env))

  // Secret links, and the index that says whose they are.
  for (const [kind, record] of Object.entries(LINK_RECORDS) as [LinkKind, string][]) {
    await quietly(`${kind} link`, rememberLink(env, kind, record, null))
  }

  // The user's own keys, and those from before D1 (device list, schedule, daily AI counts).
  const days = [0, 1, 2].map((n) => `ai-uses:${new Date(Date.now() - n * DAY).toISOString().slice(0, 10)}`)
  const names = [...USER_KEYS, 'device-ids', 'schedule', ...days]
  await Promise.all(names.map((k) => root.delete(userKey(uid, k))))

  // The owner's keys from before everyone had a prefix (kept for a while after moving them).
  if (uid === ownerId(rawEnv)) {
    for (const [kind, record] of Object.entries(LINK_RECORDS) as [LinkKind, string][]) {
      const raw = await root.get(record)
      const hash = raw ? ((JSON.parse(raw) as { hash?: unknown }).hash ?? null) : null
      if (typeof hash === 'string' && (await root.get(linkKey(kind, hash))) === uid) await root.delete(linkKey(kind, hash))
    }
    await Promise.all([...names, 'devices'].map((k) => root.delete(k)))
  }

  // D1: devices (and their old KV records), reminders, the brief, their Claude API key, old AI counts.
  const { results } = await env.DB.prepare('SELECT id FROM devices WHERE uid = ?1').bind(uid).all<{ id: string }>()
  await Promise.all(results.map((d) => root.delete(`device:${d.id}`)))
  const ids = JSON.stringify([`h:aikey:${uid}`, ...results.flatMap((d) => [`m:device:${d.id}`, `h:device:${d.id}`])])
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rate WHERE key IN (SELECT value FROM json_each(?1))').bind(ids),
    env.DB.prepare('DELETE FROM reminders WHERE uid = ?1').bind(uid),
    env.DB.prepare('DELETE FROM devices WHERE uid = ?1').bind(uid),
    env.DB.prepare('DELETE FROM schedules WHERE uid = ?1').bind(uid),
    env.DB.prepare('DELETE FROM briefs WHERE uid = ?1').bind(uid),
    env.DB.prepare('DELETE FROM ai_keys WHERE uid = ?1').bind(uid),
    env.DB.prepare('DELETE FROM ai_daily WHERE uid = ?1').bind(uid),
    env.DB.prepare('DELETE FROM connections WHERE uid = ?1').bind(uid),
    env.DB.prepare('DELETE FROM accounts WHERE uid = ?1').bind(uid),
  ])
}

/**
 * Deletes the user (`sub`, their Dexie Cloud id) and their synced data from Dexie Cloud,
 * with the client credentials in DEXIE_CLIENT_ID / DEXIE_CLIENT_SECRET.
 */
async function deleteDexieUser(env: Env, sub: string): Promise<'deleted' | 'not-configured' | 'failed'> {
  if (!env.DEXIE_CLIENT_ID || !env.DEXIE_CLIENT_SECRET) return 'not-configured'
  try {
    const res = await fetch(`${env.DEXIE_URL}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ grant_type: 'client_credentials', scopes: ['ACCESS_DB', 'GLOBAL_READ', 'GLOBAL_WRITE'], client_id: env.DEXIE_CLIENT_ID, client_secret: env.DEXIE_CLIENT_SECRET }),
    })
    const { accessToken } = (await res.json().catch(() => ({}))) as { accessToken?: string }
    if (!res.ok || !accessToken) {
      console.warn('delete account: Dexie Cloud token refused', res.status)
      return 'failed'
    }
    const del = await fetch(`${env.DEXIE_URL}/users/${encodeURIComponent(sub)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } })
    if (del.ok || del.status === 404) return 'deleted'
    console.warn('delete account: Dexie Cloud refused', del.status)
    return 'failed'
  } catch (e) {
    console.warn('delete account: Dexie Cloud unreachable', e instanceof Error ? e.message : e)
    return 'failed'
  }
}
