/**
 * Devices and the reminders they get, kept in D1 (migrations/0001_hub.sql).
 *
 * A device is registered with a Dexie Cloud sign-in and gets its own key for later
 * requests. Reminders come in three kinds: a user's shared schedule (from any of their
 * devices, sent to all of them), and each device's own prayer times and one-offs. An upload
 * only writes the reminders that changed, and the every-minute job reads only what's due.
 */
import { DAY, sha256hex, type D1Database, type D1PreparedStatement, type Env } from './util'
import type { PushSubscriptionJSON, Vapid } from './webpush'

export interface Reminder {
  at: number
  title: string
  body: string
  url: string
  tag: string
  /** Number to show on the app icon. */
  badge?: number
}

export type ReminderKind = 'schedule' | 'prayer' | 'once'

export interface Device {
  id: string
  uid: string
  keyHash: string
  name: string
  createdAt: number
  sub: PushSubscriptionJSON | null
}

interface DeviceRow {
  id: string
  uid: string
  key_hash: string
  name: string
  created_at: number
  sub: string | null
}

/** Most devices one user keeps; registering another lets go of the oldest without reminders. */
export const MAX_DEVICES = 20

function parseSub(raw: string | null): PushSubscriptionJSON | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as PushSubscriptionJSON
  } catch {
    return null
  }
}

const toDevice = (r: DeviceRow): Device => ({ id: r.id, uid: r.uid, keyHash: r.key_hash, name: r.name, createdAt: r.created_at, sub: parseSub(r.sub) })

export async function getDevice(db: D1Database, id: string): Promise<Device | null> {
  const row = await db.prepare('SELECT id, uid, key_hash, name, created_at, sub FROM devices WHERE id = ?1').bind(id).first<DeviceRow>()
  return row ? toDevice(row) : null
}

/** Adds a device, making room first if the user already has MAX_DEVICES. False when every one of them has reminders on. */
export async function addDevice(db: D1Database, d: Device): Promise<boolean> {
  const { results } = await db.prepare('SELECT id, sub IS NOT NULL AS subscribed FROM devices WHERE uid = ?1 ORDER BY created_at').bind(d.uid).all<{ id: string; subscribed: number }>()
  const spare = results.filter((r) => !r.subscribed)
  const extra = results.length - MAX_DEVICES + 1
  if (extra > spare.length) return false
  const statements: D1PreparedStatement[] = spare.slice(0, Math.max(0, extra)).flatMap((r) => forgetDeviceStatements(db, d.uid, r.id))
  statements.push(
    db.prepare('INSERT INTO devices (id, uid, key_hash, name, created_at, sub) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(d.id, d.uid, d.keyHash, d.name, d.createdAt, d.sub ? JSON.stringify(d.sub) : null),
    db.prepare('INSERT OR IGNORE INTO accounts (uid, plus, created_at) VALUES (?1, 0, ?2)').bind(d.uid, d.createdAt),
  )
  await db.batch(statements)
  return true
}

/** A user's devices, oldest first, and whether each has prayer times to send. */
export async function userDevices(db: D1Database, uid: string): Promise<(Device & { prayers: boolean })[]> {
  const { results } = await db
    .prepare(
      `SELECT d.id, d.uid, d.key_hash, d.name, d.created_at, d.sub,
        EXISTS (SELECT 1 FROM reminders r WHERE r.uid = d.uid AND r.device_id = d.id AND r.kind = 'prayer') AS prayers
       FROM devices d WHERE d.uid = ?1 ORDER BY d.created_at, d.id`,
    )
    .bind(uid)
    .all<DeviceRow & { prayers: number }>()
  return results.map((r) => ({ ...toDevice(r), prayers: !!r.prayers }))
}

export async function hasPushDevice(db: D1Database, uid: string): Promise<boolean> {
  return !!(await db.prepare('SELECT 1 AS yes FROM devices WHERE uid = ?1 AND sub IS NOT NULL LIMIT 1').bind(uid).first())
}

export async function saveDevice(db: D1Database, d: Device): Promise<void> {
  await db.prepare('UPDATE devices SET name = ?2, sub = ?3 WHERE id = ?1').bind(d.id, d.name, d.sub ? JSON.stringify(d.sub) : null).run()
}

/** Forgets a subscription the push service says is gone, unless the device has a new one by now. */
export async function dropSubscription(db: D1Database, id: string, endpoint: string): Promise<void> {
  await db.prepare(`UPDATE devices SET sub = NULL WHERE id = ?1 AND json_extract(sub, '$.endpoint') = ?2`).bind(id, endpoint).run()
}

function forgetDeviceStatements(db: D1Database, uid: string, id: string): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM reminders WHERE uid = ?1 AND device_id = ?2').bind(uid, id),
    db.prepare('DELETE FROM rate WHERE key IN (?1, ?2)').bind(`m:device:${id}`, `h:device:${id}`),
    db.prepare('DELETE FROM devices WHERE id = ?1 AND uid = ?2').bind(id, uid),
  ]
}

export async function deleteDevice(db: D1Database, uid: string, id: string): Promise<void> {
  await db.batch(forgetDeviceStatements(db, uid, id))
}

