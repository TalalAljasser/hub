import { addDays, getDaysInMonth, lastDayOfMonth } from 'date-fns'
import { formatDateFns, t } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { Expense, Subscription } from '../../types'
import { advanceRenewal, budgetTone, monthBounds, monthOf, renewDayOf, type BudgetTone } from './calc'
import { formatMoney, round } from './format'
import { convert, type FxRates } from './fx'

/**
 * "Safe to spend": what can go today without breaking the month's budget, after the
 * bills still to come, plus where the month is heading at the current pace.
 */

export interface Renewal {
  id: string
  name: string
  /** yyyy-MM-dd */
  date: string
  /** In the main currency */
  amount: number
}

export interface SafeToSpend {
  /** Overall monthly budget (0 = none set) */
  budget: number
  /** Spent this month so far, today included */
  spent: number
  spentToday: number
  /** Subscriptions still to renew this month (today onwards) */
  upcoming: Renewal[]
  upcomingTotal: number
  /** Days left in the month, today included */
  daysLeft: number
  /** Budget share per remaining day, worked out from the start of today */
  perDay: number
  /** What's still safe to spend today (negative: over today's share) */
  today: number
  /** Budget left for the rest of the month after the bills to come (negative: over) */
  left: number
  /** Everyday spending per day so far (bills left out) */
  pace: number
  /** Where the month ends at this pace, bills included */
  forecast: number
  /** Expenses or bills in other currencies that couldn't be converted (left out) */
  leftOut: number
}

const norm = (s: string) => s.trim().toLowerCase()

/** An expense that is (probably) a subscription being paid: its note has the subscription's name as a word. */
export function matchesSubscription(e: Pick<Expense, 'note'>, subs: Pick<Subscription, 'name' | 'active'>[]): boolean {
  const note = norm(e.note ?? '')
  if (!note) return false
  return subs.some((s) => {
    const name = norm(s.name)
    if (!s.active || name.length < 3) return false
    // Whole words only ("Max" isn't "TJ Maxx"), allowing the Arabic article.
    return new RegExp(`(^|[^\\p{L}\\p{N}])(?:ال)?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(note)
  })
}

const isBills = (e: Pick<Expense, 'category'>) => norm(e.category) === 'bills'

/** Each renewal of active subscriptions from `today` to `end` (inclusive), weekly ones more than once. */
export function renewalsBetween(subs: Subscription[], today: string, end: string): { sub: Subscription; date: string }[] {
  const out: { sub: Subscription; date: string }[] = []
  for (const s of subs) {
    if (!s.active || !/^\d{4}-\d{2}-\d{2}$/.test(s.next)) continue
    const day = renewDayOf(s)
    let date = advanceRenewal(s.next, s.cycle, today, day)
    for (let i = 0; i < 10 && date <= end; i++) {
      out.push({ sub: s, date })
      date = advanceRenewal(s.next, s.cycle, toKey(addDays(fromKey(date), 1)), day)
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name))
}

export function safeToSpend(opts: {
  expenses: Expense[]
  subscriptions: Subscription[]
  budget: number
  currency: string
  now: Date
  rates?: FxRates | null
}): SafeToSpend {
  const { currency, now, rates } = opts
  const today = toKey(now)
  const month = monthOf(now)
  const { start, end } = monthBounds(month)
  const daysLeft = getDaysInMonth(now) - now.getDate() + 1
  const elapsed = now.getDate()
  let leftOut = 0
  const inMain = (amount: number, from: string): number | null => {
    const v = from === currency ? amount : convert(amount, from, currency, rates)
    if (v === null) leftOut++
    return v
  }

  let spentBefore = 0
  let spentToday = 0
  /** Subscriptions paid today: a bill, so not out of today's share. */
  let billsToday = 0
  let everyday = 0
  const todays: Expense[] = []
  for (const e of opts.expenses) {
    if (e.excluded || e.amount <= 0 || e.date < start || e.date > today) continue
    const v = inMain(e.amount, e.currency)
    if (v === null) continue
    if (e.date === today) {
      spentToday += v
      if (matchesSubscription(e, opts.subscriptions)) billsToday += v
      todays.push(e)
    } else spentBefore += v
    if (!isBills(e) && !matchesSubscription(e, opts.subscriptions)) everyday += v
  }

  const upcoming: Renewal[] = []
  for (const { sub, date } of renewalsBetween(opts.subscriptions, today, end)) {
    // Already paid today (an expense today names it): don't count it twice.
    if (date === today && todays.some((e) => matchesSubscription(e, [sub]))) continue
    const v = inMain(sub.amount, sub.currency)
    if (v === null) continue
    upcoming.push({ id: sub.id, name: sub.name, date, amount: round(v) })
  }
  const upcomingTotal = round(upcoming.reduce((n, r) => n + r.amount, 0))
  const budget = Math.max(0, opts.budget || 0)
  const perDay = budget > 0 ? round((budget - spentBefore - billsToday - upcomingTotal) / daysLeft) : 0
  const spent = round(spentBefore + spentToday)
  const pace = round(everyday / elapsed)
  return {
    budget,
    spent,
    spentToday: round(spentToday),
    upcoming,
    upcomingTotal,
    daysLeft,
    perDay,
    today: budget > 0 ? round(perDay - (spentToday - billsToday)) : 0,
    left: budget > 0 ? round(budget - spent - upcomingTotal) : 0,
    pace,
    forecast: round(spent + pace * (daysLeft - 1) + upcomingTotal),
    leftOut,
  }
}

/**
 * "At this pace: about £1,320 by 31 Dec, £320 over budget" (no full stop). `short` (for
 * the hub): "heading for £1,320 by 31 Dec".
 */
export function forecastLine(
  s: Pick<SafeToSpend, 'forecast' | 'budget'>,
  cur: string,
  now: Date,
  short = false,
): { text: string; tone: BudgetTone | 'plain' } {
  const vars = { amount: formatMoney(s.forecast, cur, { whole: true }), date: formatDateFns(lastDayOfMonth(now), 'd MMM') }
  if (s.budget <= 0) return { text: short ? t('heading for {amount} by {date}', vars) : t('At this pace: about {amount} by {date}', vars), tone: 'plain' }
  const diff = s.forecast - s.budget
  const over = { ...vars, over: formatMoney(diff, cur, { whole: true }) }
  const text =
    diff > 0
      ? short
        ? t('heading for {amount} by {date}, {over} over budget', over)
        : t('At this pace: about {amount} by {date}, {over} over budget', over)
      : short
        ? t('heading for {amount} by {date}, within budget', vars)
        : t('At this pace: about {amount} by {date}, within budget', vars)
  return { text, tone: budgetTone(s.forecast, s.budget) }
}
