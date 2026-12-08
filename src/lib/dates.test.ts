import { describe, expect, it } from 'vitest'
import { dayKeyOf, formatClock, formatTime, relativeDay, toKey } from './dates'

describe('dayKeyOf', () => {
  it('keeps a plain day', () => {
    expect(dayKeyOf('2026-12-07')).toBe('2026-12-07')
  })

  it('turns a full time (as Whoop sends) into the local day', () => {
    const iso = '2026-12-07T06:12:00.000Z'
    expect(dayKeyOf(iso)).toBe(toKey(new Date(iso)))
  })

  it('gives null for nothing or nonsense', () => {
    expect(dayKeyOf(undefined)).toBeNull()
    expect(dayKeyOf('')).toBeNull()
    expect(dayKeyOf('not a date')).toBeNull()
    expect(dayKeyOf('2026-13-45')).toBeNull()
  })
})

describe('relativeDay', () => {
  const now = new Date(2026, 11, 7, 12)

  it('names nearby days', () => {
    expect(relativeDay('2026-12-07', now)).toBe('Today')
    expect(relativeDay('2026-12-06', now)).toBe('Yesterday')
    expect(relativeDay('2026-12-08', now)).toBe('Tomorrow')
  })

  it('returns nothing (instead of throwing) for a bad date', () => {
    expect(relativeDay('2026-12-07T06:12:00.000Z', now)).toBe('')
    expect(relativeDay('nonsense', now)).toBe('')
  })
})

describe('formatTime and formatClock', () => {
  it('don’t throw on bad input', () => {
    expect(formatTime('')).toBe('')
    expect(formatClock(new Date(NaN))).toBe('')
    expect(formatTime('09:30')).toMatch(/9:30/)
  })
})