/** Reminders are only kept while one of the user's devices can receive them. */
export async function forgetScheduleIfUnheard(db: D1Database, uid: string): Promise<void> {
  if (await hasPushDevice(db, uid)) return
  await db.batch([
    db.prepare(`DELETE FROM reminders WHERE uid = ?1 AND device_id = ''`).bind(uid),
    db.prepare('DELETE FROM schedules WHERE uid = ?1').bind(uid),
  ])
}

/* ---------- Reminders ---------- */

async function reminderHash(r: Reminder): Promise<string> {
  return (await sha256hex(JSON.stringify([r.at, r.title, r.body, r.url, r.tag, r.badge ?? null]))).slice(0, 32)
}

/** Items per statement: well inside D1's limit on one value's size, even for long Arabic text. */
const CHUNK = 400

/**
 * Makes a device's (or, with device '', the user's shared) reminders of one kind exactly
 * `items`, writing only what changed. Returns how many rows were added and removed.
 */
export async function replaceReminders(db: D1Database, uid: string, deviceId: string, kind: ReminderKind, items: Reminder[]): Promise<{ added: number; removed: number }> {
  const want = new Map<string, Reminder>()
  for (const r of items) want.set(await reminderHash(r), r)
  const { results } = await db.prepare('SELECT h FROM reminders WHERE uid = ?1 AND device_id = ?2 AND kind = ?3').bind(uid, deviceId, kind).all<{ h: string }>()
  const have = new Set(results.map((r) => r.h))
  const gone = [...have].filter((h) => !want.has(h))
  const added = [...want].filter(([h]) => !have.has(h)).map(([h, r]) => ({ h, ...r, badge: r.badge ?? null }))
  const statements: D1PreparedStatement[] = []
  for (let i = 0; i < gone.length; i += CHUNK) {
    statements.push(
      db
        .prepare('DELETE FROM reminders WHERE uid = ?1 AND device_id = ?2 AND kind = ?3 AND h IN (SELECT value FROM json_each(?4))')
        .bind(uid, deviceId, kind, JSON.stringify(gone.slice(i, i + CHUNK))),
    )
  }
  for (let i = 0; i < added.length; i += CHUNK) {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO reminders (uid, device_id, kind, h, at, title, body, url, tag, badge)
           SELECT ?1, ?2, ?3, json_extract(value, '$.h'), json_extract(value, '$.at'), json_extract(value, '$.title'),
             json_extract(value, '$.body'), json_extract(value, '$.url'), json_extract(value, '$.tag'), json_extract(value, '$.badge')
           FROM json_each(?4)`,
        )
        .bind(uid, deviceId, kind, JSON.stringify(added.slice(i, i + CHUNK))),
    )
  }
  if (statements.length) await db.batch(statements)
  return { added: added.length, removed: gone.length }
}

/** A reminder due now, with the device it goes to. */
export interface DueReminder extends Reminder {
  device: string
  uid: string
  sub: PushSubscriptionJSON
}

/** What's due in (?1, ?2], for each device with reminders on: through the index on the time, so only those rows are read. */
export const DUE_SQL = `SELECT d.id AS device, d.uid AS uid, d.sub AS sub, r.at, r.title, r.body, r.url, r.tag, r.badge
  FROM reminders r JOIN devices d ON d.uid = r.uid AND (r.device_id = '' OR r.device_id = d.id)
  WHERE r.at > ?1 AND r.at <= ?2 AND d.sub IS NOT NULL
  ORDER BY d.id, r.at`

/** Everything due in (from, to], for each device with reminders on, in order. */
export async function dueReminders(db: D1Database, from: number, to: number): Promise<DueReminder[]> {
  const { results } = await db
    .prepare(DUE_SQL)
    .bind(from, to)
    .all<{ device: string; uid: string; sub: string; at: number; title: string; body: string; url: string; tag: string; badge: number | null }>()
  return results.flatMap((r) => {
    const sub = parseSub(r.sub)
    if (!sub) return []
    return [{ device: r.device, uid: r.uid, sub, at: r.at, title: r.title, body: r.body, url: r.url, tag: r.tag, ...(r.badge !== null ? { badge: r.badge } : {}) }]
  })
}

/** Hourly tidy-up: reminders long past, old rate-limit counts and old daily AI counts. */
export async function tidy(db: D1Database, now: number): Promise<void> {
  const oldDay = new Date(now - 40 * DAY).toISOString().slice(0, 10)
  await db.batch([
    db.prepare('DELETE FROM reminders WHERE at < ?1').bind(now - DAY),
    db.prepare('DELETE FROM rate WHERE slot < ?1').bind(now - 2 * DAY),
    db.prepare('DELETE FROM ai_daily WHERE day < ?1').bind(oldDay),
  ])
}

/** The server's push keys. */
export function vapid(env: Env): Vapid {
  return { publicKey: env.VAPID_PUBLIC_KEY, privateJwk: JSON.parse(env.VAPID_PRIVATE_JWK) as JsonWebKey, subject: env.VAPID_SUBJECT }
}
