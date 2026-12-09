import { describe, expect, it } from 'vitest'
import type { SavingsGoal } from '../../types'
import { planGoal, progress, sortGoals, totalSaved, withDeposit } from './savings'

function goal(extra: Partial<SavingsGoal> = {}): SavingsGoal {
  return { id: 'g', name: 'Laptop', target: 1000, saved: 0, currency: 'GBP', color: 'teal', archived: 0, createdAt: 1, updatedAt: 1, ...extra }
}

describe('planGoal', () => {
  it('spreads what’s left over the weeks to the deadline, rounded up to the penny', () => {
    // 50 days → 8 weeks; 700 / 8 = 87.5; 2 months → 350
    const p = planGoal(goal({ saved: 300, deadline: '2027-01-29' }), '2026-12-10')
    expect(p).toMatchObject({ left: 700, weeks: 8, perWeek: 87.5, perMonth: 350, status: 'on-track' })
    // 1000 / 3 weeks = 333.333… → 333.34, never short
    expect(planGoal(goal({ deadline: '2026-12-31' }), '2026-12-10').perWeek).toBe(333.34)
  })

  it('uses the currency’s own smallest unit', () => {
    expect(planGoal(goal({ currency: 'KWD', target: 100, deadline: '2026-12-31' }), '2026-12-10').perWeek).toBe(33.334)
    expect(planGoal(goal({ currency: 'JPY', target: 1000, deadline: '2026-12-31' }), '2026-12-10').perWeek).toBe(334)
  })

  it('knows when it’s done, has no deadline, or the deadline passed', () => {
    expect(planGoal(goal({ saved: 1000 }), '2026-12-10').status).toBe('done')
    expect(planGoal(goal(), '2026-12-10').status).toBe('no-deadline')
    expect(planGoal(goal({ deadline: '2026-12-01' }), '2026-12-10').status).toBe('passed')
    // Due today: all of it this week.
    expect(planGoal(goal({ deadline: '2026-12-10', saved: 990 }), '2026-12-10')).toMatchObject({ weeks: 1, perWeek: 10 })
  })
})

describe('withDeposit', () => {
  it('adds and takes out money, keeping a history and never going below zero', () => {
    let g = withDeposit(goal(), 50.1, '2026-12-01')
    g = withDeposit(g, 0.2, '2026-12-02')
    expect(g.saved).toBe(50.3)
    g = withDeposit(g, -80, '2026-12-03')
    expect(g.saved).toBe(0)
    expect(g.deposits).toEqual([
      { date: '2026-12-01', amount: 50.1 },
      { date: '2026-12-02', amount: 0.2 },
      { date: '2026-12-03', amount: -50.3 },
    ])
    expect(progress(withDeposit(goal(), 250, '2026-12-01'))).toBe(0.25)
  })
})

describe('sortGoals and totalSaved', () => {
  it('puts open goals first by deadline and leaves archived ones out', () => {
    const list = sortGoals([
      goal({ id: 'a', name: 'Car', deadline: '2027-06-01' }),
      goal({ id: 'b', name: 'Done', saved: 1000 }),
      goal({ id: 'c', name: 'Trip', deadline: '2027-01-01' }),
      goal({ id: 'd', name: 'Old', archived: 1 }),
    ])
    expect(list.map((g) => g.id)).toEqual(['c', 'a', 'b'])
  })

  it('adds up savings, converting other currencies when it can', () => {
    const rates = { base: 'GBP', rates: { GBP: 1, SAR: 5 }, date: '2026-12-10', fetchedAt: 0 }
    const r = totalSaved([goal({ saved: 100 }), goal({ saved: 50, currency: 'SAR' }), goal({ saved: 5, currency: 'JPY' }), goal({ saved: 9, archived: 1 })], 'GBP', rates)
    expect(r).toEqual({ total: 110, leftOut: 1 })
  })
})
