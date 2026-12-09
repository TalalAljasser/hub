import { describe, expect, it } from 'vitest'
import { studyStreak, weeklyTotals } from './study'

// Wednesday 9 December 2026, 18:00; weeks start on Sunday (6 December).
const now = new Date(2026, 11, 9, 18, 0)
const s = (d: number, minutes: number, courseId?: string, month = 11) => ({ start: new Date(2026, month, d, 10, 0).getTime(), minutes, courseId })

describe('weeklyTotals', () => {
  it('adds up each week, per course, oldest first', () => {
    const weeks = weeklyTotals([s(9, 50, 'a'), s(7, 25, 'b'), s(6, 30, 'a'), s(5, 40), s(29, 60, 'a', 10), s(1, 15, 'a', 10)], now, 3)
    expect(weeks.map((w) => [w.start, w.minutes])).toEqual([
      ['2026-11-22', 0],
      ['2026-11-29', 100],
      ['2026-12-06', 105],
    ])
    expect(weeks[2].byCourse).toEqual([
      { courseId: 'a', minutes: 80 },
      { courseId: 'b', minutes: 25 },
    ])
    expect(weeks[1].byCourse).toEqual([
      { courseId: 'a', minutes: 60 },
      { courseId: null, minutes: 40 },
    ])
  })

  it('has empty weeks when there’s nothing', () => {
    const weeks = weeklyTotals([], now)
    expect(weeks).toHaveLength(8)
    expect(weeks.every((w) => w.minutes === 0 && w.byCourse.length === 0)).toBe(true)
  })
})

describe('studyStreak', () => {
  it('counts days in a row up to today', () => {
    expect(studyStreak([s(9, 25), s(8, 25), s(7, 10), s(5, 30)], now)).toEqual({ current: 3, best: 3, studiedToday: true })
  })

  it('keeps yesterday’s streak alive until the day is over', () => {
    expect(studyStreak([s(8, 25), s(7, 25)], now)).toEqual({ current: 2, best: 2, studiedToday: false })
    expect(studyStreak([s(7, 25)], now)).toMatchObject({ current: 0, best: 1 })
  })

  it('remembers the best run', () => {
    const sessions = [1, 2, 3, 4, 5].map((d) => s(d, 20, undefined, 10)).concat([s(9, 20)])
    expect(studyStreak(sessions, now)).toEqual({ current: 1, best: 5, studiedToday: true })
    expect(studyStreak([], now)).toEqual({ current: 0, best: 0, studiedToday: false })
  })
})
