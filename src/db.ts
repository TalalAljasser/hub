import Dexie, { type EntityTable, type Table } from 'dexie'
import dexieCloud from 'dexie-cloud-addon'
import { APP_NAME, SYNC_URL as SYNC_ADDRESS } from './config'
import type { Application } from './features/school/applications'
import { t } from './i18n'
import { noCloud } from './lib/noCloud'
import { OLD_ID_PREFIXES, hasOldId, mergeCopies, oldId, privateId, toPrivateRows, withoutSync } from './lib/privateId'
import type {
  Assessment,
  Countdown,
  Goal,
  HealthDay,
  IOU,
  Meal,
  MediaItem,
  Parcel,
  PrayerLog,
  Review,
  Routine,
  RoutineLog,
  SavingsGoal,
  Trip,
  VaultItem,
  WaterLog,
  CalEvent,
  Checklist,
  ChecklistItem,
  Course,
  Dhikr,
  Exam,
  Expense,
  Expiry,
  Fast,
  Habit,
  HabitLog,
  Idea,
  JournalEntry,
  KV,
  Person,
  Pref,
  QuranLog,
  StudySession,
  Subscription,
  Task,
  TaskList,
  Workout,
  WorkoutTemplate,
} from './types'

/** Dexie Cloud database used to sync between devices (set in .env, read in config.ts). */
export const SYNC_URL = SYNC_ADDRESS || undefined

/**
 * Everything is stored on the device in IndexedDB, so the app keeps working
 * (and remembers its last state) with no internet connection. When signed in,
 * Dexie Cloud syncs tasks, lists, events and ideas between your devices.
 */
export const db = new Dexie('hub', { addons: SYNC_URL ? [dexieCloud] : [] }) as Dexie & {
  tasks: EntityTable<Task, 'id'>
  lists: EntityTable<TaskList, 'id'>
  events: EntityTable<CalEvent, 'id'>
  ideas: EntityTable<Idea, 'id'>
  kv: EntityTable<KV, 'key'>
  prefs: EntityTable<Pref, 'id'>
  courses: EntityTable<Course, 'id'>
  exams: EntityTable<Exam, 'id'>
  assessments: EntityTable<Assessment, 'id'>
  studySessions: EntityTable<StudySession, 'id'>
  expenses: EntityTable<Expense, 'id'>
  subscriptions: EntityTable<Subscription, 'id'>
  journal: EntityTable<JournalEntry, 'id'>
  checklists: EntityTable<Checklist, 'id'>
  checklistItems: EntityTable<ChecklistItem, 'id'>
  people: EntityTable<Person, 'id'>
  expiries: EntityTable<Expiry, 'id'>
  habits: EntityTable<Habit, 'id'>
  habitLogs: EntityTable<HabitLog, 'id'>
  workoutTemplates: EntityTable<WorkoutTemplate, 'id'>
  workouts: EntityTable<Workout, 'id'>
  quranLogs: EntityTable<QuranLog, 'id'>
  fasts: EntityTable<Fast, 'id'>
  adhkar: EntityTable<Dhikr, 'id'>
  goals: EntityTable<Goal, 'id'>
  prayerLogs: EntityTable<PrayerLog, 'id'>
  savingsGoals: EntityTable<SavingsGoal, 'id'>
  ious: EntityTable<IOU, 'id'>
  trips: EntityTable<Trip, 'id'>
  parcels: EntityTable<Parcel, 'id'>
  media: EntityTable<MediaItem, 'id'>
  vault: EntityTable<VaultItem, 'id'>
  meals: EntityTable<Meal, 'id'>
  water: EntityTable<WaterLog, 'id'>
  healthDays: EntityTable<HealthDay, 'id'>
  countdowns: EntityTable<Countdown, 'id'>
  routines: EntityTable<Routine, 'id'>
  routineLogs: EntityTable<RoutineLog, 'id'>
  reviews: EntityTable<Review, 'id'>
  applications: EntityTable<Application, 'id'>
}

db.version(2).stores({
  tasks: 'id, done, due, listId, createdAt',
  lists: 'id, name',
  events: 'id, date, repeat',
  ideas: 'id, pinned, archived, createdAt, *tags',
  kv: 'key',
})

// v0.4: school, money, life, health and faith sections, plus synced settings.
db.version(3).stores({
  tasks: 'id, done, due, listId, createdAt, feedId',
  events: 'id, date, repeat, courseId, feedId',
  prefs: 'id',
  courses: 'id, name',
  exams: 'id, date, courseId',
  assessments: 'id, courseId',
  studySessions: 'id, start, courseId',
  expenses: 'id, date, category',
  subscriptions: 'id, next',
  journal: 'id, date',
  checklists: 'id, name',
  checklistItems: 'id, listId',
  people: 'id, name, birthday',
  expiries: 'id, date',
  habits: 'id, order',
  habitLogs: 'id, habitId, date',
  workoutTemplates: 'id, name',
  workouts: 'id, date',
  quranLogs: 'id, date',
  fasts: 'id, date',
  adhkar: 'id, order',
})

