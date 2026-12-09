import { describe, expect, it } from 'vitest'
import type { Expiry, Person, Subscription } from '../../types'
import {
  agoLabel,
  birthdayInYear,
  birthdayWords,
  comingUp,
  daysInMonth,
  expiryStatus,
  expiryWords,
  firstLine,
  journalStreak,
  lastDays,
  moveItem,
  nextBirthday,
  nextOrder,
  nextRenewal,
  onThisDay,
  parseBirthday,
  sortItems,
  spanWords,
  upcomingBirthdays,
  whenWords,
} from './logic'

const TODAY = '2026-12-07'

describe('words', () => {
  it('describes spans of time', () => {
    expect(spanWords(1)).toBe('1 day')
    expect(spanWords(3)).toBe('3 days')
    expect(spanWords(-13)).toBe('13 days')
    expect(spanWords(14)).toBe('2 weeks')
    expect(spanWords(60)).toBe('2 months')
    expect(spanWords(365)).toBe('12 months')
    expect(spanWords(800)).toBe('2 years')
  })
  it('says when', () => {
    expect(whenWords(0)).toBe('Today')
    expect(whenWords(1)).toBe('Tomorrow')
    expect(whenWords(-1)).toBe('Yesterday')
    expect(whenWords(3)).toBe('in 3 days')
    expect(whenWords(-3)).toBe('3 days ago')
  })
})

describe('birthdays', () => {
  it('parses MM-dd', () => {
    expect(parseBirthday('02-29')).toEqual({ month: 2, day: 29 })
    expect(parseBirthday('02-30')).toBeNull()
    expect(parseBirthday('13-01')).toBeNull()
    expect(parseBirthday('2-3')).toBeNull()
    expect(parseBirthday(undefined)).toBeNull()
  })

  it('knows month lengths', () => {
    expect(daysInMonth(2)).toBe(29)
    expect(daysInMonth(2, 2027)).toBe(28)
    expect(daysInMonth(2, 2028)).toBe(29)
    expect(daysInMonth(4)).toBe(30)
  })

  it('celebrates 29 Feb on 28 Feb in non-leap years', () => {
    expect(birthdayInYear('02-29', 2027)).toBe('2027-02-28')
    expect(birthdayInYear('02-29', 2028)).toBe('2028-02-29')
    expect(birthdayInYear('02-29', 2100)).toBe('2100-02-28')
    expect(birthdayInYear('02-29', 2000)).toBe('2000-02-29')
  })

  it('finds the next birthday, counting today', () => {
    expect(nextBirthday({ birthday: '12-07' }, TODAY)).toEqual({ date: '2026-12-07', days: 0, turning: undefined })
    expect(nextBirthday({ birthday: '12-10', birthYear: 2000 }, TODAY)).toEqual({ date: '2026-12-10', days: 3, turning: 26 })
    expect(nextBirthday({ birthday: '12-06', birthYear: 2000 }, TODAY)).toEqual({ date: '2027-12-06', days: 364, turning: 27 })
    expect(nextBirthday({ birthday: '01-01' }, '2026-12-31')).toEqual({ date: '2027-01-01', days: 1, turning: undefined })
    expect(nextBirthday({}, TODAY)).toBeNull()
    expect(nextBirthday({ birthday: 'nope' }, TODAY)).toBeNull()
  })

  it('handles 29 Feb around leap years', () => {
    // 2027 is not a leap year: 28 Feb
    expect(nextBirthday({ birthday: '02-29', birthYear: 2004 }, TODAY)).toEqual({ date: '2027-02-28', days: 83, turning: 23 })
    // On 28 Feb 2027 itself, it's today
    expect(nextBirthday({ birthday: '02-29' }, '2027-02-28')?.days).toBe(0)
    // Just after, the next one is the real 29 Feb in 2028
    expect(nextBirthday({ birthday: '02-29' }, '2027-03-01')?.date).toBe('2028-02-29')
    // In a leap year, 28 Feb is the day before
    expect(nextBirthday({ birthday: '02-29' }, '2028-02-28')).toEqual({ date: '2028-02-29', days: 1, turning: undefined })
  })

  it('labels birthdays', () => {
    expect(birthdayWords(0)).toBe('Today 🎉')
    expect(birthdayWords(1)).toBe('Tomorrow')
    expect(birthdayWords(3)).toBe('in 3 days')
  })

  it('sorts upcoming birthdays by next occurrence', () => {
    const people = [
      { name: 'Sara', birthday: '01-15' },
      { name: 'Ali', birthday: '12-07' },
      { name: 'Noor' },
      { name: 'Omar', birthday: '12-01' },
      { name: 'Huda', birthday: '12-20' },
    ]
    expect(upcomingBirthdays(people, TODAY).map((x) => x.person.name)).toEqual(['Ali', 'Huda', 'Sara', 'Omar'])
  })
})

