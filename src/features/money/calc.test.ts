import { describe, expect, it } from 'vitest'
import type { Expense, Subscription } from '../../types'
import {
  advanceRenewal,
  budgetStatus,
  budgetTone,
  groupByDay,
  inDays,
  monthBounds,
  monthlyCost,
  nextRenewal,
  overdueRenewals,
  shiftMonth,
  sortSubscriptions,
  subscriptionTotals,
  summarize,
  yearlyCost,
} from './calc'

let seq = 0
function exp(p: Partial<Expense>): Expense {
  seq++
  return { id: `e${seq}`, amount: 10, currency: 'SAR', category: 'Other', date: '2026-12-01', source: 'manual', createdAt: seq, updatedAt: seq, ...p }
}

function sub(p: Partial<Subscription>): Subscription {
  seq++
  return { id: `s${seq}`, name: 'Sub', amount: 10, currency: 'SAR', cycle: 'monthly', next: '2026-12-10', remindDays: 1, active: 1, createdAt: 0, updatedAt: 0, ...p }
}

describe('months', () => {
  it('gives month bounds and shifts months', () => {
    expect(monthBounds('2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28' })
    expect(monthBounds('2028-02').end).toBe('2028-02-29')
    expect(monthBounds('2026-12').end).toBe('2026-12-31')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })
})

