import Dexie, { type EntityTable } from 'dexie'
import dexieCloud from 'dexie-cloud-addon'
import type { CalEvent, Idea, KV, Task, TaskList } from './types'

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
}

db.version(2).stores({
  tasks: 'id, done, due, listId, createdAt',
  lists: 'id, name',
  events: 'id, date, repeat',
  ideas: 'id, pinned, archived, createdAt, *tags',
  kv: 'key',
})

if (SYNC_URL) {
  db.cloud.configure({
    databaseUrl: SYNC_URL,
    // Works without signing in; sign in from Settings to start syncing.
    requireAuth: false,
    // Settings stay per device: prayer location, the app lock (Face ID keys are
    // tied to one device) and theme.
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
  version: 1
  exportedAt: string
  tasks: Task[]
  lists: TaskList[]
  events: CalEvent[]
  ideas: Idea[]
  settings: KV[]
}

// Lock secrets never leave the device in a backup.
const PRIVATE_KEYS = new Set(['lock'])

export async function exportBackup(): Promise<Backup> {
  const [tasks, lists, events, ideas, kv] = await Promise.all([
    db.tasks.toArray(),
    db.lists.toArray(),
    db.events.toArray(),
    db.ideas.toArray(),
    db.kv.toArray(),
  ])
  return {
    app: 'hub',
    version: 1,
    exportedAt: new Date().toISOString(),
    tasks,
    lists,
    events,
    ideas,
    settings: kv.filter((r) => !PRIVATE_KEYS.has(r.key)),
  }
}

export async function importBackup(data: unknown): Promise<void> {
  const b = data as Partial<Backup>
  if (!b || b.app !== 'hub' || !Array.isArray(b.tasks)) {
    throw new Error('This file is not a Hub backup.')
  }
  await db.transaction('rw', [db.tasks, db.lists, db.events, db.ideas, db.kv], async () => {
    await db.tasks.bulkPut(stripSync(b.tasks))
    await db.lists.bulkPut(stripSync(b.lists))
    await db.events.bulkPut(stripSync(b.events))
    await db.ideas.bulkPut(stripSync(b.ideas))
    await db.kv.bulkPut((b.settings ?? []).filter((r) => !PRIVATE_KEYS.has(r.key)))
  })
}

/** Drop sync bookkeeping so restored items belong to whoever is signed in now. */
function stripSync<T extends object>(rows: T[] | undefined): T[] {
  return (rows ?? []).map((r) => {
    const { owner: _o, realmId: _r, $ts: _t, ...rest } = r as T & { owner?: unknown; realmId?: unknown; $ts?: unknown }
    return rest as T
  })
}