describe('expiries', () => {
  it('gives a status', () => {
    expect(expiryStatus(-1)).toBe('expired')
    expect(expiryStatus(0)).toBe('soon')
    expect(expiryStatus(30)).toBe('soon')
    expect(expiryStatus(31)).toBe('ok')
    expect(expiryStatus(60, 90)).toBe('soon')
  })
  it('describes it', () => {
    expect(expiryWords(-10)).toBe('Expired 10 days ago')
    expect(expiryWords(-1)).toBe('Expired yesterday')
    expect(expiryWords(0)).toBe('Expires today')
    expect(expiryWords(1)).toBe('Expires tomorrow')
    expect(expiryWords(61)).toBe('Expires in 2 months')
  })
})

describe('nextRenewal', () => {
  it('keeps future dates', () => {
    expect(nextRenewal('2026-12-20', 'monthly', TODAY)).toBe('2026-12-20')
    expect(nextRenewal(TODAY, 'weekly', TODAY)).toBe(TODAY)
  })
  it('rolls stale dates forward by cycle', () => {
    expect(nextRenewal('2026-11-30', 'weekly', TODAY)).toBe('2026-12-07')
    expect(nextRenewal('2026-11-29', 'weekly', TODAY)).toBe('2026-12-13')
    expect(nextRenewal('2026-08-31', 'monthly', TODAY)).toBe('2026-12-31')
    expect(nextRenewal('2025-01-31', 'monthly', '2026-02-10')).toBe('2026-02-28')
    expect(nextRenewal('2024-03-01', 'yearly', TODAY)).toBe('2027-03-01')
  })
  it('goes back to the renewal day after a short month', () => {
    expect(nextRenewal('2026-02-28', 'monthly', '2026-03-05', 31)).toBe('2026-03-31')
    expect(nextRenewal('2026-02-28', 'monthly', '2026-04-05', 31)).toBe('2026-04-30')
    expect(nextRenewal('2026-02-28', 'monthly', '2026-03-05')).toBe('2026-03-28')
    expect(nextRenewal('2027-02-28', 'yearly', '2027-03-05', 29)).toBe('2028-02-29')
  })
})

describe('comingUp', () => {
  const base = { createdAt: 0, updatedAt: 0 }
  const people: Person[] = [
    { id: 'p1', name: 'Ali', birthday: '12-07', birthYear: 1990, ...base },
    { id: 'p2', name: 'Sara', birthday: '01-20', ...base },
    { id: 'p3', name: 'Huda', birthday: '03-01', ...base },
  ]
  const expiries: Expiry[] = [
    { id: 'e1', name: 'Passport', kind: 'passport', date: '2026-12-12', remindDays: 30, ...base },
    { id: 'e2', name: 'ID', kind: 'id', date: '2026-12-01', remindDays: 30, ...base },
  ]
  const subscriptions: Subscription[] = [
    { id: 's1', name: 'Music', amount: 10, currency: 'SAR', cycle: 'monthly', next: '2026-11-15', remindDays: 1, active: 1, ...base },
    { id: 's2', name: 'Old', amount: 5, currency: 'SAR', cycle: 'monthly', next: '2026-12-08', remindDays: 1, active: 0, ...base },
  ]
  const exams = [{ id: 'x1', title: 'Calculus', date: '2026-12-09' }]

  it('merges and sorts the next 30 days', () => {
    const items = comingUp({ people, expiries, subscriptions, exams }, TODAY)
    expect(items.map((i) => [i.kind, i.name, i.days])).toEqual([
      ['birthday', 'Ali', 0],
      ['exam', 'Calculus', 2],
      ['expiry', 'Passport', 5],
      ['subscription', 'Music', 8],
    ])
    expect(items[0].turning).toBe(36)
    expect(items[3].date).toBe('2026-12-15')
  })

  it('reaches into the new year', () => {
    const items = comingUp({ people }, '2026-12-25')
    expect(items.map((i) => i.name)).toEqual(['Sara'])
  })

  it('includes trips starting soon, by name or destination', () => {
    const trips = [
      { id: 't1', name: '', destination: 'Lisbon', start: '2026-12-20' },
      { id: 't2', name: 'Ski week', destination: 'Annecy', start: '2027-02-10' },
      { id: 't3', name: '', destination: 'Paris', start: '2026-11-01' },
    ]
    expect(comingUp({ trips }, '2026-12-10')).toEqual([{ kind: 'trip', id: 't1', name: 'Lisbon', date: '2026-12-20', days: 10 }])
  })
})