describe('summarize', () => {
  it('leaves out expenses marked "don\'t count"', () => {
    const s = summarize([exp({ amount: 18, category: 'Coffee' }), exp({ amount: 500, category: 'Other', excluded: 1 }), exp({ amount: -300, category: 'Income', excluded: 1 })], 'SAR')
    expect(s.spent).toBe(18)
    expect(s.income).toBe(0)
    expect(s.excludedCount).toBe(2)
    expect(s.byCategory.map((c) => c.category)).toEqual(['Coffee'])
    expect(groupByDay([exp({ amount: 18 }), exp({ amount: 500, excluded: 1 })], 'SAR')[0].spent).toBe(18)
  })

  it('totals spending and income in the main currency, by category, and counts other currencies', () => {
    const s = summarize(
      [
        exp({ amount: 18, category: 'Coffee' }),
        exp({ amount: 0.1, category: 'Coffee' }),
        exp({ amount: 0.2, category: 'Food' }),
        exp({ amount: 120, category: 'Groceries' }),
        exp({ amount: -5000, category: 'Income' }),
        exp({ amount: 12, currency: 'USD', category: 'Food' }),
        exp({ amount: 3, currency: 'USD', category: 'Coffee' }),
        exp({ amount: -20, currency: 'GBP', category: 'Income' }),
      ],
      'SAR',
    )
    expect(s.spent).toBe(138.3)
    expect(s.income).toBe(5000)
    expect(s.byCategory.map((c) => [c.category, c.amount])).toEqual([
      ['Groceries', 120],
      ['Coffee', 18.1],
      ['Food', 0.2],
    ])
    expect(s.otherCount).toBe(3)
    expect(s.others).toEqual([
      { currency: 'USD', spent: 15, income: 0, count: 2 },
      { currency: 'GBP', spent: 0, income: 20, count: 1 },
    ])
  })

  it('groups by day, newest first', () => {
    const a = exp({ date: '2026-12-05', amount: 10 })
    const b = exp({ date: '2026-12-07', amount: 5 })
    const c = exp({ date: '2026-12-07', amount: 7, currency: 'USD' })
    const g = groupByDay([a, b, c], 'SAR')
    expect(g.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-05'])
    expect(g[0].items.map((e) => e.id)).toEqual([c.id, b.id])
    expect(g[0].spent).toBe(5)
  })
})

describe('budgets', () => {
  it('colours by how much is used', () => {
    expect(budgetTone(79, 100)).toBe('good')
    expect(budgetTone(80, 100)).toBe('warn')
    expect(budgetTone(100, 100)).toBe('warn')
    expect(budgetTone(101, 100)).toBe('over')
  })

  it('works out what is left per day in the current month', () => {
    // Dec 7: 25 days to go including today
    const s = budgetStatus(1000, 3500, '2026-12', new Date(2026, 11, 7, 12))
    expect(s.left).toBe(2500)
    expect(s.daysLeft).toBe(25)
    expect(s.perDay).toBe(100)
    expect(s.tone).toBe('good')
  })

  it('has no days left in past months and the whole month in future ones', () => {
    expect(budgetStatus(10, 100, '2026-11', new Date(2026, 11, 7)).daysLeft).toBe(0)
    expect(budgetStatus(0, 100, '2027-01', new Date(2026, 11, 7)).daysLeft).toBe(31)
    const over = budgetStatus(120, 100, '2026-12', new Date(2026, 11, 7))
    expect(over.left).toBe(-20)
    expect(over.perDay).toBe(0)
    expect(over.tone).toBe('over')
  })
})

describe('subscriptions', () => {
  it('works out monthly and yearly cost', () => {
    expect(monthlyCost({ amount: 12, cycle: 'weekly' })).toBe(52)
    expect(monthlyCost({ amount: 45, cycle: 'monthly' })).toBe(45)
    expect(monthlyCost({ amount: 120, cycle: 'yearly' })).toBe(10)
    expect(yearlyCost({ amount: 10, cycle: 'weekly' })).toBe(520)
    expect(yearlyCost({ amount: 45, cycle: 'monthly' })).toBe(540)
  })

  it('totals active ones in the main currency', () => {
    const t = subscriptionTotals(
      [
        sub({ amount: 45 }),
        sub({ amount: 120, cycle: 'yearly' }),
        sub({ amount: 30, active: 0 }),
        sub({ amount: 9.99, currency: 'USD' }),
      ],
      'SAR',
    )
    expect(t).toEqual({ monthly: 55, yearly: 660, count: 2, otherCount: 1 })
  })

  it('moves passed renewals forward by whole cycles', () => {
    expect(advanceRenewal('2026-12-10', 'monthly', '2026-12-07')).toBe('2026-12-10')
    expect(advanceRenewal('2026-12-07', 'monthly', '2026-12-07')).toBe('2026-12-07')
    expect(advanceRenewal('2026-12-01', 'monthly', '2026-12-07')).toBe('2027-01-01')
    expect(advanceRenewal('2026-11-30', 'weekly', '2026-12-07')).toBe('2026-12-07')
    expect(advanceRenewal('2026-11-29', 'weekly', '2026-12-07')).toBe('2026-12-13')
    expect(advanceRenewal('2025-03-15', 'yearly', '2026-12-07')).toBe('2027-03-15')
    // Long gaps
    expect(advanceRenewal('2020-01-10', 'monthly', '2026-12-07')).toBe('2026-12-10')
    // 2020-01-01 was a Wednesday; the first Wednesday on or after Mon 2026-12-07 is the 9th.
    expect(advanceRenewal('2020-01-01', 'weekly', '2026-12-07')).toBe('2026-12-09')
  })

  it('keeps the 31st instead of drifting', () => {
    expect(advanceRenewal('2026-01-31', 'monthly', '2026-03-01')).toBe('2026-03-31')
    expect(advanceRenewal('2026-01-31', 'monthly', '2026-02-10')).toBe('2026-02-28')
  })

  it('goes back to the 31st after a short month when the renewal day is known', () => {
    // Moved to 28 Feb in February; in March it renews on the 31st again, not the 28th.
    expect(advanceRenewal('2026-02-28', 'monthly', '2026-03-01', 31)).toBe('2026-03-31')
    expect(advanceRenewal('2026-02-28', 'monthly', '2026-04-01', 31)).toBe('2026-04-30')
    expect(advanceRenewal('2026-04-30', 'monthly', '2026-05-01', 31)).toBe('2026-05-31')
    // Without it (older rows) it stays on the date it has.
    expect(advanceRenewal('2026-02-28', 'monthly', '2026-03-01')).toBe('2026-03-28')
    // A renewal on the 28th stays on the 28th.
    expect(advanceRenewal('2026-02-28', 'monthly', '2026-03-01', 28)).toBe('2026-03-28')
    // 29 Feb yearly: 28 Feb in other years, back to the 29th in a leap year.
    expect(advanceRenewal('2027-02-28', 'yearly', '2027-03-01', 29)).toBe('2028-02-29')
    // Long gaps still land on the first renewal from today.
    expect(advanceRenewal('2024-02-29', 'monthly', '2026-12-07', 31)).toBe('2026-12-31')
    expect(advanceRenewal('2024-02-29', 'monthly', '2026-12-01', 30)).toBe('2026-12-30')
    expect(overdueRenewals([sub({ next: '2026-02-28', renewDay: 31 } as Partial<Subscription>)], '2026-03-02')[0].next).toBe('2026-03-31')
  })

  it('lists only the renewals that need moving', () => {
    const a = sub({ next: '2026-12-01' })
    const b = sub({ next: '2026-12-20' })
    expect(overdueRenewals([a, b], '2026-12-07')).toEqual([{ id: a.id, next: '2027-01-01' }])
  })

  it('sorts by next renewal with paused ones last', () => {
    const a = sub({ name: 'B', next: '2026-12-20' })
    const b = sub({ name: 'A', next: '2026-12-09' })
    const c = sub({ name: 'C', next: '2026-12-08', active: 0 })
    expect(sortSubscriptions([a, b, c]).map((s) => s.name)).toEqual(['A', 'B', 'C'])
    expect(nextRenewal([a, b, c], '2026-12-07')?.name).toBe('A')
  })

  it('says when', () => {
    expect(inDays(0)).toBe('today')
    expect(inDays(1)).toBe('tomorrow')
    expect(inDays(3)).toBe('in 3 days')
    expect(inDays(-2)).toBe('2 days ago')
  })
})
