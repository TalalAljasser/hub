import { describe, expect, it } from 'vitest'
import { fastingPhase, hijriDay, isRamadan, makeupRemaining, ramadanDays, defaultFastKind, noSuhoor } from './fasting'

describe('Ramadan days', () => {
  it('knows when it is Ramadan (Umm al-Qura)', () => {
    expect(isRamadan(new Date(2026, 1, 18, 12))).toBe(true)
    expect(isRamadan(new Date(2026, 1, 17, 12))).toBe(false)
    expect(isRamadan(new Date(2026, 11, 7, 12))).toBe(false)
  })

  it('lists every day of Ramadan 1447 from any day inside it', () => {
    const days = ramadanDays(new Date(2026, 2, 1, 9))
    expect(days).toHaveLength(30)
    expect(days[0]).toEqual({ date: '2026-02-18', day: 1 })
    expect(days[29]).toEqual({ date: '2026-03-19', day: 30 })
    expect(ramadanDays(new Date(2026, 1, 18, 0, 5))[0].date).toBe('2026-02-18')
  })

  it('handles a 29-day month (Ramadan 1448)', () => {
    const days = ramadanDays(new Date(2027, 2, 8, 20))
    expect(days).toHaveLength(29)
    expect(days[0].date).toBe('2027-02-08')
    expect(days[28].date).toBe('2027-03-08')
  })

  it('is empty outside Ramadan', () => {
    expect(ramadanDays(new Date(2026, 11, 7))).toEqual([])
  })

  it('reads the Hijri day', () => {
    expect(hijriDay(new Date(2026, 11, 7, 12))).toBe(27)
  })
})

describe('makeupRemaining', () => {
  it('subtracts make-up fasts only', () => {
    expect(makeupRemaining(6, [{ kind: 'makeup' }, { kind: 'voluntary' }, { kind: 'makeup' }, { kind: 'ramadan' }])).toBe(4)
  })

  it('never goes below zero', () => {
    expect(makeupRemaining(1, [{ kind: 'makeup' }, { kind: 'makeup' }])).toBe(0)
    expect(makeupRemaining(0, [])).toBe(0)
  })
})

describe('fastingPhase', () => {
  const fajr = new Date(2027, 1, 10, 5, 10)
  const maghrib = new Date(2027, 1, 10, 17, 55)
  const tomorrowFajr = new Date(2027, 1, 11, 5, 9)

  it('counts down to the end of suhoor before Fajr', () => {
    expect(fastingPhase(new Date(2027, 1, 10, 3, 0), { fajr, maghrib }, tomorrowFajr)).toEqual({
      phase: 'suhoor',
      next: fajr,
      label: 'Suhoor ends',
    })
  })

  it('counts down to iftar during the day', () => {
    expect(fastingPhase(new Date(2027, 1, 10, 12, 0), { fajr, maghrib }, tomorrowFajr).phase).toBe('fasting')
    expect(fastingPhase(new Date(2027, 1, 10, 12, 0), { fajr, maghrib }, tomorrowFajr).next).toBe(maghrib)
  })

  it('looks ahead to tomorrow’s suhoor after iftar', () => {
    const r = fastingPhase(new Date(2027, 1, 10, 20, 0), { fajr, maghrib }, tomorrowFajr)
    expect(r.phase).toBe('evening')
    expect(r.next).toBe(tomorrowFajr)
  })
})

describe('the eve of Eid', () => {
  it('has no suhoor to count down to', () => {
    // 19 March 2026 is 30 Ramadan; the evening before still has one.
    expect(noSuhoor('evening', new Date(2026, 2, 19, 20))).toBe(true)
    expect(noSuhoor('evening', new Date(2026, 2, 18, 20))).toBe(false)
    expect(noSuhoor('fasting', new Date(2026, 2, 19, 12))).toBe(false)
  })
})

describe('defaultFastKind', () => {
  it('stays on what the day already holds', () => {
    expect(defaultFastKind('makeup', 0)).toBe('makeup')
    expect(defaultFastKind('voluntary', 3)).toBe('voluntary')
    expect(defaultFastKind(undefined, 1)).toBe('makeup')
    expect(defaultFastKind(undefined, 0)).toBe('voluntary')
    expect(defaultFastKind('ramadan', 0)).toBe('voluntary')
  })
})
