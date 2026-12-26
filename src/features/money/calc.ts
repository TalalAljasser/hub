import { addDays, addMonths, addYears, differenceInCalendarDays, format, getDaysInMonth } from 'date-fns'
import { formatDateFns, msg, t, tn } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { Cycle, Expense, Subscription } from '../../types'
import { round } from './format'

/* ---------- Months ---------- */

/** 'yyyy-MM' for a date. */
export function monthOf(d: Date): string {
  return format(d, 'yyyy-MM')
}

/** First and last day ('yyyy-MM-dd') of a 'yyyy-MM' month. */
export function monthBounds(month: string): { start: string; end: string } {
  const first = fromKey(`${month}-01`)
  return { start: `${month}-01`, end: `${month}-${String(getDaysInMonth(first)).padStart(2, '0')}` }
}

export function shiftMonth(month: string, delta: number): string {
  return monthOf(addMonths(fromKey(`${month}-01`), delta))
}

/** "December 2026" */
export function monthLabel(month: string): string {
  return formatDateFns(fromKey(`${month}-01`), 'MMMM yyyy')
}

/** "December" */
export function monthName(month: string): string {
  return formatDateFns(fromKey(`${month}-01`), 'MMMM')
}

/* ---------- Spending ---------- */

export interface CategoryTotal {
  category: string
  amount: number
  count: number
}

export interface OtherCurrency {
  currency: string
  spent: number
  income: number
  count: number
}

export interface MonthSummary {
  /** Spending (amount > 0) in the main currency */
  spent: number
  /** Money in (amount < 0) in the main currency, as a positive number */
  income: number
  /** Spending per category in the main currency, biggest first */
  byCategory: CategoryTotal[]
  /** Everything not in the main currency, kept in its own currency (never converted) */
  others: OtherCurrency[]
  /** How many expenses are in other currencies */
  otherCount: number
  /** How many are marked "don't count" (left out of everything above) */
  excludedCount: number
}

/** Totals for a set of expenses (usually one month's). */
export function summarize(expenses: Expense[], currency: string): MonthSummary {
  let spent = 0
  let income = 0
  const cats = new Map<string, CategoryTotal>()
  const others = new Map<string, OtherCurrency>()
  let otherCount = 0
  let excludedCount = 0
  for (const e of expenses) {
    if (e.excluded) {
      excludedCount++
      continue
    }
    if (e.currency !== currency) {
      otherCount++
      const o = others.get(e.currency) ?? { currency: e.currency, spent: 0, income: 0, count: 0 }
      if (e.amount > 0) o.spent += e.amount
      else o.income -= e.amount
      o.count++
      others.set(e.currency, o)
      continue
    }
    if (e.amount > 0) {
      spent += e.amount
      const c = cats.get(e.category) ?? { category: e.category, amount: 0, count: 0 }
      c.amount += e.amount
      c.count++
      cats.set(e.category, c)
    } else {
      income -= e.amount
    }
  }
  return {
    spent: round(spent),
    income: round(income),
    byCategory: [...cats.values()]
      .map((c) => ({ ...c, amount: round(c.amount) }))
      .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category)),
    others: [...others.values()]
      .map((o) => ({ ...o, spent: round(o.spent), income: round(o.income) }))
      .sort((a, b) => b.count - a.count || a.currency.localeCompare(b.currency)),
    otherCount,
    excludedCount,
  }
}

export interface DayGroup {
  date: string
  items: Expense[]
  /** Spent that day in the main currency */
  spent: number
}

/** Expenses grouped by day, newest day first; newest entry first within a day. */
export function groupByDay(expenses: Expense[], currency: string): DayGroup[] {
  const days = new Map<string, Expense[]>()
  for (const e of expenses) days.set(e.date, [...(days.get(e.date) ?? []), e])
  return [...days.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, items]) => ({
      date,
      items: items.sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id)),
      spent: round(items.reduce((n, e) => (!e.excluded && e.currency === currency && e.amount > 0 ? n + e.amount : n), 0)),
    }))
}

/* ---------- Budgets ---------- */

export type BudgetTone = 'good' | 'warn' | 'over'

/** Green under 80%, amber from 80% up to 100%, red over 100%. */
export function budgetTone(spent: number, budget: number): BudgetTone {
  if (budget <= 0) return spent > 0 ? 'over' : 'good'
  const r = spent / budget
  if (r > 1) return 'over'
  if (r >= 0.8) return 'warn'
  return 'good'
}

export interface BudgetStatus {
  budget: number
  spent: number
  /** Budget minus spent; negative when over */
  left: number
  /** spent / budget (can pass 1) */
  ratio: number
  tone: BudgetTone
  /** Days left in the month counting today; 0 for past months */
  daysLeft: number
  /** What can still be spent per day to stay on budget */
  perDay: number
}

export function budgetStatus(spent: number, budget: number, month: string, now: Date): BudgetStatus {
  const current = monthOf(now)
  const days = getDaysInMonth(fromKey(`${month}-01`))
  const daysLeft = month < current ? 0 : month > current ? days : days - now.getDate() + 1
  const left = round(budget - spent)
  return {
    budget,
    spent,
    left,
    ratio: budget > 0 ? spent / budget : 0,
    tone: budgetTone(spent, budget),
    daysLeft,
    perDay: daysLeft > 0 && left > 0 ? round(left / daysLeft) : 0,
  }
}

/* ---------- Subscriptions ---------- */

/** Shown with t(). */
export const CYCLE_LABELS: Record<Cycle, string> = { weekly: msg('Weekly'), monthly: msg('Monthly'), yearly: msg('Yearly') }
/** "£4.99 / month": shown with t(…, { amount }). */
export const CYCLE_PRICE: Record<Cycle, string> = { weekly: msg('{amount} / week'), monthly: msg('{amount} / month'), yearly: msg('{amount} / year') }

