import { describe, expect, it } from 'vitest'
import type { Expense, Subscription } from '../../types'
import { matchesSubscription, renewalsBetween, safeToSpend } from './safe'

let n = 0
function exp(date: string, amount: number, extra: Partial<Expense> = {}): Expense {
  n++
  return { id: `e${n}`, amount, currency: 'GBP', category: 'Food', date, source: 'manual', createdAt: n, updatedAt: n, ...extra }
}

function sub(name: string, amount: number, next: string, extra: Partial<Subscription> = {}): Subscription {
  return { id: name, name, amount, currency: 'GBP', cycle: 'monthly', next, remindDays: 1, active: 1, createdAt: 1, updatedAt: 1, ...extra }
}

// 10 December 2026: 22 days left, today included.
const now = new Date(2026, 11, 10, 12)

describe('renewalsBetween', () => {
  it('counts weekly renewals each time and skips paused ones', () => {
    const subs = [sub('Gym', 10, '2026-12-11', { cycle: 'weekly' }), sub('Netflix', 11, '2026-12-20'), sub('Old', 5, '2026-12-15', { active: 0 })]
    const list = renewalsBetween(subs, '2026-12-10', '2026-12-31')
    expect(list.map((r) => `${r.sub.name} ${r.date}`)).toEqual(['Gym 2026-12-11', 'Gym 2026-12-18', 'Netflix 2026-12-20', 'Gym 2026-12-25'])
  })

  it('moves a renewal date that has passed on to its next one', () => {
    const list = renewalsBetween([sub('Phone', 20, '2026-11-28')], '2026-12-10', '2026-12-31')
    expect(list.map((r) => r.date)).toEqual(['2026-12-28'])
  })
})

describe('safeToSpend', () => {
  it('splits what’s left after bills over the days left, minus today’s spending', () => {
    const s = safeToSpend({
      expenses: [exp('2026-12-02', 100), exp('2026-12-09', 50), exp('2026-12-10', 12), exp('2026-11-30', 500)],
      subscriptions: [sub('Netflix', 11, '2026-12-20'), sub('Spotify', 11, '2027-01-05')],
      budget: 1000,
      currency: 'GBP',
      now,
    })
    expect(s.daysLeft).toBe(22)
    expect(s.upcomingTotal).toBe(11)
    // (1000 - 150 - 11) / 22 = 38.136…
    expect(s.perDay).toBeCloseTo(38.136, 3)
    expect(s.today).toBeCloseTo(26.136, 3)
    expect(s.spent).toBe(162)
    expect(s.left).toBe(827)
  })

  it('leaves out money in, things not counted, and a bill already paid today', () => {
    const s = safeToSpend({
      expenses: [exp('2026-12-10', -200), exp('2026-12-10', 40, { excluded: 1 }), exp('2026-12-10', 9.99, { note: 'NETFLIX.COM', category: 'Bills' })],
      subscriptions: [sub('Netflix', 9.99, '2026-12-10')],
      budget: 500,
      currency: 'GBP',
      now,
    })
    expect(s.upcoming).toEqual([])
    expect(s.spentToday).toBe(9.99)
  })

  it('forecasts the month from everyday spending, not bills', () => {
    const s = safeToSpend({
      expenses: [exp('2026-12-01', 1200, { category: 'Bills', note: 'Rent' }), exp('2026-12-05', 100), exp('2026-12-08', 100)],
      subscriptions: [sub('Gym', 30, '2026-12-28')],
      budget: 0,
      currency: 'GBP',
      now,
    })
    // pace 200 / 10 days = 20 a day; 21 days after today; plus the gym.
    expect(s.pace).toBe(20)
    expect(s.forecast).toBe(1400 + 20 * 21 + 30)
    expect(s.perDay).toBe(0)
    expect(s.today).toBe(0)
  })

  it('converts other currencies when it can, and says how many it couldn’t', () => {
    const rates = { base: 'GBP', rates: { GBP: 1, SAR: 5 }, date: '2026-12-10', fetchedAt: 0 }
    const s = safeToSpend({
      expenses: [exp('2026-12-03', 50, { currency: 'SAR' }), exp('2026-12-03', 10, { currency: 'JPY' })],
      subscriptions: [],
      budget: 100,
      currency: 'GBP',
      now,
      rates,
    })
    expect(s.spent).toBe(10)
    expect(s.leftOut).toBe(1)
  })
})

describe('matchesSubscription', () => {
  it('matches by name in the note, ignoring case', () => {
    expect(matchesSubscription({ note: 'Spotify P0A1B2' }, [sub('spotify', 1, '2026-12-01')])).toBe(true)
    expect(matchesSubscription({ note: 'Tesco' }, [sub('Spotify', 1, '2026-12-01')])).toBe(false)
    expect(matchesSubscription({ note: 'TV licence' }, [sub('TV', 1, '2026-12-01')])).toBe(false)
  })
})

describe('a subscription paid today', () => {
  it('comes out of the month, not out of today', () => {
    const opts = { subscriptions: [sub('Netflix', 11, '2026-12-10')], budget: 1000, currency: 'GBP', now }
    const s = safeToSpend({ ...opts, expenses: [exp('2026-12-10', 11, { note: 'NETFLIX.COM' }), exp('2026-12-10', 5)] })
    expect(s.perDay).toBeCloseTo((1000 - 11) / 22, 2)
    expect(s.today).toBeCloseTo(s.perDay - 5, 2)
  })
})
