import { toast } from '../../components/Toast'
import { db, newId } from '../../db'
import { todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { DEFAULT_MONEY_PREFS, readPref, writePref, type MoneyPrefs } from '../../lib/prefs'
import { oldId, privateId } from '../../lib/privateId'
import type { Expense, Subscription } from '../../types'
import { categoriseInBackground, learnCategory } from './aiCategories'
import { overdueRenewals } from './calc'
import { INCOME } from './categories'
import type { ImportRow } from './csv'
import { MERCHANTS_PREF, cachedCategory, type MerchantCache } from './merchants'

/* ---------- Expenses ---------- */

export async function addExpense(e: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>): Promise<Expense> {
  const now = Date.now()
  const row: Expense = { ...e, id: newId(), createdAt: now, updatedAt: now }
  if (!row.note?.trim()) delete row.note
  await db.expenses.add(row)
  return row
}

/** Saves an edited (or new, createdAt 0) expense. */
export async function saveExpense(e: Expense): Promise<void> {
  const now = Date.now()
  const row: Expense = { ...e, createdAt: e.createdAt || now, updatedAt: now }
  if (!row.note?.trim()) delete row.note
  else row.note = row.note.trim()
  await db.expenses.put(row)
}

/** The latest payment: on the newest day with one, the last added (ids say nothing about time). */
export async function latestExpense(): Promise<Expense | undefined> {
  const spent = (e: Expense) => !e.excluded && e.amount > 0
  const newest = await db.expenses.orderBy('date').reverse().filter(spent).first()
  if (!newest) return undefined
  const sameDay = await db.expenses.where('date').equals(newest.date).filter(spent).toArray()
  return sameDay.reduce((a, b) => (b.createdAt > a.createdAt ? b : a))
}

/**
 * Deletes expenses. Imported ones are remembered as deleted, so importing the same
 * statement again (or the bank link syncing) doesn't bring them back.
 */
export async function deleteExpense(id: string | string[]): Promise<void> {
  const ids = Array.isArray(id) ? id : [id]
  const rows = (await db.expenses.bulkGet(ids)).filter((e): e is Expense => !!e)
  const imported = rows.filter((e) => e.source === 'import').map((e) => e.id)
  await db.transaction('rw', db.expenses, db.prefs, async () => {
    if (imported.length) {
      const cur = (await readPref<IgnoredPrefs>(IGNORED))?.ids ?? []
      await writePref(IGNORED, { ids: [...new Set([...cur, ...imported])].slice(-5000) })
    }
    await db.expenses.bulkDelete(ids)
  })
}

/** Deletes expenses with a toast to undo it (which also lets imported ones come back on a later import). */
export async function removeExpenses(id: string | string[], text: string): Promise<void> {
  const ids = Array.isArray(id) ? id : [id]
  const rows = (await db.expenses.bulkGet(ids)).filter((e): e is Expense => !!e)
  if (!rows.length) return
  await deleteExpense(ids)
  haptic('warning')
  toast(text, {
    undo: () =>
      db.transaction('rw', db.expenses, db.prefs, async () => {
        await db.expenses.bulkPut(rows)
        const cur = (await readPref<IgnoredPrefs>(IGNORED))?.ids ?? []
        const back = new Set(ids.map(oldId))
        await writePref(IGNORED, { ids: cur.filter((x) => !back.has(oldId(x))) })
      }),
  })
}

/** Count (or stop counting) expenses in totals. */
export async function setExcluded(ids: string[], excluded: boolean): Promise<void> {
  const now = Date.now()
  await db.expenses.bulkUpdate(ids.map((key) => ({ key, changes: { excluded: excluded ? 1 : 0, updatedAt: now } })))
}

/** Re-files expenses; their shops are remembered under this category for next time. */
export async function setCategory(ids: string[], category: string): Promise<void> {
  const now = Date.now()
  const rows = (await db.expenses.bulkGet(ids)).filter((e): e is Expense => !!e)
  await db.expenses.bulkUpdate(ids.map((key) => ({ key, changes: { category, updatedAt: now } })))
  if (category !== INCOME) await learnCategory(rows.filter((e) => e.amount > 0).map((e) => e.note), category)
}

/** Imported expenses you deleted (synced), so they stay deleted. */
const IGNORED = 'money-ignored'
interface IgnoredPrefs {
  ids: string[]
}

/** Each id in both forms: statement rows deleted before private ids are listed by their old ids ('imp-…'). */
export async function ignoredIds(): Promise<Set<string>> {
  const ids = (await readPref<IgnoredPrefs>(IGNORED))?.ids ?? []
  return new Set(ids.flatMap((id) => [oldId(id), privateId(id)]))
}

/** Every expense dated within [start, end] (inclusive 'yyyy-MM-dd'). */
export function expensesBetween(start: string, end: string): Promise<Expense[]> {
  return db.expenses.where('date').between(start, end, true, true).toArray()
}

/* ---------- Subscriptions ---------- */

export async function saveSubscription(s: Subscription): Promise<void> {
  const now = Date.now()
  await db.subscriptions.put({ ...s, name: s.name.trim(), createdAt: s.createdAt || now, updatedAt: now })
}

export async function deleteSubscription(id: string): Promise<void> {
  await db.subscriptions.delete(id)
}

let rolling: Promise<number> | null = null

/**
 * Moves renewal dates that have passed forward by their cycle (Netflix on the
 * 1st becomes the 1st of next month). Runs when the Money page or tile loads.
 */
export function rollRenewals(today: string = todayKey()): Promise<number> {
  rolling ??= (async () => {
    try {
      const due = await db.subscriptions.where('next').below(today).toArray()
      const moves = overdueRenewals(due, today)
      if (moves.length === 0) return 0
      const now = Date.now()
      await db.transaction('rw', db.subscriptions, async () => {
        for (const m of moves) await db.subscriptions.update(m.id, { next: m.next, updatedAt: now })
      })
      return moves.length
    } finally {
      rolling = null
    }
  })()
  return rolling
}

/* ---------- Import ---------- */

/** Which of these ids are already saved (statement rows from before private ids by their old ids too). */
export async function savedIds(ids: string[]): Promise<Set<string>> {
  const [found, old] = await Promise.all([db.expenses.bulkGet(ids), db.expenses.bulkGet(ids.map(oldId))])
  return new Set(ids.filter((_, i) => found[i] || old[i]))
}

/**
 * Adds statement rows that aren't saved yet. Rows imported before are left
 * as they are, so re-importing never undoes edits or creates duplicates.
 * Shops filed before (by you or Claude) go straight to that category; new
 * shops are asked about in the background.
 */
export async function importRows(rows: ImportRow[], via?: string): Promise<number> {
  const fresh = await db.transaction('rw', db.expenses, db.prefs, async () => {
    const have = await savedIds(rows.map((r) => r.id))
    const ignored = await ignoredIds()
    const merchants = (await readPref<MerchantCache>(MERCHANTS_PREF)) ?? {}
    const categories = ((await readPref<Partial<MoneyPrefs>>('money'))?.categories ?? DEFAULT_MONEY_PREFS.categories) as string[]
    const now = Date.now()
    const fresh: Expense[] = rows
      .filter((r) => !have.has(r.id) && !ignored.has(r.id))
      .map((r, i) => ({
        id: r.id,
        amount: r.amount,
        currency: r.currency,
        category: (r.category !== INCOME && cachedCategory(r.description, merchants, categories)) || r.category,
        ...(r.description ? { note: r.description } : {}),
        date: r.date,
        source: 'import' as const,
        ...(via ? { via } : {}),
        createdAt: now + i,
        updatedAt: now + i,
      }))
    if (fresh.length) await db.expenses.bulkAdd(fresh)
    return fresh
  })
  categoriseInBackground(fresh.filter((e) => e.amount !== 0 && e.category !== INCOME && e.note).map((e) => e.id))
  return fresh.length
}
