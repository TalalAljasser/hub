import { differenceInCalendarDays } from 'date-fns'
import { fromKey } from '../../lib/dates'
import type { SavingsGoal } from '../../types'
import { ceilMoney, round } from './format'
import { convert, type FxRates } from './fx'

/** How far along a goal is, 0–1 (can pass 1). */
export function progress(g: Pick<SavingsGoal, 'saved' | 'target'>): number {
  return g.target > 0 ? Math.max(0, g.saved) / g.target : 0
}

export const isReached = (g: Pick<SavingsGoal, 'saved' | 'target'>) => g.target > 0 && g.saved >= g.target

export interface GoalPlan {
  /** Still to save */
  left: number
  /** Days to the deadline (negative once it's passed); null with no deadline */
  days: number | null
  /** Weeks to the deadline, rounded up (at least 1) */
  weeks: number | null
  /** To save each week to make it (rounded up to the currency's smallest unit) */
  perWeek: number | null
  /** And each month (about 4.35 weeks) */
  perMonth: number | null
  status: 'done' | 'no-deadline' | 'on-track' | 'passed'
}

/** "Save £x a week to make it": what's left, spread over the weeks to the deadline. */
export function planGoal(g: Pick<SavingsGoal, 'saved' | 'target' | 'deadline' | 'currency'>, today: string): GoalPlan {
  const left = round(Math.max(0, g.target - g.saved))
  const days = g.deadline ? differenceInCalendarDays(fromKey(g.deadline), fromKey(today)) : null
  if (left <= 0) return { left: 0, days, weeks: null, perWeek: null, perMonth: null, status: 'done' }
  if (days === null || Number.isNaN(days)) return { left, days: null, weeks: null, perWeek: null, perMonth: null, status: 'no-deadline' }
  if (days < 0) return { left, days, weeks: null, perWeek: null, perMonth: null, status: 'passed' }
  const weeks = Math.max(1, Math.ceil(days / 7))
  const months = Math.max(1, Math.ceil(days / (365.25 / 12)))
  return { left, days, weeks, perWeek: ceilMoney(left / weeks, g.currency), perMonth: ceilMoney(left / months, g.currency), status: 'on-track' }
}

/** A goal after putting money in (positive) or taking it out (negative); never below zero saved. */
export function withDeposit(g: SavingsGoal, amount: number, date: string, now = Date.now()): SavingsGoal {
  const saved = round(Math.max(0, g.saved + amount))
  const moved = round(saved - g.saved)
  const deposits = moved ? [...(g.deposits ?? []), { date, amount: moved }].slice(-200) : g.deposits
  return { ...g, saved, ...(deposits ? { deposits } : {}), updatedAt: now }
}

/** Open goals first (closest deadline first, then name), then reached ones; archived left out. */
export function sortGoals(goals: SavingsGoal[]): SavingsGoal[] {
  return goals
    .filter((g) => !g.archived)
    .sort((a, b) => {
      const ra = isReached(a) ? 1 : 0
      const rb = isReached(b) ? 1 : 0
      if (ra !== rb) return ra - rb
      return (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.name.localeCompare(b.name)
    })
}

/**
 * Everything saved in open (not archived) goals, in `currency`. Goals in other
 * currencies are converted with `rates`; ones that can't be are counted in `leftOut`.
 */
export function totalSaved(goals: SavingsGoal[], currency: string, rates?: FxRates | null): { total: number; leftOut: number } {
  let total = 0
  let leftOut = 0
  for (const g of goals) {
    if (g.archived || g.saved <= 0) continue
    const v = g.currency === currency ? g.saved : convert(g.saved, g.currency, currency, rates)
    if (v === null) leftOut++
    else total += v
  }
  return { total: round(total), leftOut }
}
