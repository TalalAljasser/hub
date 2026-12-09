import { describe, expect, it } from 'vitest'
import type { Expense, Subscription } from '../../types'
import { monthReport, renewalsIn } from './report'

let n = 0
function exp(date: string, amount: number, extra: Partial<Expense> = {}): Expense {
  n++
  return { id: `e${n}`, amount, currency: 'GBP', category: 'Food', date, source: 'manual', createdAt: n, updatedAt: n, ...extra }
}

function sub(extra: Partial<Subscription & { renewDay: number }> = {}): Subscription {
  return { id: 's', name: 'Netflix', amount: 10, currency: 'GBP', cycle: 'monthly', next: '2026-12-05', remindDays: 1, active: 1, createdAt: new Date(2026, 0, 1).getTime(), updatedAt: 1, ...extra }
}

describe('renewalsIn', () => {
  it('counts back from the next renewal for past months', () => {
    expect(renewalsIn(sub(), '2026-11-01', '2026-11-30')).toEqual(['2026-11-05'])
    expect(renewalsIn(sub({ cycle: 'weekly', next: '2026-12-03' }), '2026-11-01', '2026-11-30')).toEqual(['2026-11-05', '2026-11-12', '2026-11-19', '2026-11-26'])
    expect(renewalsIn(sub({ cycle: 'yearly', next: '2027-03-01' }), '2026-11-01', '2026-11-30')).toEqual([])
  })

  it('keeps a 31st renewal on the month’s last day, and skips months before it was added', () => {
    expect(renewalsIn(sub({ next: '2026-12-31', renewDay: 31 }), '2026-11-01', '2026-11-30')).toEqual(['2026-11-30'])
    expect(renewalsIn(sub({ createdAt: new Date(2026, 11, 1).getTime() }), '2026-11-01', '2026-11-30')).toEqual([])
  })
})

describe('monthReport', () => {
  const expenses = [
    exp('2026-11-02', 40),
    exp('2026-11-10', 300, { category: 'Shopping', note: 'Headphones' }),
    exp('2026-11-12', 60, { category: 'Shopping' }),
    exp('2026-11-15', -1000, { category: 'Income' }),
    exp('2026-11-20', 25, { excluded: 1 }),
    exp('2026-11-21', 50, { currency: 'SAR' }),
    exp('2026-10-05', 200),
    exp('2026-09-05', 600),
    exp('2026-08-05', 100),
    exp('2026-12-01', 999),
  ]

  it('sums the month, by category, against budgets and earlier months', () => {
    const r = monthReport({ month: '2026-11', expenses, subscriptions: [sub()], budgets: { '': 500, Shopping: 300 }, currency: 'GBP' })
    expect(r.spent).toBe(400)
    expect(r.income).toBe(1000)
    expect(r.count).toBe(3)
    expect(r.otherCount).toBe(1)
    expect(r.byCategory[0]).toMatchObject({ category: 'Shopping', amount: 360, budget: 300, tone: 'over' })
    expect(r.budget).toEqual({ amount: 500, left: 100, tone: 'warn' })
    expect(r.biggest.map((e) => e.amount)).toEqual([300, 60, 40])
    expect(r.trend.map((t) => t.spent)).toEqual([100, 600, 200, 400])
    expect(r.vsLast).toBe(1)
    expect(r.vsAverage).toBe(0.333)
    expect(r.subscriptions).toMatchObject({ monthly: 10, active: 1, renewed: [{ name: 'Netflix', date: '2026-11-05', amount: 10, currency: 'GBP' }] })
  })

  it('has nothing to compare against for a first month', () => {
    const r = monthReport({ month: '2026-08', expenses, subscriptions: [], budgets: {}, currency: 'GBP' })
    expect(r.vsLast).toBeNull()
    expect(r.vsAverage).toBeNull()
    expect(r.budget).toBeNull()
  })
})
