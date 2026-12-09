import { describe, expect, it } from 'vitest'
import { toKey } from '../../lib/dates'
import { DEFAULT_FAITH_REMINDERS, calendarReminders, jumuahReminders, zakatReminders } from './faithReminders'

const when = (ms: number) => {
  const d = new Date(ms)
  return `${toKey(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

describe('calendarReminders', () => {
  it('is quiet unless turned on', () => {
    expect(calendarReminders(DEFAULT_FAITH_REMINDERS, new Date(2026, 11, 9, 9), 14)).toEqual([])
  })

  it('reminds the evening before each sunnah fast', () => {
    const list = calendarReminders({ ...DEFAULT_FAITH_REMINDERS, fasts: true, evening: '21:15' }, new Date(2026, 11, 9, 9), 7)
    expect(list.map((r) => [when(r.at), r.tag])).toEqual([
      ['2026-12-09 21:15', 'sfast-2026-12-10'],
      ['2026-12-13 21:15', 'sfast-2026-12-14'],
    ])
    expect(list[0].body).toContain('Thursday')
  })

  it('skips a reminder whose evening has passed', () => {
    const list = calendarReminders({ ...DEFAULT_FAITH_REMINDERS, fasts: true }, new Date(2026, 11, 9, 22), 2)
    expect(list).toEqual([])
  })

  it('reminds the evening before Ramadan and Eid', () => {
    const list = calendarReminders({ ...DEFAULT_FAITH_REMINDERS, dates: true }, new Date(2027, 1, 1, 9), 40)
    expect(list.map((r) => [when(r.at), r.tag])).toEqual([
      ['2027-02-07 20:00', 'hday-ramadan-2027-02-08'],
      ['2027-03-08 20:00', 'hday-eid-fitr-2027-03-09'],
    ])
    expect(list[0].title).toBe('Ramadan is expected to start tomorrow')
  })
})

describe('jumuahReminders', () => {
  it('rings every Friday at the chosen time', () => {
    const list = jumuahReminders('12:30', new Date(2026, 11, 9, 9), 14)
    expect(list.map((r) => when(r.at))).toEqual(['2026-12-11 12:30', '2026-12-18 12:30'])
    expect(new Set(list.map((r) => r.tag)).size).toBe(2)
  })

  it('is off without a time', () => {
    expect(jumuahReminders('', new Date(2026, 11, 9), 14)).toEqual([])
  })
})

describe('zakatReminders', () => {
  it('reminds a week before the zakat date comes round, and on the day', () => {
    // 1 Shawwal: 20 Mar 2026, then 9 Mar 2027.
    const list = zakatReminders('2026-03-20', '08:00', new Date(2027, 1, 25, 9), 14)
    expect(list.map((r) => [when(r.at), r.title])).toEqual([
      ['2027-03-02 08:00', 'Zakat due in a week'],
      ['2027-03-09 08:00', 'Zakat is due today'],
    ])
  })

  it('needs a date', () => {
    expect(zakatReminders(undefined, '08:00', new Date(), 14)).toEqual([])
  })
})
