import { useLiveQuery } from 'dexie-react-hooks'
import { toast } from '../../components/Toast'
import { db } from '../../db'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { SavingsGoal } from '../../types'
import { formatMoney, round } from './format'
import { isReached, withDeposit } from './savings'

export function useSavingsGoals(): SavingsGoal[] | undefined {
  return useLiveQuery(() => db.savingsGoals.toArray(), [])
}

/** Saves a new (createdAt 0) or edited goal. */
export async function saveGoal(g: SavingsGoal): Promise<void> {
  const now = Date.now()
  const row: SavingsGoal = { ...g, name: g.name.trim(), createdAt: g.createdAt || now, updatedAt: now }
  if (!row.deadline) delete row.deadline
  await db.savingsGoals.put(row)
}

/** Takes one deposit back out of the goal as it is now, so later changes (or deleting it) stay. */
async function undoDeposit(id: string, moved: number, date: string): Promise<void> {
  if (!moved) return
  await db.transaction('rw', db.savingsGoals, async () => {
    const g = await db.savingsGoals.get(id)
    if (!g) return
    const deposits = [...(g.deposits ?? [])]
    const i = deposits.map((d) => d.date === date && d.amount === moved).lastIndexOf(true)
    if (i >= 0) deposits.splice(i, 1)
    await db.savingsGoals.put({ ...g, saved: round(Math.max(0, g.saved - moved)), deposits, updatedAt: Date.now() })
  })
}

/** Puts money in (or takes it out, negative) with a toast to undo it. */
export async function depositTo(id: string, amount: number, date: string): Promise<void> {
  const before = await db.savingsGoals.get(id)
  if (!before || !amount) return
  const after = withDeposit(before, amount, date)
  await db.savingsGoals.put(after)
  const moved = round(after.saved - before.saved)
  const reached = !isReached(before) && isReached(after)
  haptic(reached ? 'success' : 'light')
  toast(
    reached
      ? t('{name}: goal reached!', { name: after.name })
      : moved >= 0
        ? t('Added {amount} to {name}', { amount: formatMoney(moved, after.currency), name: after.name })
        : t('Took {amount} out of {name}', { amount: formatMoney(-moved, after.currency), name: after.name }),
    { tone: reached ? 'success' : 'default', undo: () => undoDeposit(id, moved, date) },
  )
}

export async function setArchived(id: string, archived: boolean): Promise<void> {
  await db.savingsGoals.update(id, { archived: archived ? 1 : 0, updatedAt: Date.now() })
}