/** What a subscription costs per month (weekly × 52 / 12, yearly / 12). */
export function monthlyCost(s: Pick<Subscription, 'amount' | 'cycle'>): number {
  switch (s.cycle) {
    case 'weekly':
      return (s.amount * 52) / 12
    case 'monthly':
      return s.amount
    case 'yearly':
      return s.amount / 12
  }
}

/** What a subscription costs per year. */
export function yearlyCost(s: Pick<Subscription, 'amount' | 'cycle'>): number {
  switch (s.cycle) {
    case 'weekly':
      return s.amount * 52
    case 'monthly':
      return s.amount * 12
    case 'yearly':
      return s.amount
  }
}

export interface SubscriptionTotals {
  monthly: number
  yearly: number
  /** Active subscriptions counted (main currency) */
  count: number
  /** Active subscriptions in other currencies, not converted */
  otherCount: number
}

export function subscriptionTotals(subs: Subscription[], currency: string): SubscriptionTotals {
  let monthly = 0
  let yearly = 0
  let count = 0
  let otherCount = 0
  for (const s of subs) {
    if (!s.active) continue
    if (s.currency !== currency) {
      otherCount++
      continue
    }
    monthly += monthlyCost(s)
    yearly += yearlyCost(s)
    count++
  }
  return { monthly: round(monthly), yearly: round(yearly), count, otherCount }
}

function addCycle(d: Date, cycle: Cycle, n: number): Date {
  switch (cycle) {
    case 'weekly':
      return addDays(d, 7 * n)
    case 'monthly':
      return addMonths(d, n)
    case 'yearly':
      return addYears(d, n)
  }
}

/**
 * A subscription as stored. `renewDay` is the day of the month it renews on (1-31),
 * saved when the date is picked: once a 31st renewal has been moved to 28 Feb, `next`
 * alone can't tell it from one that renews on the 28th.
 */
export type SubscriptionRow = Subscription & { renewDay?: number }

/** The day of the month a subscription renews on (from the date picked, else from `next`). */
export function renewDayOf(s: Pick<SubscriptionRow, 'next' | 'renewDay'>): number | undefined {
  const d = s.renewDay ?? Number(s.next.slice(8, 10))
  return Number.isInteger(d) && d >= 1 && d <= 31 ? d : undefined
}

/**
 * The renewal day after editing: from a newly picked date, else as saved (a 31st stays
 * the 31st after February). Weekly ones move on without it, so theirs is out of date.
 */
export function editedRenewDay(was: Pick<SubscriptionRow, 'next' | 'renewDay' | 'cycle'>, edited: Pick<SubscriptionRow, 'next' | 'cycle'>, isNew: boolean): number | undefined {
  const fromDate = isNew || edited.next !== was.next || (was.cycle === 'weekly' && edited.cycle !== 'weekly')
  return renewDayOf(fromDate ? { next: edited.next } : was)
}

/**
 * When a renewal date has passed, move it forward by whole cycles until it's
 * today or later. Counts from the original date so the 31st stays the 31st
 * (or the month's last day) instead of drifting to the 28th; `day` (the day of
 * the month it renews on) puts it back on the 31st after a short month.
 */
export function advanceRenewal(next: string, cycle: Cycle, today: string, day?: number): string {
  if (next >= today) return next
  const start = fromKey(next)
  if (Number.isNaN(start.getTime())) return next
  const at = (n: number): string => {
    const d = addCycle(start, cycle, n)
    if (cycle !== 'weekly' && day && day > d.getDate()) d.setDate(Math.min(day, getDaysInMonth(d)))
    return toKey(d)
  }
  // Jump close first so a very old date doesn't loop for long.
  const gapDays = differenceInCalendarDays(fromKey(today), start)
  let n = Math.max(1, Math.floor(gapDays / (cycle === 'weekly' ? 7 : cycle === 'monthly' ? 31 : 366)))
  let key = at(n)
  while (key < today) key = at(++n)
  return key
}

/** Renewal dates that need moving forward: [{ id, next }]. */
export function overdueRenewals(subs: SubscriptionRow[], today: string): { id: string; next: string }[] {
  return subs
    .map((s) => ({ id: s.id, next: advanceRenewal(s.next, s.cycle, today, s.renewDay), was: s.next }))
    .filter((x) => x.next !== x.was)
    .map(({ id, next }) => ({ id, next }))
}

/** Active ones by next renewal, then paused ones by name. */
export function sortSubscriptions(subs: Subscription[]): Subscription[] {
  return [...subs].sort((a, b) => {
    if (a.active !== b.active) return b.active - a.active
    if (a.active) return a.next.localeCompare(b.next) || a.name.localeCompare(b.name)
    return a.name.localeCompare(b.name)
  })
}

/** The next active renewal today or later. */
export function nextRenewal(subs: Subscription[], today: string): Subscription | undefined {
  return sortSubscriptions(subs).find((s) => s.active && s.next >= today)
}

export function daysUntil(date: string, today: string): number {
  return differenceInCalendarDays(fromKey(date), fromKey(today))
}

/** "today", "tomorrow", "in 3 days", "yesterday", "3 days ago" */
export function inDays(n: number): string {
  if (n === 0) return t('today')
  if (n === 1) return t('tomorrow')
  if (n === -1) return t('yesterday')
  return n > 0 ? tn(n, 'in {n} day', 'in {n} days') : tn(-n, '{n} day ago', '{n} days ago')
}
