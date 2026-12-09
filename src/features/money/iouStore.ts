import { useLiveQuery } from 'dexie-react-hooks'
import { toast } from '../../components/Toast'
import { db, newId } from '../../db'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { Expense, IOU, Person } from '../../types'
import { INCOME } from './categories'

export function useIous(): IOU[] | undefined {
  return useLiveQuery(() => db.ious.toArray(), [])
}

export function usePeople(): Person[] {
  return useLiveQuery(() => db.people.orderBy('name').toArray(), []) ?? []
}

/** The Life person with this name (any case), if there is one. */
export function personNamed(people: Person[], name: string): Person | undefined {
  const n = name.trim().toLowerCase()
  return n ? people.find((p) => p.name.trim().toLowerCase() === n) : undefined
}

export type NewIou = Pick<IOU, 'person' | 'amount' | 'currency' | 'direction' | 'date'> & Partial<Pick<IOU, 'personId' | 'note'>>

/** Saves IOUs (and optionally an expense, e.g. your share of a bill) in one go. */
export async function addIous(list: NewIou[], expense?: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>): Promise<void> {
  const now = Date.now()
  const rows: IOU[] = list.map((i, n) => {
    const row: IOU = { ...i, id: newId(), person: i.person.trim(), settled: 0, createdAt: now + n, updatedAt: now + n }
    if (!row.note?.trim()) delete row.note
    if (!row.personId) delete row.personId
    return row
  })
  await db.transaction('rw', db.ious, db.expenses, async () => {
    if (rows.length) await db.ious.bulkAdd(rows)
    if (expense) {
      const e: Expense = { ...expense, id: newId(), createdAt: now, updatedAt: now }
      if (!e.note?.trim()) delete e.note
      await db.expenses.add(e)
    }
  })
}

/** Marks IOUs settled (optionally logging money paid back to you), with a toast to undo it. */
export async function settle(ids: string[], name: string, moneyIn?: { amount: number; currency: string; date: string }): Promise<void> {
  const now = Date.now()
  let expenseId: string | undefined
  await db.transaction('rw', db.ious, db.expenses, async () => {
    await db.ious.bulkUpdate(ids.map((key) => ({ key, changes: { settled: 1 as const, updatedAt: now } })))
    if (moneyIn && moneyIn.amount > 0) {
      expenseId = newId()
      await db.expenses.add({
        id: expenseId,
        amount: -moneyIn.amount,
        currency: moneyIn.currency,
        category: INCOME,
        note: t('{name} paid you back', { name }),
        date: moneyIn.date,
        source: 'manual',
        createdAt: now,
        updatedAt: now,
      })
    }
  })
  haptic('success')
  toast(t('Settled up with {name}', { name }), {
    tone: 'success',
    undo: () =>
      db.transaction('rw', db.ious, db.expenses, async () => {
        await db.ious.bulkUpdate(ids.map((key) => ({ key, changes: { settled: 0 as const, updatedAt: Date.now() } })))
        if (expenseId) await db.expenses.delete(expenseId)
      }),
  })
}
