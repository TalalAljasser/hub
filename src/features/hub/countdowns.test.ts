import { describe, expect, it } from 'vitest'
import type { Countdown } from '../../types'
import { countdownParts, countdownWords, daysUntil, pinnedOnHub, sortCountdowns } from './countdowns'

const now = new Date('2026-12-09T10:00:00')
const today = '2026-12-09'
function cd(title: string, date: string, extra: Partial<Countdown> = {}): Countdown {
  return { id: title, title, date, color: 'violet', pinned: 0, createdAt: 0, updatedAt: 0, ...extra }
}

describe('countdowns', () => {
  it('counts whole days', () => {
    expect(daysUntil(cd('a', '2026-12-21'), today)).toBe(12)
    expect(daysUntil(cd('a', '2026-12-08'), today)).toBe(-1)
    expect(daysUntil(cd('a', 'nope'), today)).toBeNaN()
  })

  it('shows days, hours on the day, and days ago', () => {
    expect(countdownParts(cd('a', '2026-12-21'), today, now)).toEqual({ value: '12', unit: 'days', past: false })
    expect(countdownParts(cd('a', '2026-12-10'), today, now)).toEqual({ value: '1', unit: 'day', past: false })
    expect(countdownParts(cd('a', today, { time: '13:30' }), today, now)).toEqual({ value: '3', unit: 'hours', past: false })
    expect(countdownParts(cd('a', today, { time: '10:20' }), today, now)).toEqual({ value: '20', unit: 'min', past: false })
    expect(countdownParts(cd('a', today), today, now)).toEqual({ value: 'Today', past: false })
    expect(countdownParts(cd('a', '2026-12-06'), today, now)).toEqual({ value: '3', unit: 'days ago', past: true })
  })

  it('says it in words', () => {
    expect(countdownWords(cd('a', '2026-12-10'), today, now)).toBe('tomorrow')
    expect(countdownWords(cd('a', '2026-12-30'), today, now)).toBe('in 21 days')
    expect(countdownWords(cd('a', '2026-12-01'), today, now)).toBe('8 days ago')
  })

  it('sorts pinned first, then soonest, with passed ones last', () => {
    const list = [cd('past', '2026-12-01'), cd('later', '2027-01-20'), cd('soon', '2026-12-12'), cd('pinned', '2027-03-20', { pinned: 1 }), cd('older', '2026-11-01')]
    expect(sortCountdowns(list, today).map((c) => c.title)).toEqual(['pinned', 'soon', 'later', 'past', 'older'])
  })

  it('puts only pinned, upcoming ones on the hub', () => {
    const list = [cd('a', '2026-12-20', { pinned: 1 }), cd('b', '2026-12-08', { pinned: 1 }), cd('c', '2026-11-20', { pinned: 1 }), cd('d', '2026-12-25')]
    expect(pinnedOnHub(list, today).map((c) => c.title)).toEqual(['a', 'b'])
  })
})
