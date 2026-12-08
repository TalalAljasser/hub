import { describe, expect, it } from 'vitest'
import { extractTags, parseEvent, parseTask } from './parse'
import { occursOn, rollForward } from './dates'

// Sunday, Dec 6 2026, 10:00 local time
const NOW = new Date(2026, 11, 6, 10, 0)

describe('parseTask', () => {
  it('reads date, time, priority and list', () => {
    const t = parseTask('call dentist friday 3pm !high #personal', NOW)
    expect(t).toEqual({
      title: 'call dentist',
      due: '2026-12-11',
      dueTime: '15:00',
      priority: 3,
      repeat: undefined,
      listName: 'personal',
    })
  })

  it('drops a dangling "by"', () => {
    const t = parseTask('submit essay by dec 12 #school p2', NOW)
    expect(t.title).toBe('submit essay')
    expect(t.due).toBe('2026-12-12')
    expect(t.dueTime).toBeUndefined()
    expect(t.priority).toBe(2)
    expect(t.listName).toBe('school')
  })

  it('handles plain text', () => {
    expect(parseTask('buy milk', NOW)).toMatchObject({ title: 'buy milk', due: undefined, priority: 0 })
  })

  it('understands tomorrow and today', () => {
    expect(parseTask('pay rent tomorrow', NOW).due).toBe('2026-12-07')
    expect(parseTask('laundry today', NOW)).toMatchObject({ title: 'laundry', due: '2026-12-06' })
  })

  it('repeats every weekday, starting on the next weekday', () => {
    const t = parseTask('gym every weekday 6am', NOW)
    expect(t).toMatchObject({ title: 'gym', repeat: 'weekdays', dueTime: '06:00' })
  })

  it('never starts a weekday task on a weekend', () => {
    const saturday = new Date(2026, 11, 12, 10, 0)
    // 6am has passed, so chrono picks Sunday; the first weekday is Monday.
    expect(parseTask('gym every weekday 6am', saturday)).toMatchObject({ repeat: 'weekdays', due: '2026-12-14', dueTime: '06:00' })
    expect(parseTask('gym weekdays 11am', saturday)).toMatchObject({ repeat: 'weekdays', due: '2026-12-14' })
    expect(parseEvent('gym every weekday 7am', saturday)).toMatchObject({ repeat: 'weekdays', date: '2026-12-14' })
  })

  it('repeats every monday', () => {
    const t = parseTask('team sync every monday', NOW)
    expect(t).toMatchObject({ title: 'team sync', repeat: 'weekly', due: '2026-12-07' })
  })

  it('defaults a daily task with no date to today', () => {
    expect(parseTask('read quran daily', NOW)).toMatchObject({ title: 'read quran', repeat: 'daily', due: '2026-12-06' })
  })
})

describe('parseEvent', () => {
  it('reads a time range', () => {
    expect(parseEvent('Physics lecture every monday 10-11:30am', NOW)).toEqual({
      title: 'Physics lecture',
      date: '2026-12-07',
      start: '10:00',
      end: '11:30',
      repeat: 'weekly',
      hasDate: true,
    })
  })

  it('flags text with only a time as having no date', () => {
    expect(parseEvent('Gym 6pm', NOW)).toMatchObject({ title: 'Gym', start: '18:00', hasDate: false })
    expect(parseEvent('Dinner tomorrow 8pm', NOW)).toMatchObject({ hasDate: true, date: '2026-12-07' })
  })

  it('defaults to one hour', () => {
    expect(parseEvent('lunch with Sara tomorrow at 1pm', NOW)).toMatchObject({
      title: 'lunch with Sara',
      date: '2026-12-07',
      start: '13:00',
      end: '14:00',
    })
  })

  it('runs an event that goes past midnight to the end of its day', () => {
    expect(parseEvent('dinner fri 7pm-1am', NOW)).toMatchObject({ title: 'dinner', start: '19:00', end: '23:59' })
  })

  it('understands weekly, monthly and yearly repeats', () => {
    expect(parseEvent('team sync every week 3pm', NOW)).toMatchObject({ title: 'team sync', repeat: 'weekly', start: '15:00' })
    expect(parseEvent('book club monthly dec 20', NOW)).toMatchObject({ title: 'book club', repeat: 'monthly', date: '2026-12-20' })
    expect(parseEvent('anniversary yearly dec 20', NOW)).toMatchObject({ title: 'anniversary', repeat: 'yearly' })
  })

  it('makes an all-day event when there is no time', () => {
    expect(parseEvent('Exam week dec 14', NOW)).toMatchObject({ title: 'Exam week', date: '2026-12-14', start: undefined })
  })
})

describe('recurrence', () => {
  it('rolls an overdue daily task past today', () => {
    expect(rollForward('2026-12-01', 'daily', NOW)).toBe('2026-12-07')
  })
  it('rolls weekdays over the weekend', () => {
    expect(rollForward('2026-12-04', 'weekdays', NOW)).toBe('2026-12-07')
  })
  it('moves a future weekly task by one week', () => {
    expect(rollForward('2026-12-10', 'weekly', NOW)).toBe('2026-12-17')
  })
  it('matches weekly events on the same weekday only', () => {
    const ev = { date: '2026-12-07', repeat: 'weekly' as const }
    expect(occursOn(ev, '2026-12-14')).toBe(true)
    expect(occursOn(ev, '2026-12-15')).toBe(false)
    expect(occursOn(ev, '2026-11-30')).toBe(false)
  })
})

describe('extractTags', () => {
  it('finds unique lowercase tags', () => {
    expect(extractTags('app for #School and #school #side-project')).toEqual(['school', 'side-project'])
  })
})
