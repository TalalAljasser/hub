import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db } from '../../db'
import { DEFAULT_MONEY_PREFS, usePref, type MoneyPrefs } from '../../lib/prefs'
import type { Expense, Subscription } from '../../types'
import { monthBounds } from './calc'
import { expensesBetween, rollRenewals } from './store'

export function useMoneyPrefs() {
  return usePref<MoneyPrefs>('money', DEFAULT_MONEY_PREFS)
}

/** A month's expenses ('yyyy-MM'); undefined while loading. */
export function useMonthExpenses(month: string): Expense[] | undefined {
  const { start, end } = monthBounds(month)
  return useLiveQuery(() => expensesBetween(start, end), [start, end])
}

export function useSubscriptions(): Subscription[] | undefined {
  return useLiveQuery(() => db.subscriptions.toArray(), [])
}

/** Moves passed renewal dates forward whenever the day changes. */
export function useRollRenewals(today: string): void {
  useEffect(() => {
    void rollRenewals(today)
  }, [today])
}