describe('journal', () => {
  const entries = [
    { date: '2026-12-07' },
    { date: '2026-11-07' },
    { date: '2026-11-08' },
    { date: '2025-12-07' },
    { date: '2024-10-07' },
  ]
  it('finds entries on this day in earlier months and years', () => {
    expect(onThisDay(entries, TODAY).map((e) => e.date)).toEqual(['2026-11-07', '2025-12-07', '2024-10-07'])
  })
  it('labels how long ago', () => {
    expect(agoLabel('2026-11-07', TODAY)).toBe('1 month ago')
    expect(agoLabel('2026-06-07', TODAY)).toBe('6 months ago')
    expect(agoLabel('2025-12-07', TODAY)).toBe('1 year ago')
    expect(agoLabel('2024-12-07', TODAY)).toBe('2 years ago')
    expect(agoLabel('2024-10-07', TODAY)).toBe('2 years, 2 months ago')
  })
  it('lists the last 30 days', () => {
    const days = lastDays(entries, TODAY)
    expect(days).toHaveLength(30)
    expect(days[0].date).toBe('2026-11-08')
    expect(days[0].entry).toBeDefined()
    expect(days[29]).toEqual({ date: TODAY, entry: { date: TODAY } })
    expect(days[1].entry).toBeUndefined()
  })
  it('counts the streak', () => {
    expect(journalStreak(['2026-12-07', '2026-12-06', '2026-12-05', '2026-12-03'], TODAY)).toBe(3)
    expect(journalStreak(['2026-12-06', '2026-12-05'], TODAY)).toBe(2)
    expect(journalStreak(['2026-12-05'], TODAY)).toBe(0)
    expect(journalStreak([], TODAY)).toBe(0)
  })
  it('takes the first line', () => {
    expect(firstLine('\n  Hello there  \nmore')).toBe('Hello there')
    expect(firstLine('')).toBe('')
  })
})

describe('checklist items', () => {
  const item = (id: string, order: number, done: 0 | 1 = 0) => ({ id, order, done, createdAt: 0 })
  const items = [item('a', 0), item('b', 1, 1), item('c', 2), item('d', 3)]

  it('sinks ticked items', () => {
    expect(sortItems(items).map((i) => i.id)).toEqual(['a', 'c', 'd', 'b'])
  })
  it('moves within the same group', () => {
    // Everything is re-numbered in display order (open first, ticked last).
    expect(moveItem(items, 'c', -1)).toEqual([
      { id: 'c', order: 0 },
      { id: 'a', order: 1 },
      { id: 'd', order: 2 },
      { id: 'b', order: 3 },
    ])
    // d is the last open item; b (ticked) is below it, so it can't move down.
    expect(moveItem(items, 'd', 1)).toEqual([])
    expect(moveItem(items, 'a', -1)).toEqual([])
    expect(moveItem(items, 'zzz', 1)).toEqual([])
  })
  it('untangles duplicate orders', () => {
    const dup = [item('a', 0), item('b', 0), item('c', 0)]
    const changes = moveItem(dup, 'c', -1)
    const after = sortItems(dup.map((x) => ({ ...x, order: changes.find((c) => c.id === x.id)?.order ?? x.order })))
    expect(after.map((x) => x.id)).toEqual(['a', 'c', 'b'])
  })
  it('appends at the end', () => {
    expect(nextOrder(items)).toBe(4)
    expect(nextOrder([])).toBe(0)
  })
})
