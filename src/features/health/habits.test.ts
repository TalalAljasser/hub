import { describe, expect, it } from 'vitest'
import type { Habit, HabitLog } from '../../types'
import { countMap, countsFor, isMet, lastDays, logId, moveInOrder, presetLabel, progress, shiftDay, sortHabits, streak } from './habits'

const today = '2026-12-07'

/** Counts from a plain object of date -> count. */
const counts = (m: Record<string, number>) => (d: string) => m[d] ?? 0

describe('basics', () => {
  it('builds log ids from habit and date', () => {
    expect(logId('h1', today)).toBe('h1:2026-12-07')
  })

  it('is met once the count reaches the target', () => {
    expect(isMet(7, 8)).toBe(false)
    expect(isMet(8, 8)).toBe(true)
    expect(isMet(9, 8)).toBe(true)
    expect(isMet(1, 1)).toBe(true)
    expect(isMet(0, 1)).toBe(false)
    // A target of 0 still needs one tap.
    expect(isMet(0, 0)).toBe(false)
  })

  it('caps progress between 0 and 1', () => {
    expect(progress(4, 8)).toBe(0.5)
    expect(progress(12, 8)).toBe(1)
    expect(progress(-1, 8)).toBe(0)
  })

  it('shifts days across months and years', () => {
    expect(shiftDay('2026-12-01', -1)).toBe('2026-11-30')
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('streak', () => {
  it('is 0 with no logs', () => {
    expect(streak(counts({}), 1, today)).toBe(0)
  })

  it('counts today once it is met', () => {
    expect(streak(counts({ '2026-12-07': 1, '2026-12-06': 1, '2026-12-05': 1 }), 1, today)).toBe(3)
  })

  it('counts from yesterday while today is not met yet', () => {
    expect(streak(counts({ '2026-12-06': 1, '2026-12-05': 1 }), 1, today)).toBe(2)
    // Some progress today, but not enough: still the run up to yesterday.
    expect(streak(counts({ '2026-12-07': 3, '2026-12-06': 8, '2026-12-05': 8 }), 8, today)).toBe(2)
  })

  it('stops at the first missed day', () => {
    expect(streak(counts({ '2026-12-07': 1, '2026-12-06': 1, '2026-12-04': 1 }), 1, today)).toBe(2)
  })

  it('is 0 when yesterday was missed and today is not done', () => {
    expect(streak(counts({ '2026-12-05': 1, '2026-12-04': 1 }), 1, today)).toBe(0)
  })

  it('needs the full target each day', () => {
    expect(streak(counts({ '2026-12-07': 8, '2026-12-06': 7, '2026-12-05': 8 }), 8, today)).toBe(1)
  })

  it('runs across a month end', () => {
    const m: Record<string, number> = {}
    for (let i = 0; i < 40; i++) m[shiftDay(today, -i)] = 1
    expect(streak(counts(m), 1, today)).toBe(40)
  })

  it('stops at the limit', () => {
    expect(streak(() => 1, 1, today, 100)).toBe(100)
  })
})

describe('lastDays', () => {
  it('gives the last 7 days, oldest first, ending today', () => {
    const days = lastDays(counts({ '2026-12-07': 2, '2026-12-01': 1, '2026-11-30': 1 }), 2, today)
    expect(days).toHaveLength(7)
    expect(days[0]).toEqual({ date: '2026-12-01', count: 1, met: false })
    expect(days[6]).toEqual({ date: '2026-12-07', count: 2, met: true })
    expect(days.map((d) => d.date)).not.toContain('2026-11-30')
  })
})

describe('countMap and countsFor', () => {
  it('looks up one habit on one day', () => {
    const logs: HabitLog[] = [
      { id: 'a:2026-12-07', habitId: 'a', date: today, count: 3, updatedAt: 0 },
      { id: 'b:2026-12-07', habitId: 'b', date: today, count: 1, updatedAt: 0 },
    ]
    const map = countMap(logs)
    expect(countsFor(map, 'a')(today)).toBe(3)
    expect(countsFor(map, 'b')(today)).toBe(1)
    expect(countsFor(map, 'a')('2026-12-06')).toBe(0)
  })
})

describe('ordering', () => {
  const habit = (id: string, order: number, archived: 0 | 1 = 0): Habit => ({
    id,
    name: id,
    color: 'teal',
    target: 1,
    order,
    archived,
    createdAt: 0,
    updatedAt: 0,
  })

  it('sorts active habits by order and leaves out archived ones', () => {
    expect(sortHabits([habit('c', 2), habit('a', 0), habit('x', 1, 1), habit('b', 1)]).map((h) => h.id)).toEqual(['a', 'b', 'c'])
  })

  it('moves up and down, and not past either end', () => {
    expect(moveInOrder(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moveInOrder(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b'])
    expect(moveInOrder(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c'])
    expect(moveInOrder(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c'])
    expect(moveInOrder(['a', 'b'], 'zz', 1)).toEqual(['a', 'b'])
  })
})

describe('presets', () => {
  it('labels presets like the add sheet shows them', () => {
    expect(presetLabel({ name: 'Water', target: 8, unit: 'glasses', color: 'sky' })).toBe('Water · 8 glasses')
    expect(presetLabel({ name: 'Read', target: 1, color: 'amber' })).toBe('Read · 1')
  })
})
