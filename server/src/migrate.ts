/**
 * Moves what the server kept before D1 and per-user keys across, once:
 * - the owner's keys, which had no prefix, to u:<owner>:<name> like everyone else's, and an
 *   index entry for each of the owner's secret links;
 * - every device (the owner's 'devices' map and 'device-ids' list, each other user's
 *   u:<id>:device-ids, the records at device:<id>) and their reminders, to D1;
 * - each user's shared schedule, to D1;
 * - which users have Whoop or Outlook connected, for the half-hourly job.
 *
 * Nothing is overwritten: a key already under the new name, or a device already in D1,
 * stays as it is, so running it again (two isolates at once, or after a failure) is harmless.
 * The old keys are kept for 30 days and then expire, so the previous server could still be
 * put back for a while. When it's done, D1's meta table says so and it doesn't run again.
 */
import { replaceReminders, type Reminder } from './devices'
import { LINK_RECORDS, USER_KEYS, linkKey, ownerId, userKey, type LinkKind } from './users'
import { DAY, type Env, type KVNamespace } from './util'
import type { PushSubscriptionJSON } from './webpush'

const MARK = 'legacy-kv-v1'
const KEEP = { expirationTtl: 30 * DAY / 1000 }

interface OldDevice {
  id: string
  keyHash: string
  name?: string
  createdAt?: number
  uid?: string
  sub?: PushSubscriptionJSON | null
  prayers?: Reminder[]
  once?: Reminder[]
}

let done: Promise<void> | null = null

/** Runs the move once per isolate (and only if D1 says it hasn't happened yet). */
export function ensureMigrated(env: Env): Promise<void> {
  done ??= migrate(env).catch((e: unknown) => {
    done = null
    console.error('migration failed', e)
    throw e
  })
  return done
}

/** For tests: forget that this isolate has checked. */
export function resetMigration(): void {
  done = null
}

export async function migrate(env: Env): Promise<void> {
  if (await env.DB.prepare('SELECT 1 AS yes FROM meta WHERE key = ?1').bind(MARK).first()) return
  const kv = env.HUB
  const owner = ownerId(env)
  const now = Date.now()

  // Who had anything: the owner, and the users on the old shared list.
  const listed = parse<unknown[]>(await kv.get('users')) ?? []
  const others = listed.filter((u): u is string => typeof u === 'string' && /^[0-9a-f]{64}$/.test(u) && u !== owner)

  if (owner) await moveOwnerKeys(kv, owner)

  // Devices: the owner's (both old forms) and everyone else's.
  const found = new Map<string, OldDevice>()
  if (owner) {
    const map = parse<Record<string, OldDevice>>(await kv.get('devices')) ?? {}
    for (const d of Object.values(map)) if (d && typeof d.id === 'string') found.set(d.id, { ...d, uid: d.uid ?? owner })
  }
  const lists: [string, string][] = [...(owner ? [[owner, 'device-ids'] as [string, string]] : []), ...others.map((u) => [u, userKey(u, 'device-ids')] as [string, string])]
  for (const [uid, key] of lists) {
    const ids = parse<unknown[]>(await kv.get(key)) ?? []
    for (const id of ids) {
      if (typeof id !== 'string') continue
      const d = parse<OldDevice>(await kv.get(`device:${id}`))
      if (d && typeof d.keyHash === 'string') found.set(id, { ...d, uid: d.uid ?? uid })
    }
  }
  for (const d of found.values()) {
    if (!d.uid || typeof d.keyHash !== 'string') continue
    const sub = d.sub && typeof d.sub.endpoint === 'string' ? JSON.stringify(d.sub) : null
    const res = await env.DB.prepare('INSERT OR IGNORE INTO devices (id, uid, key_hash, name, created_at, sub) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(d.id, d.uid, d.keyHash, (d.name ?? 'Device').slice(0, 40), d.createdAt ?? now, sub)
      .run()
    if (!res.meta.changes) continue
    await env.DB.prepare('INSERT OR IGNORE INTO accounts (uid, plus, created_at) VALUES (?1, 0, ?2)').bind(d.uid, now).run()
    const future = (list?: Reminder[]) => (Array.isArray(list) ? list.filter((r) => r && typeof r.at === 'number' && r.at > now) : [])
    await replaceReminders(env.DB, d.uid, d.id, 'prayer', future(d.prayers))
    await replaceReminders(env.DB, d.uid, d.id, 'once', future(d.once))
    const raw = await kv.get(`device:${d.id}`)
    if (raw) await kv.put(`device:${d.id}`, raw, KEEP)
  }

  // Schedules, and connections the half-hourly job keeps fresh.
  for (const uid of [...(owner ? [owner] : []), ...others]) {
    const scheduleKey = userKey(uid, 'schedule')
    const schedule = parse<{ hash?: string; items?: Reminder[] }>(await kv.get(scheduleKey))
    const items = (schedule?.items ?? []).filter((r) => r && typeof r.at === 'number' && r.at > now)
    const exists = await env.DB.prepare('SELECT 1 AS yes FROM schedules WHERE uid = ?1').bind(uid).first()
    if (!exists && items.length) {
      await replaceReminders(env.DB, uid, '', 'schedule', items)
      await env.DB.prepare('INSERT OR IGNORE INTO schedules (uid, hash, updated_at) VALUES (?1, ?2, ?3)').bind(uid, '', now).run()
    }
    for (const [provider, key] of [
      ['whoop', 'whoop'],
      ['microsoft', 'mail:microsoft'],
    ]) {
      if (await kv.get(userKey(uid, key))) await env.DB.prepare('INSERT OR IGNORE INTO connections (uid, provider) VALUES (?1, ?2)').bind(uid, provider).run()
    }
  }

  // The old lists, kept a while like the rest.
  for (const key of ['users', ...(owner ? ['devices'] : []), ...lists.map(([, k]) => k)]) {
    const raw = await kv.get(key)
    if (raw) await kv.put(key, raw, KEEP)
  }
  await env.DB.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?1, ?2)').bind(MARK, new Date(now).toISOString()).run()
  console.log('migration done', { devices: found.size, users: others.length + (owner ? 1 : 0) })
}

/** The owner's keys without a prefix → u:<owner>:<name>, and their secret links into the index. */
async function moveOwnerKeys(kv: KVNamespace, owner: string): Promise<void> {
  for (const name of [...USER_KEYS, 'device-ids', 'schedule']) {
    const raw = await kv.get(name)
    if (raw === null) continue
    if ((await kv.get(userKey(owner, name))) === null) await kv.put(userKey(owner, name), raw)
    await kv.put(name, raw, KEEP)
  }
  for (const [kind, record] of Object.entries(LINK_RECORDS) as [LinkKind, string][]) {
    const saved = parse<{ hash?: unknown }>(await kv.get(userKey(owner, record)))
    if (typeof saved?.hash === 'string' && (await kv.get(linkKey(kind, saved.hash))) === null) await kv.put(linkKey(kind, saved.hash), owner)
  }
}

function parse<T>(raw: string | null): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}