// v0.9: sub-tasks, goals, prayer log, savings, IOUs, trips, parcels, watch/read,
// the vault, meals, water, Apple Health days, countdowns, routines and weekly reviews.
db.version(4).stores({
  tasks: 'id, done, due, listId, createdAt, feedId, parentId',
  goals: 'id, order',
  prayerLogs: 'id, date',
  savingsGoals: 'id',
  ious: 'id, settled, date',
  trips: 'id, start',
  parcels: 'id, status',
  media: 'id, kind, status',
  vault: 'id',
  meals: 'id, date',
  water: 'id, date',
  healthDays: 'id, date',
  countdowns: 'id, date',
  routines: 'id, order',
  routineLogs: 'id, routineId, date',
  reviews: 'id, week',
})

// School → Applications: universities, jobs and scholarships. Random ids, synced like the rest.
db.version(5).stores({
  applications: 'id, status, deadline',
})

/** Every table that syncs between devices and goes into backups (kv stays per device). */
export const DATA_TABLES = [
  'tasks',
  'lists',
  'events',
  'ideas',
  'prefs',
  'courses',
  'exams',
  'assessments',
  'studySessions',
  'expenses',
  'subscriptions',
  'journal',
  'checklists',
  'checklistItems',
  'people',
  'expiries',
  'habits',
  'habitLogs',
  'workoutTemplates',
  'workouts',
  'quranLogs',
  'fasts',
  'adhkar',
  'goals',
  'prayerLogs',
  'savingsGoals',
  'ious',
  'trips',
  'parcels',
  'media',
  'vault',
  'meals',
  'water',
  'healthDays',
  'countdowns',
  'routines',
  'routineLogs',
  'reviews',
  'applications',
] as const

if (!SYNC_URL) {
  db.cloud = noCloud()
} else {
  db.cloud.configure({
    databaseUrl: SYNC_URL,
    // Works without signing in; sign in from Settings to start syncing.
    requireAuth: false,
    // kv stays per device: prayer location, the app lock (Face ID keys are tied to
    // one device), theme and hub layout. Shared settings live in 'prefs'.
    unsyncedTables: ['kv'],
    socialAuth: false,
    // Keep using the existing 'hub' database (by default Dexie Cloud would open a
    // new, empty 'hub-<id>' one and hide everything already saved on the device).
    nameSuffix: false,
  })
}

/** Works on plain http too (crypto.randomUUID needs a secure context). */
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto && globalThis.isSecureContext) {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.kv.get(key)
  return row === undefined ? fallback : (row.value as T)
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.kv.put({ key, value })
}

/** Ask the browser not to clear our data when storage runs low. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true
      return await navigator.storage.persist()
    }
  } catch {
    /* not supported */
  }
  return false
}

export interface Backup {
  app: 'hub'
  version: 1 | 2
  exportedAt: string
  tasks: Task[]
  lists: TaskList[]
  events: CalEvent[]
  ideas: Idea[]
  settings: KV[]
  /** v2: every other table, by name */
  tables?: Record<string, unknown[]>
}

// Secrets (lock, reminder device key, Siri and Apple Pay links) never leave the device in
// a backup, and things that only make sense here and now (timers, caches of what a server
// said, hints already seen) aren't restored.
const PRIVATE_KEYS = new Set([
  // Secrets
  'lock',
  'push',
  'push-once',
  'capture-link',
  'pay-link',
  // Timers and drafts
  'study-timer',
  'workout-draft',
  'rest-timer',
  // This device's own state
  'auto-located',
  'plates',
  'apple-health-hint',
  // Caches, fetched again when needed
  'weather',
  'rain-forecast',
  'whoop-cache',
  'whoop-history',
  'ai-brief',
  'mail-status',
  'mail-triage',
  'mail-insight',
  'gcal-status',
  'fx-rates',
  'mosques',
])
/** Per-item caches: an inbox per email account, a GitHub repo per project. */
const PRIVATE_PREFIXES = ['mail-inbox:', 'gh:']

function isPrivateKey(key: string): boolean {
  return PRIVATE_KEYS.has(key) || PRIVATE_PREFIXES.some((p) => key.startsWith(p))
}

