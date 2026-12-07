import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId } from '../../db'
import type { Dhikr, Fast, QuranLog } from '../../types'
import { ADHKAR_KEY, bump, type AdhkarProgress } from './adhkar'
import { fastId } from './fasting'
import { applyReading, lastKnownPage, quranLogId } from './quran'

const NO_LOGS: QuranLog[] = []
const NO_FASTS: Fast[] = []
const NO_ADHKAR: Dhikr[] = []

/* ---------- Quran ---------- */

export function useQuranLogs(): QuranLog[] {
  return useLiveQuery(() => db.quranLogs.orderBy('date').toArray(), []) ?? NO_LOGS
}

/** Log reading for a day: add pages (+1, +5, -1) or set the page reached. */
export function logQuran(date: string, change: { add: number } | { reached: number }): Promise<void> {
  return db.transaction('rw', db.quranLogs, async () => {
    const all = await db.quranLogs.toArray()
    const today = all.find((l) => l.date === date)
    const before = lastKnownPage(all, date, true)
    const next = applyReading(today, before, change)
    await db.quranLogs.put({ id: quranLogId(date), date, pages: next.pages, lastPage: next.lastPage, updatedAt: Date.now() })
  })
}

/* ---------- Fasting ---------- */

export function useFasts(): Fast[] {
  return useLiveQuery(() => db.fasts.orderBy('date').reverse().toArray(), []) ?? NO_FASTS
}

/** The fast logged for one day, if any (undefined while loading, null if none). */
export function useFast(date: string): Fast | null | undefined {
  return useLiveQuery(() => db.fasts.get(fastId(date)).then((f) => f ?? null), [date])
}

export async function setFast(date: string, kind: Fast['kind']): Promise<void> {
  await db.fasts.put({ id: fastId(date), date, kind, updatedAt: Date.now() })
}

export async function removeFast(date: string): Promise<void> {
  await db.fasts.delete(fastId(date))
}

/** Mark or unmark a day of Ramadan as fasted. */
export async function toggleRamadanFast(date: string, fasted: boolean): Promise<void> {
  if (fasted) await setFast(date, 'ramadan')
  else await removeFast(date)
}

/* ---------- Adhkar ---------- */

export function useOwnAdhkar(): Dhikr[] {
  return useLiveQuery(() => db.adhkar.orderBy('order').toArray(), []) ?? NO_ADHKAR
}

export async function saveDhikr(d: Dhikr | null, fields: Pick<Dhikr, 'text' | 'count' | 'when'>): Promise<void> {
  const now = Date.now()
  const clean = { text: fields.text.trim(), count: Math.max(1, Math.round(fields.count) || 1), when: fields.when }
  if (d) {
    await db.adhkar.update(d.id, { ...clean, updatedAt: now })
  } else {
    const last = await db.adhkar.orderBy('order').last()
    await db.adhkar.add({ id: newId(), ...clean, order: (last?.order ?? 0) + 1, createdAt: now, updatedAt: now })
  }
}

export async function deleteDhikr(id: string): Promise<void> {
  await db.adhkar.delete(id)
}

/** One more recitation today (per device), in a transaction so quick taps all count. */
export function bumpAdhkar(today: string, key: string, max: number): Promise<void> {
  return db.transaction('rw', db.kv, async () => {
    const cur = (await db.kv.get(ADHKAR_KEY))?.value as AdhkarProgress | undefined
    await db.kv.put({ key: ADHKAR_KEY, value: bump(cur, today, key, max) })
  })
}

/** Clear today's counts for one period ('morning:' or 'evening:' keys). */
export function resetAdhkar(today: string, prefix: string): Promise<void> {
  return db.transaction('rw', db.kv, async () => {
    const cur = (await db.kv.get(ADHKAR_KEY))?.value as AdhkarProgress | undefined
    const counts = cur && cur.date === today ? cur.counts : {}
    const kept = Object.fromEntries(Object.entries(counts).filter(([k]) => !k.startsWith(prefix)))
    await db.kv.put({ key: ADHKAR_KEY, value: { date: today, counts: kept } satisfies AdhkarProgress })
  })
}
