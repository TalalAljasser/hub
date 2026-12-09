import { describe, expect, it } from 'vitest'
import { daysFor, stepAnchor, swipeDir } from './nav'

describe('calendar views', () => {
  it('shows a whole week on a laptop and three days on a phone', () => {
    // Wednesday 9 December 2026; weeks starting Monday.
    expect(daysFor('week', '2026-12-09', true, 1)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
    expect(daysFor('week', '2026-12-09', true, 0)[0]).toBe('2026-12-06')
    expect(daysFor('week', '2026-12-09', false, 1)).toEqual(['2026-12-09', '2026-12-10', '2026-12-11'])
    expect(daysFor('day', '2026-12-09', true, 1)).toEqual(['2026-12-09'])
  })

  it('fills the month grid to whole weeks', () => {
    const days = daysFor('month', '2026-12-09', true, 1)
    expect(days[0]).toBe('2026-11-30')
    expect(days.at(-1)).toBe('2027-01-03')
    expect(days.length % 7).toBe(0)
  })

  it('steps by a month, a week, three days or a day', () => {
    expect(stepAnchor('month', '2026-01-31', true, 1)).toBe('2026-02-28')
    expect(stepAnchor('week', '2026-12-09', true, -1)).toBe('2026-12-02')
    expect(stepAnchor('week', '2026-12-09', false, 1)).toBe('2026-12-12')
    expect(stepAnchor('day', '2026-12-31', false, 1)).toBe('2027-01-01')
  })

  it('reads quick sideways swipes only', () => {
    expect(swipeDir(-120, 10, 200, 200)).toBe(1)
    expect(swipeDir(120, 10, 200, 200)).toBe(-1)
    // Mostly up and down: scrolling.
    expect(swipeDir(-80, 90, 200, 200)).toBe(0)
    // Too short, too slow, or from the screen's edge.
    expect(swipeDir(-40, 0, 200, 200)).toBe(0)
    expect(swipeDir(-120, 0, 1500, 200)).toBe(0)
    expect(swipeDir(120, 0, 200, 10)).toBe(0)
  })

  it('mirrors swipes right to left, keeping both edges for the phone', () => {
    // Arabic: the days run right to left, so a finger moving right moves on.
    expect(swipeDir(120, 10, 200, 200, true, 400)).toBe(1)
    expect(swipeDir(-120, 10, 200, 200, true, 400)).toBe(-1)
    expect(swipeDir(-120, 0, 200, 390, true, 400)).toBe(0)
    expect(swipeDir(120, 0, 200, 10, true, 400)).toBe(0)
  })
})
