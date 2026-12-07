import { describe, expect, it } from 'vitest'
import {
  IDLE_TIMER,
  endsAt,
  formatCountdown,
  formatMinutes,
  minutesToSave,
  pauseTimer,
  resumeTimer,
  startTimer,
  studyStats,
  timerState,
} from './study'

const MIN = 60_000
const t0 = new Date(2026, 11, 7, 10, 0).getTime() // Monday 7 December 2026, 10:00

describe('study timer', () => {
  it('is idle with no timer', () => {
    expect(timerState(IDLE_TIMER, t0).status).toBe('idle')
    expect(endsAt(IDLE_TIMER)).toBeNull()
  })

  it('counts down from the clock', () => {
    const t = startTimer(25, 'c1', t0)
    expect(endsAt(t)).toBe(t0 + 25 * MIN)
    expect(timerState(t, t0 + 10 * MIN)).toMatchObject({ status: 'running', remainingMs: 15 * MIN, elapsedMs: 10 * MIN, progress: 0.4 })
    expect(timerState(t, t0 + 30 * MIN)).toMatchObject({ status: 'done', remainingMs: 0, elapsedMs: 25 * MIN, progress: 1 })
  })

  it('does not count paused time', () => {
    const paused = pauseTimer(startTimer(25, null, t0), t0 + 5 * MIN)
    expect(endsAt(paused)).toBeNull()
    expect(timerState(paused, t0 + 60 * MIN)).toMatchObject({ status: 'paused', remainingMs: 20 * MIN })
    const resumed = resumeTimer(paused, t0 + 60 * MIN)
    expect(resumed.pausedAt).toBeNull()
    expect(resumed.startedAt).toBe(t0)
    expect(endsAt(resumed)).toBe(t0 + 80 * MIN)
    expect(timerState(resumed, t0 + 70 * MIN)).toMatchObject({ status: 'running', remainingMs: 10 * MIN })
  })

  it('pausing twice or resuming a running timer changes nothing', () => {
    const t = startTimer(25, null, t0)
    expect(resumeTimer(t, t0 + MIN)).toBe(t)
    const p = pauseTimer(t, t0 + MIN)
    expect(pauseTimer(p, t0 + 2 * MIN)).toBe(p)
  })

  it('only keeps sessions of a minute or more', () => {
    const t = startTimer(25, null, t0)
    expect(minutesToSave(t, t0 + 50_000)).toBe(0)
    expect(minutesToSave(t, t0 + 61_000)).toBe(1)
    expect(minutesToSave(t, t0 + 12.6 * MIN)).toBe(13)
    expect(minutesToSave(t, t0 + 90 * MIN)).toBe(25)
  })
})

describe('studyStats', () => {
  const now = new Date(2026, 11, 7, 18, 0) // Monday; the week began Sunday 6 December
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime()

  it('adds up today, this week and per course', () => {
    const s = studyStats(
      [
        { start: at(7, 9), minutes: 25, courseId: 'a' },
        { start: at(7, 14), minutes: 50, courseId: 'b' },
        { start: at(6, 20), minutes: 30, courseId: 'a' },
        { start: at(6, 21), minutes: 10 },
        { start: at(5, 20), minutes: 45, courseId: 'a' }, // Saturday: last week
      ],
      now,
    )
    expect(s.today).toBe(75)
    expect(s.week).toBe(115)
    expect(s.byCourse).toEqual([
      { courseId: 'a', minutes: 55 },
      { courseId: 'b', minutes: 50 },
      { courseId: null, minutes: 10 },
    ])
  })
})

describe('formatting', () => {
  it('formats minutes', () => {
    expect(formatMinutes(0)).toBe('0m')
    expect(formatMinutes(45)).toBe('45m')
    expect(formatMinutes(90)).toBe('1h 30m')
    expect(formatMinutes(120)).toBe('2h')
  })

  it('formats the clock face', () => {
    expect(formatCountdown(25 * MIN)).toBe('25:00')
    expect(formatCountdown(25 * MIN - 1)).toBe('25:00')
    expect(formatCountdown(59_000)).toBe('0:59')
    expect(formatCountdown(62 * MIN + 3000)).toBe('1:02:03')
    expect(formatCountdown(-5)).toBe('0:00')
  })
})
