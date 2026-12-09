import Dexie, { type EntityTable } from 'dexie'
import dexieCloud from 'dexie-cloud-addon'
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

/** Dexie Cloud database used to sync between devices (set in .env). */
export const SYNC_URL = (import.meta.env.VITE_DEXIE_CLOUD_URL as string | undefined) || undefined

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
] as const

if (SYNC_URL) {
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
const VAULT_HEADER_ID = 'vault'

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
 */
export async function importBackup(data: unknown): Promise<{ vaultSkipped: number }> {
  const b = data as Partial<Backup>
  if (!b || b.app !== 'hub' || !Array.isArray(b.tasks)) {
    throw new Error('This file is not a Hub backup.')
  }
  const tables: Record<string, unknown[]> = { tasks: b.tasks, lists: b.lists ?? [], events: b.events ?? [], ideas: b.ideas ?? [], ...b.tables }
  const isHeader = (r: unknown) => !!r && typeof r === 'object' && (r as { id?: unknown }).id === VAULT_HEADER_ID
  return db.transaction('rw', [...DATA_TABLES.map((t) => db.table(t)), db.kv], async () => {
    const backupHeader = Array.isArray(tables.prefs) ? (tables.prefs.find(isHeader) as { value?: unknown } | undefined)?.value : undefined
    const skip = vaultClash((await db.prefs.get(VAULT_HEADER_ID))?.value, backupHeader)
    for (const t of DATA_TABLES) {
      let rows = tables[t]
      if (!Array.isArray(rows) || (skip && t === 'vault')) continue
      if (skip && t === 'prefs') rows = rows.filter((r) => !isHeader(r))
      await db.table(t).bulkPut(stripSync(rows as object[]))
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
  return (rows ?? []).map((r) => {
    const { owner: _o, realmId: _r, $ts: _t, ...rest } = r as T & { owner?: unknown; realmId?: unknown; $ts?: unknown }
    return rest as T
  })
}
