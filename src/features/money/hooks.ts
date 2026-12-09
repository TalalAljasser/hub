import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo } from 'react'
import { db } from '../../db'
import { fromKey, toKey } from '../../lib/dates'
import { DEFAULT_MONEY_PREFS, usePref, type MoneyPrefs } from '../../lib/prefs'
import { useProfile } from '../../lib/profile'
import type { Expense, Subscription } from '../../types'
import { monthBounds, monthOf } from './calc'
import { useRates, type FxRates } from './fx'
import { safeToSpend, type SafeToSpend } from './safe'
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

/** Expenses from `start` to `end` (inclusive yyyy-MM-dd); undefined while loading. */
export function useExpensesBetween(start: string, end: string): Expense[] | undefined {
  return useLiveQuery(() => expensesBetween(start, end), [start, end])
}

/**
 * The second currency (Profile → secondCurrency, e.g. SAR) and today's rates from the
 * main currency; null when it isn't set or is the main one.
 */
export function useSecondCurrency(main: string): { code: string; rates: FxRates | null } | null {
  const [profile] = useProfile()
  const code = profile.secondCurrency?.trim().toUpperCase() ?? ''
  const wanted = !!code && code !== main.toUpperCase()
  const rates = useRates(wanted ? main : undefined)
  return wanted ? { code, rates } : null
}

/** Today's safe to spend and month-end forecast (current month, main currency); undefined while loading. */
export function useSafeToSpend(now: Date): { safe: SafeToSpend; prefs: MoneyPrefs } | undefined {
  const [prefs, , loaded] = useMoneyPrefs()
  const month = monthOf(now)
  const expenses = useMonthExpenses(month)
  const subs = useSubscriptions()
  const rates = useRates(prefs.currency)
  const day = toKey(now)
  const safe = useMemo(
    () =>
      expenses && subs
        ? safeToSpend({ expenses, subscriptions: subs, budget: prefs.budgets[''] ?? 0, currency: prefs.currency, now: fromKey(day), rates })
        : undefined,
    // Worked out per day (not per tick of the clock).
    [expenses, subs, prefs.budgets, prefs.currency, day, rates],
  )
  return safe && loaded ? { safe, prefs } : undefined
}
