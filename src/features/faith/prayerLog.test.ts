import type { PrayerKey } from '../../lib/prayer'
import { describe, expect, it } from 'vitest'
import type { PrayerLog } from '../../types'
import { dayStatus, daysOf, markCounts, missedPrayers, nextMakeUp, onTimeStreak, qadaStatus, withMark, notYet, todayRows } from './prayerLog'

const all = (mark: 'ontime' | 'late' | 'missed' | 'qada') => ({ fajr: mark, dhuhr: mark, asr: mark, maghrib: mark, isha: mark })
const log = (date: string, marks: PrayerLog['marks']): PrayerLog => ({ id: `#p-${date}`, date, marks, updatedAt: 0 })

describe('withMark', () => {
  it('sets and clears one prayer without touching the others', () => {
    const a = withMark(undefined, '2026-12-09', 'fajr', 'ontime', 1)
    expect(a).toEqual({ id: '#p-2026-12-09', date: '2026-12-09', marks: { fajr: 'ontime' }, updatedAt: 1 })
    const b = withMark(a, '2026-12-09', 'asr', 'late', 2)
    expect(b.marks).toEqual({ fajr: 'ontime', asr: 'late' })
    expect(withMark(b, '2026-12-09', 'fajr', null, 3).marks).toEqual({ asr: 'late' })
    // The original isn't changed.
    expect(a.marks).toEqual({ fajr: 'ontime' })
  })
})

describe('onTimeStreak', () => {
  const logs = [log('2026-12-06', all('ontime')), log('2026-12-07', all('ontime')), log('2026-12-08', all('ontime'))]

  it('counts back from yesterday while today is still going', () => {
    expect(onTimeStreak([...logs, log('2026-12-09', { fajr: 'ontime' })], '2026-12-09')).toBe(3)
    expect(onTimeStreak(logs, '2026-12-09')).toBe(3)
  })

  it('counts today once all five are on time', () => {
    expect(onTimeStreak([...logs, log('2026-12-09', all('ontime'))], '2026-12-09')).toBe(4)
  })

  it('breaks on a late or missed prayer, today or before', () => {
    expect(onTimeStreak([...logs, log('2026-12-09', { fajr: 'late' })], '2026-12-09')).toBe(0)
    expect(onTimeStreak([...logs, log('2026-12-07', { ...all('ontime'), asr: 'missed' })], '2026-12-09')).toBe(1)
  })

  it('needs every day logged', () => {
    expect(onTimeStreak([log('2026-12-06', all('ontime')), log('2026-12-08', all('ontime'))], '2026-12-09')).toBe(1)
    expect(onTimeStreak([], '2026-12-09')).toBe(0)
  })
})

describe('qada', () => {
  const logs = [
    log('2026-12-08', { fajr: 'missed', dhuhr: 'ontime', isha: 'qada' }),
    log('2026-12-07', { asr: 'missed', maghrib: 'missed' }),
  ]

  it('lists missed prayers oldest first', () => {
    expect(missedPrayers(logs)).toEqual([
      { date: '2026-12-07', prayer: 'asr' },
      { date: '2026-12-07', prayer: 'maghrib' },
      { date: '2026-12-08', prayer: 'fajr' },
    ])
  })

  it('owes missed ones plus the backlog, and counts what was made up', () => {
    expect(qadaStatus(logs, { backlog: 10, madeUp: 4 })).toEqual({ owed: 13, missed: 3, backlog: 10, madeUp: 5 })
    expect(qadaStatus([], { backlog: -3, madeUp: 0 })).toEqual({ owed: 0, missed: 0, backlog: 0, madeUp: 0 })
  })

  it('makes up the oldest missed prayer first, then the backlog', () => {
    expect(nextMakeUp(logs, { backlog: 5, madeUp: 0 })).toEqual({ kind: 'log', date: '2026-12-07', prayer: 'asr' })
    expect(nextMakeUp([], { backlog: 5, madeUp: 0 })).toEqual({ kind: 'backlog' })
    expect(nextMakeUp([], { backlog: 0, madeUp: 0 })).toBeNull()
  })
})

describe('days', () => {
  it('describes a day', () => {
    expect(dayStatus(undefined)).toBe('empty')
    expect(dayStatus({})).toBe('empty')
    expect(dayStatus(all('ontime'))).toBe('ontime')
    expect(dayStatus({ ...all('ontime'), asr: 'late', isha: 'qada' })).toBe('complete')
    expect(dayStatus({ ...all('ontime'), asr: 'missed' })).toBe('partial')
    expect(dayStatus({ fajr: 'ontime' })).toBe('partial')
  })

  it('gives a week ending today, oldest first, and counts the marks', () => {
    const week = daysOf([log('2026-12-09', { fajr: 'late' }), log('2026-12-03', all('ontime'))], '2026-12-09')
    expect(week.map((d) => d.date)).toEqual(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09'])
    expect(week[6].marks).toEqual({ fajr: 'late' })
    expect(markCounts(week)).toEqual({ ontime: 5, late: 1, missed: 0, qada: 0 })
  })
})

describe('the Today card', () => {
  const at = (day: number, h: number, m = 0) => new Date(2027, 5, day, h, m)
  const time = (key: PrayerKey, t: Date) => ({ key, name: key, time: t, isPrayer: key !== 'sunrise' })

  it('keeps all five prayers when some have no time', () => {
    expect(todayRows([time('dhuhr', at(20, 12)), time('asr', at(20, 18))]).map((p) => p.key)).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'])
    expect(todayRows(null).map((p) => p.key)).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'])
    expect(todayRows([time('sunrise', at(20, 6))]).map((p) => p.key)).toContain('sunrise')
  })

  it('opens an after-midnight Isha once Maghrib has passed', () => {
    const maghrib = at(20, 22)
    const isha = at(21, 1, 7)
    expect(notYet('isha', isha, maghrib, '2027-06-20', at(20, 21))).toBe(true)
    expect(notYet('isha', isha, maghrib, '2027-06-20', at(20, 22, 30))).toBe(false)
    // An Isha the same evening still waits for its time.
    expect(notYet('isha', at(20, 23), maghrib, '2027-06-20', at(20, 22, 30))).toBe(true)
    expect(notYet('maghrib', maghrib, maghrib, '2027-06-20', at(20, 21))).toBe(true)
  })
})
