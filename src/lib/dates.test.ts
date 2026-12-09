import { describe, expect, it } from 'vitest'
import type { CalEvent } from '../types'
import { coversDay, dayKeyOf, eventsOn, formatClock, formatDate, formatTime, relativeDay, toKey } from './dates'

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

  it('writes days further off in the device’s own style', () => {
    const d = new Date(2026, 11, 25)
    expect(relativeDay('2026-12-25', now)).toBe(new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(d))
    expect(relativeDay('2027-01-04', now)).toBe(new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(2027, 0, 4)))
  })
})

describe('formatDate', () => {
  it('follows the device’s locale and gives nothing for a bad date', () => {
    const d = new Date(2026, 11, 12)
    expect(formatDate(d, { day: 'numeric', month: 'short' })).toBe(new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(d))
    expect(formatDate(d, { day: 'numeric', month: 'short' })).toMatch(/12/)
    expect(formatDate(new Date(NaN), { day: 'numeric' })).toBe('')
  })
})

describe('formatTime and formatClock', () => {
  it('don’t throw on bad input', () => {
    expect(formatTime('')).toBe('')
    expect(formatClock(new Date(NaN))).toBe('')
    expect(formatTime('09:30')).toMatch(/9:30/)
  })
})

describe('eventsOn with events over several days', () => {
  const ev = (over: Partial<CalEvent>): CalEvent => ({ id: 'e', title: 'Trip', date: '2026-12-10', color: 'teal', createdAt: 0, updatedAt: 0, ...over })

  it('shows an all-day event on every day it covers', () => {
    const trip = ev({ endDate: '2026-12-12' })
    expect(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'].map((d) => eventsOn([trip], d).length)).toEqual([0, 1, 1, 1, 0])
  })

  it('keeps a timed event on the day it starts, so it reminds once', () => {
    const late = ev({ start: '22:00', end: '01:00', endDate: '2026-12-11' })
    expect(eventsOn([late], '2026-12-10')).toHaveLength(1)
    expect(eventsOn([late], '2026-12-11')).toHaveLength(0)
  })

  it('covers the days after each occurrence of a repeating all-day event', () => {
    const weekend = ev({ date: '2026-12-12', endDate: '2026-12-13', repeat: 'weekly' })
    expect(coversDay(weekend, '2026-12-13')).toBe(true)
    expect(coversDay(weekend, '2026-12-19')).toBe(true)
    expect(coversDay(weekend, '2026-12-20')).toBe(true)
    expect(coversDay(weekend, '2026-12-21')).toBe(false)
    expect(coversDay(weekend, '2026-12-11')).toBe(false)
  })

  it('ignores an end date before the start', () => {
    expect(coversDay(ev({ endDate: '2026-12-01' }), '2026-12-11')).toBe(false)
  })
})