export async function exportBackup(): Promise<Backup> {
  const all = await Promise.all(DATA_TABLES.map((t) => db.table(t).toArray()))
  const tables = Object.fromEntries(DATA_TABLES.map((t, i) => [t, all[i]]))
  const kv = await db.kv.toArray()
  return {
    app: 'hub',
    version: 2,
    exportedAt: new Date().toISOString(),
    tasks: tables.tasks as Task[],
    lists: tables.lists as TaskList[],
    events: tables.events as CalEvent[],
    ideas: tables.ideas as Idea[],
    settings: kv.filter((r) => !isPrivateKey(r.key)),
    tables,
  }
}

/** The vault's header (salt and check value) in the prefs table; see features/life/vault.ts. */
const VAULT_HEADER_ID = privateId('vault')

/**
 * Vault items only open with the vault they were sealed in. If this device's vault isn't
 * the backup's (a new passphrase, or a fresh vault, since the backup), restoring the
 * backup's header and items would leave everything sealed since unopenable for good.
 */
export function vaultClash(current: unknown, backup: unknown): boolean {
  const salt = (h: unknown) => (h && typeof h === 'object' ? (h as { salt?: unknown }).salt : undefined)
  const a = salt(current)
  const b = salt(backup)
  return typeof a === 'string' && typeof b === 'string' && a !== b
}

/**
 * Puts a backup's rows back (adding to what's here; nothing is cleared). Returns how many
 * vault items were left out because they belong to a different vault (see vaultClash).
 * Backups from before private ids have the old ids made from names and dates: those rows come
 * back under their private ids, in place of this device's copy of the same row.
 */
export async function importBackup(data: unknown): Promise<{ vaultSkipped: number }> {
  const b = data as Partial<Backup>
  if (!b || b.app !== 'hub' || !Array.isArray(b.tasks)) {
    throw new Error(t('This file is not a {app} backup.', { app: APP_NAME }))
  }
  const tables: Record<string, unknown[]> = { tasks: b.tasks, lists: b.lists ?? [], events: b.events ?? [], ideas: b.ideas ?? [], ...b.tables }
  const isHeader = (r: unknown) => !!r && typeof r === 'object' && privateId(String((r as { id?: unknown }).id)) === VAULT_HEADER_ID
  return db.transaction('rw', [...DATA_TABLES.map((t) => db.table(t)), db.kv], async () => {
    const backupHeader = Array.isArray(tables.prefs) ? (tables.prefs.find(isHeader) as { value?: unknown } | undefined)?.value : undefined
    const skip = vaultClash((await getOwn(db.prefs, VAULT_HEADER_ID))?.value, backupHeader)
    for (const t of DATA_TABLES) {
      let rows = tables[t]
      if (!Array.isArray(rows) || (skip && t === 'vault')) continue
      if (skip && t === 'prefs') rows = rows.filter((r) => !isHeader(r))
      const put = toPrivateRows(t, stripSync(rows as object[]))
      await db.table(t).bulkPut(put)
      // The restored row replaces this device's copy under its old id too.
      const old = put.map((r) => (r as { id?: unknown }).id).filter((id): id is string => typeof id === 'string' && id.startsWith('#') && hasOldId(t, oldId(id)))
      if (old.length) await db.table(t).bulkDelete(old.map(oldId))
    }
    await db.kv.bulkPut((b.settings ?? []).filter((r) => !isPrivateKey(r.key)))
    return { vaultSkipped: skip && Array.isArray(tables.vault) ? tables.vault.length : 0 }
  })
}

/**
 * "Erase everything": every table (school, money, journal… too, not just tasks and events)
 * and the per-device settings, except the app lock and this device's registration with the
 * reminder server (forgetting that would leave the old registration sending duplicates).
 */
export async function eraseEverything(): Promise<void> {
  await db.transaction('rw', [...DATA_TABLES.map((t) => db.table(t)), db.kv], async () => {
    for (const t of DATA_TABLES) await db.table(t).clear()
    await db.kv.where('key').noneOf(['lock', 'push', 'push-once']).delete()
  })
}

/** Drop sync bookkeeping so restored items belong to whoever is signed in now. */
function stripSync<T extends object>(rows: T[] | undefined): T[] {
  return (rows ?? []).map(withoutSync)
}

/* ---------- Private ids (see lib/privateId.ts) ---------- */

type Keyed = { id: string }

/**
 * A row by its private id, or (until moveToPrivateIds has moved it) by its old id. Either
 * way it comes back with its private id, so saving it saves the private row.
 */
export async function getOwn<T extends Keyed, TInsert>(table: Table<T, string, TInsert>, id: string): Promise<T | undefined> {
  const mine = await table.get(privateId(id))
  if (mine) return mine
  const old = await table.get(oldId(id))
  return old ? { ...old, id: privateId(id) } : undefined
}

