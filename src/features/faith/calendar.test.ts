import { describe, expect, it } from 'vitest'
import { countdownDays, hijriLabel, hijriOf, isForbiddenFast, nextHijriAnniversary, sunnahFasts, upcomingIslamicDates } from './calendar'

// Umm al-Qura: Ramadan 1447 began on 18 Feb 2026, Eid al-Fitr was 20 Mar 2026 and Arafah 26 May 2026.

describe('hijriOf', () => {
  it('reads the Umm al-Qura date', () => {
    expect(hijriOf(new Date(2026, 1, 18))).toEqual({ year: 1447, month: 9, day: 1 })
    expect(hijriOf(new Date(2026, 2, 20, 23, 30))).toEqual({ year: 1447, month: 10, day: 1 })
    expect(hijriLabel({ year: 1447, month: 9, day: 1 })).toBe('1 Ramadan 1447')
    expect(hijriLabel({ year: 1447, month: 12, day: 9 }, false)).toBe('9 Dhul Hijjah')
  })
})

describe('upcomingIslamicDates', () => {
  it('lists the year’s special days in order, with the ones that run over several days', () => {
    const list = upcomingIslamicDates(new Date(2026, 11, 9))
    expect(list.map((d) => d.id)).toEqual(['ramadan', 'eid-fitr', 'dhul-hijjah', 'arafah', 'eid-adha', 'new-year', 'ashura'])
    const ramadan = list[0]
    expect(ramadan.date).toBe('2027-02-08')
    expect(ramadan.end).toBe('2027-03-08')
    expect(list[2]).toMatchObject({ id: 'dhul-hijjah', date: '2027-05-07', end: '2027-05-16' })
    expect(list[3].date).toBe('2027-05-15')
  })

  it('keeps one that has started but not finished', () => {
    const list = upcomingIslamicDates(new Date(2026, 1, 25))
    expect(list[0]).toMatchObject({ id: 'ramadan', date: '2026-02-18', end: '2026-03-19' })
    expect(list[1]).toMatchObject({ id: 'eid-fitr', date: '2026-03-20' })
  })
})

describe('sunnahFasts', () => {
  it('finds Mondays, Thursdays and the white days', () => {
    const list = sunnahFasts(new Date(2026, 11, 9), 16)
    expect(list.map((d) => [d.date, d.label])).toEqual([
      ['2026-12-10', 'Thursday'],
      ['2026-12-14', 'Monday'],
      ['2026-12-17', 'Thursday'],
      ['2026-12-21', 'Monday'],
      ['2026-12-22', 'White day (13 Rajab)'],
      ['2026-12-23', 'White day (14 Rajab)'],
      ['2026-12-24', 'Thursday · White day (15 Rajab)'],
    ])
  })

  it('skips Eid and the days of Tashreeq, and adds Arafah', () => {
    const list = sunnahFasts(new Date(2026, 4, 24), 7)
    expect(list.map((d) => [d.date, d.kinds])).toEqual([
      ['2026-05-25', ['monday']],
      ['2026-05-26', ['arafah']],
    ])
    expect(isForbiddenFast({ year: 1447, month: 12, day: 13 })).toBe(true)
    expect(isForbiddenFast({ year: 1447, month: 12, day: 14 })).toBe(false)
  })

  it('suggests none in Ramadan', () => {
    expect(sunnahFasts(new Date(2026, 1, 19), 10)).toEqual([])
  })
})

describe('nextHijriAnniversary', () => {
  it('finds the same Hijri day next year', () => {
    // 20 Mar 2026 was 1 Shawwal 1447; 1 Shawwal 1448 is 9 Mar 2027.
    expect(nextHijriAnniversary('2026-03-20', new Date(2026, 11, 9))).toBe('2027-03-09')
    expect(nextHijriAnniversary('2026-03-20', new Date(2026, 2, 20))).toBe('2026-03-20')
  })

  it('moves a 30th to the last day of a shorter month', () => {
    const d = nextHijriAnniversary('2026-03-19', new Date(2026, 11, 9))
    expect(d).not.toBeNull()
    const h = hijriOf(new Date(`${d}T12:00:00`))!
    expect(h.month).toBe(9)
    expect(h.day).toBeGreaterThanOrEqual(29)
  })

  it('gives null for a bad date', () => {
    expect(nextHijriAnniversary('nope', new Date(2026, 11, 9))).toBeNull()
  })
})

describe('countdownDays', () => {
  it('reads nicely', () => {
    const now = new Date(2026, 11, 9, 15)
    expect(countdownDays('2026-12-09', now)).toBe('today')
    expect(countdownDays('2026-12-10', now)).toBe('tomorrow')
    expect(countdownDays('2027-02-08', now)).toBe('in 61 days')
  })
})
