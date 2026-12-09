import { useLiveQuery } from 'dexie-react-hooks'
import { toast } from '../../components/Toast'
import { db } from '../../db'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { SavingsGoal } from '../../types'
import { formatMoney } from './format'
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

/** Puts money in (or takes it out, negative) with a toast to undo it. */
export async function depositTo(id: string, amount: number, date: string): Promise<void> {
  const before = await db.savingsGoals.get(id)
  if (!before || !amount) return
  const after = withDeposit(before, amount, date)
  await db.savingsGoals.put(after)
  const moved = after.saved - before.saved
  const reached = !isReached(before) && isReached(after)
  haptic(reached ? 'success' : 'light')
  toast(
    reached
      ? t('{name}: goal reached!', { name: after.name })
      : moved >= 0
        ? t('Added {amount} to {name}', { amount: formatMoney(moved, after.currency), name: after.name })
        : t('Took {amount} out of {name}', { amount: formatMoney(-moved, after.currency), name: after.name }),
    { tone: reached ? 'success' : 'default', undo: () => db.savingsGoals.put(before).then(() => undefined) },
  )
}

export async function setArchived(id: string, archived: boolean): Promise<void> {
  await db.savingsGoals.update(id, { archived: archived ? 1 : 0, updatedAt: Date.now() })
}
