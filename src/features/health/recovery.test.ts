import { describe, expect, it } from 'vitest'
import { durationMinutes, formatHours, formatMinutes, recoveryBand, windDownTime } from './recovery'

describe('recoveryBand', () => {
  it('follows Whoop’s green, yellow and red bands', () => {
    expect(recoveryBand(100)).toBe('green')
    expect(recoveryBand(67)).toBe('green')
    expect(recoveryBand(66)).toBe('yellow')
    expect(recoveryBand(34)).toBe('yellow')
    expect(recoveryBand(33)).toBe('red')
    expect(recoveryBand(0)).toBe('red')
    // Rounded like the number shown.
    expect(recoveryBand(66.6)).toBe('green')
  })
})

describe('durations', () => {
  it('formats hours as h and m', () => {
    expect(formatHours(7.53)).toBe('7 h 32 m')
    expect(formatHours(8)).toBe('8 h')
    expect(formatHours(0.5)).toBe('30 m')
    expect(formatHours(-1)).toBe('0 m')
    expect(formatMinutes(75)).toBe('1 h 15 m')
  })

  it('works out minutes between ISO times', () => {
    expect(durationMinutes('2026-12-07T17:00:00Z', '2026-12-07T18:05:00Z')).toBe(65)
    expect(durationMinutes('2026-12-07T18:00:00Z', '2026-12-07T17:00:00Z')).toBe(0)
    expect(durationMinutes('', 'x')).toBe(0)
  })
})

describe('windDownTime', () => {
  it('goes back from bedtime, past midnight if needed', () => {
    expect(windDownTime('23:00', 30)).toBe('22:30')
    expect(windDownTime('23:00', 0)).toBe('23:00')
    expect(windDownTime('00:15', 30)).toBe('23:45')
    expect(windDownTime('00:30', 60)).toBe('23:30')
  })
})