/** getOwn for several ids at once (same order; undefined where there's no row). */
export async function getOwnMany<T extends Keyed, TInsert>(table: Table<T, string, TInsert>, ids: string[]): Promise<(T | undefined)[]> {
  const mine = await table.bulkGet(ids.map(privateId))
  const old = await table.bulkGet(ids.map(oldId))
  return ids.map((id, i) => mine[i] ?? (old[i] ? { ...old[i], id: privateId(id) } : undefined))
}

/**
 * Saves rows under their private ids; a copy still under the old id goes, so there's only one.
 * The row saved was read with getOwn, so it already holds the old copy when that was the only
 * one; when both were there (an old copy synced in just now), the old one is merged in.
 */
export async function putOwn<T extends Keyed, TInsert>(table: Table<T, string, TInsert>, rows: T | T[]): Promise<void> {
  const list = (Array.isArray(rows) ? rows : [rows]).map((r) => ({ ...r, id: privateId(r.id) }))
  if (!list.length) return
  await db.transaction('rw', table, async () => {
    const old = list.map((r) => oldId(r.id))
    const [olds, mine] = await Promise.all([table.bulkGet(old), table.bulkGet(list.map((r) => r.id))])
    await table.bulkPut(list.map((r, i) => (olds[i] && mine[i] ? mergeCopies(olds[i], r) : r)) as unknown as TInsert[])
    const gone = old.filter((_, i) => olds[i])
    if (gone.length) await table.bulkDelete(gone)
  })
}

/** Deletes a row under its private id and its old one. */
export async function deleteOwn<T extends Keyed, TInsert>(table: Table<T, string, TInsert>, id: string): Promise<void> {
  await table.bulkDelete([privateId(id), oldId(id)])
}

/**
 * Moves rows still under their old ids (names and dates, from before private ids) to private ids;
 * where the private row is there already, the two are merged (newer wins, see mergeCopies).
 * Copy, then delete the old row, one table at a time. Safe to run again and again, and on
 * several devices at once: they all make the same private row from the same old one, and an
 * old row that turns up later (from a device still on 0.9) is merged the next time this runs.
 * Returns how many rows moved.
 */
export async function moveToPrivateIds(): Promise<number> {
  let moved = 0
  for (const [name, prefix] of Object.entries(OLD_ID_PREFIXES)) {
    const table = db.table<Keyed & Record<string, unknown>, string>(name)
    // Keys only, and no write transaction unless there's something to move: this runs after every sync.
    const oldKeys = async () => (await table.where('id').startsWith(prefix).primaryKeys()).filter((k) => hasOldId(name, k))
    if (!(await oldKeys()).length) continue
    moved += await db.transaction('rw', table, async () => {
      const rows = (await table.bulkGet(await oldKeys())).filter((r): r is Keyed & Record<string, unknown> => !!r)
      if (!rows.length) return 0
      const ids = rows.map((r) => privateId(r.id))
      const there = await table.bulkGet(ids)
      await table.bulkPut(rows.map((r, i) => (there[i] ? mergeCopies(r, there[i]) : withoutSync({ ...r, id: ids[i] }))))
      await table.bulkDelete(rows.map((r) => r.id))
      return rows.length
    })
  }
  return moved
}

let moving: Promise<void> | null = null
let moveAgain = false

/** Runs moveToPrivateIds, one run at a time (a call while one is running runs once more after it). */
function requestMove(): void {
  if (moving) {
    moveAgain = true
    return
  }
  moving = moveToPrivateIds()
    .then((n) => {
      if (n) console.info(`Moved ${n} rows to private ids.`)
    })
    .catch((e: unknown) => console.warn('Moving to private ids:', e))
    .finally(() => {
      moving = null
      if (moveAgain) {
        moveAgain = false
        requestMove()
      }
    })
}

/** Whether this device is signed in to sync (read from Dexie Cloud's own table; true if unsure). */
async function signedIn(): Promise<boolean> {
  try {
    const logins = (await db.table('$logins').toArray()) as { isLoggedIn?: boolean }[]
    return logins.some((l) => l.isLoggedIn)
  } catch {
    return true
  }
}

/**
 * Call once at start. Signed out (or no sync), this device's rows are all there is, so they
 * move straight away (and go up under their private ids if it signs in later). Signed in,
 * they move after each sync: first another device's moved (and maybe since changed) rows
 * arrive and get merged with, rather than an older copy from here being sent up over them.
 * Until then getOwn finds rows by their old ids.
 */
export async function startPrivateIds(): Promise<void> {
  if (!SYNC_URL) return requestMove()
  db.cloud.events.syncComplete.subscribe(() => requestMove())
  await db.open()
  if (!(await signedIn())) requestMove()
}
