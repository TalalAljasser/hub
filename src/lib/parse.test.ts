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

  it('reads an early reminder', () => {
    expect(parseTask('essay due fri 5pm remind 2d #school', NOW)).toMatchObject({
      title: 'essay',
      due: '2026-12-11',
      dueTime: '17:00',
      remindBefore: 2880,
      listName: 'school',
    })
    expect(parseTask('dentist tomorrow 3pm remind 1h', NOW)).toMatchObject({ title: 'dentist', due: '2026-12-07', dueTime: '15:00', remindBefore: 60 })
    expect(parseTask('rent dec 28 remind me 1 week before', NOW)).toMatchObject({ title: 'rent', due: '2026-12-28', remindBefore: 10080 })
    expect(parseTask('flight dec 20 remind 3 days', NOW)).toMatchObject({ title: 'flight', due: '2026-12-20', remindBefore: 4320 })
    expect(parseTask('standup tomorrow 9am remind 30 minutes', NOW)).toMatchObject({ title: 'standup', dueTime: '09:00', remindBefore: 30 })
  })

  it('leaves "remind" alone when it isn’t a reminder', () => {
    const t = parseTask('remind mum about dinner', NOW)
    expect(t.title).toBe('remind mum about dinner')
    expect(t.remindBefore).toBeUndefined()
  })

  it('reads how much energy it takes', () => {
    expect(parseTask('tidy desk ~easy', NOW)).toMatchObject({ title: 'tidy desk', energy: 'low' })
    expect(parseTask('write chapter 2 ~hard tomorrow', NOW)).toMatchObject({ title: 'write chapter 2', energy: 'high', due: '2026-12-07' })
    expect(parseTask('reply to emails', NOW).energy).toBeUndefined()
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

  it('ends an event that goes past midnight on the next day', () => {
    expect(parseEvent('dinner fri 7pm-1am', NOW)).toMatchObject({ title: 'dinner', date: '2026-12-11', start: '19:00', end: '01:00', endDate: '2026-12-12' })
    expect(parseEvent('dinner fri 7pm-10pm', NOW).endDate).toBeUndefined()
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
  it('brings a monthly task on the 31st back to the 31st after a short month', () => {
    const jan = new Date(2027, 0, 31, 9)
    expect(rollForward('2027-01-31', 'monthly', jan, 31)).toBe('2027-02-28')
    expect(rollForward('2027-02-28', 'monthly', new Date(2027, 1, 28, 9), 31)).toBe('2027-03-31')
    expect(rollForward('2027-03-31', 'monthly', new Date(2027, 2, 31, 9), 31)).toBe('2027-04-30')
    expect(rollForward('2027-04-30', 'monthly', new Date(2027, 3, 30, 9), 31)).toBe('2027-05-31')
    // The 30th skips to 28 Feb and back to 30 Mar.
    expect(rollForward('2027-02-28', 'monthly', new Date(2027, 1, 28, 9), 30)).toBe('2027-03-30')
  })
  it('keeps a monthly task overdue by months on its day', () => {
    expect(rollForward('2026-08-31', 'monthly', NOW, 31)).toBe('2026-12-31')
    expect(rollForward('2026-10-29', 'monthly', new Date(2027, 1, 10), 29)).toBe('2027-02-28')
  })
  it('keeps a yearly 29 February on the 29th in leap years', () => {
    expect(rollForward('2028-02-29', 'yearly', new Date(2028, 1, 29, 9), 29)).toBe('2029-02-28')
    expect(rollForward('2031-02-28', 'yearly', new Date(2031, 1, 28, 9), 29)).toBe('2032-02-29')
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

describe('Arabic digits', () => {
  it('reads digits typed on an Arabic keyboard', () => {
    const now = new Date(2026, 0, 5, 9, 0)
    expect(parseEvent('gym fri ٥pm', now).start).toBe('17:00')
    expect(parseTask('call dentist tomorrow ١٠am', now).dueTime).toBe('10:00')
  })
})

describe('ranges with am or pm left out', () => {
  const now = new Date(2026, 11, 22, 8, 0)
  const range = (s: string) => {
    const e = parseEvent(s, now)
    return [e.date, e.start, e.end, e.endDate]
  }
  it('takes the nearest reading', () => {
    expect(range('lunch 12 to 1')).toEqual(['2026-12-22', '12:00', '13:00', undefined])
    expect(range('class 11-1pm')).toEqual(['2026-12-22', '11:00', '13:00', undefined])
    expect(range('shift tomorrow 10-2pm')).toEqual(['2026-12-23', '10:00', '14:00', undefined])
    expect(range('lecture 10-11:30am')).toEqual(['2026-12-22', '10:00', '11:30', undefined])
    expect(range('dinner 7pm-1am')).toEqual(['2026-12-22', '19:00', '01:00', '2026-12-23'])
    expect(range('party 10pm-2')).toEqual(['2026-12-22', '22:00', '02:00', '2026-12-23'])
  })
})

describe('words that only look like dates', () => {
  const now = new Date(2026, 11, 22, 10, 0)
  it.each(['bring a second chair', 'buy 2 m of cable', 'order 3 h brackets', 'we sat down with Ali', 'book the sun room', 'review the march budget'])('%s', (s) => {
    expect(parseTask(s, now)).toMatchObject({ title: s, due: undefined, dueTime: undefined })
  })
  it('still reads the real ones', () => {
    expect(parseTask('call Sam in 2 h', now).dueTime).toBe('12:00')
    expect(parseTask('lunch sat', now).due).toBe('2026-12-26')
    expect(parseTask('call mum sun 3pm', now)).toMatchObject({ due: '2026-12-27', dueTime: '15:00' })
    expect(parseTask('book flights in march', now)).toMatchObject({ title: 'book flights', due: '2027-03-01' })
    expect(parseTask('bring a second chair friday', now)).toMatchObject({ title: 'bring a second chair', due: '2026-12-25' })
  })
})

describe('repeats the app doesn’t have', () => {
  const now = new Date(2026, 11, 22, 10, 0)
  it.each(['water plants every 3 days', 'gym every 2 weeks', 'gym every mon and wed'])('leaves "%s" whole', (s) => {
    expect(parseTask(s, now)).toMatchObject({ title: s, due: undefined, repeat: undefined })
  })
})
