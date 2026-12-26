import { describe, expect, it } from 'vitest'
import type { CalEvent, Task } from '../types'
import { nextRepeat } from '../features/tasks/logic'
import { DEFAULT_REMINDER_PREFS } from './prefs'
import { buildPrayerSchedule, buildSchedule, fingerprint, isBirthday, nextRenewal } from './reminders'

// Monday 7 December 2026, 07:00 local time
const now = new Date(2026, 11, 7, 7, 0)
const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo, d, h, mi).getTime()

const task = (over: Partial<Task>): Task => ({
  id: over.id ?? 't',
  title: 'Task',
  priority: 0,
  done: 0,
  createdAt: 0,
  updatedAt: 0,
  ...over,
})

const event = (over: Partial<CalEvent>): CalEvent => ({
  id: over.id ?? 'e',
  title: 'Event',
  date: '2026-12-07',
  color: 'sky',
  createdAt: 0,
  updatedAt: 0,
  ...over,
})

describe('buildSchedule', () => {
  it('reminds about timed tasks when due, with their list', () => {
    const items = buildSchedule(
      { tasks: [task({ id: 'a', title: 'Essay', due: '2026-12-08', dueTime: '17:00', listId: 'l1' })], events: [], lists: [{ id: 'l1', name: 'school', color: 'sky', createdAt: 0 }] },
      now,
    )
    const r = items.find((i) => i.tag === 'task-a')
    expect(r).toMatchObject({ at: at(2026, 11, 8, 17), title: 'Essay', body: 'Due now · school', url: '#/tasks' })
  })

  it('skips done tasks and ones already past', () => {
    const items = buildSchedule(
      {
        tasks: [
          task({ id: 'done', due: '2026-12-07', dueTime: '09:00', done: 1 }),
          task({ id: 'past', due: '2026-12-07', dueTime: '06:30' }),
        ],
        events: [],
        lists: [],
      },
      now,
    )
    expect(items.some((i) => i.tag.startsWith('task-'))).toBe(false)
  })

  it('reminds 10 minutes before each occurrence of a weekly class', () => {
    const items = buildSchedule(
      { tasks: [], events: [event({ id: 'math', title: 'Math', date: '2026-11-30', start: '10:00', end: '11:00', location: 'Room 204', repeat: 'weekly' })], lists: [] },
      now,
    )
    const math = items.filter((i) => i.tag.startsWith('event-math'))
    expect(math.map((i) => i.at)).toEqual([at(2026, 11, 7, 9, 50), at(2026, 11, 14, 9, 50)])
    expect(math[0].body).toMatch(/^In 10 minutes · .+–.+ · Room 204$/)
    expect(math[0].url).toBe('#/calendar?d=2026-12-07')
  })

  it('sends a morning summary only on days with something on', () => {
    const items = buildSchedule(
      {
        tasks: [task({ id: 'x', title: 'Groceries', due: '2026-12-07' }), task({ id: 'old', title: 'Old', due: '2026-12-01' })],
        events: [event({ title: 'Dentist', date: '2026-12-07', start: '15:00' })],
        lists: [],
      },
      now,
    )
    const days = items.filter((i) => i.tag.startsWith('day-'))
    expect(days.map((d) => d.tag)).toEqual(['day-2026-12-07'])
    expect(days[0].at).toBe(at(2026, 11, 7, 8))
    expect(days[0].title).toBe('Today · Mon 7 Dec')
    expect(days[0].body.split('\n')).toEqual([expect.stringMatching(/^Task: Groceries$/), expect.stringMatching(/^Event: Dentist /), '1 overdue'])
  })

  it('stays within the planning window and is sorted by time', () => {
    const items = buildSchedule({ tasks: [], events: [event({ title: 'Gym', start: '06:00', repeat: 'daily' })], lists: [] }, now, 14)
    expect(items.length).toBe(13 + 14) // today's 5:50 has passed; 13 more sessions and 14 morning summaries
    expect(items.every((r, i) => i === 0 || items[i - 1].at <= r.at)).toBe(true)
    expect(Math.max(...items.map((i) => i.at))).toBeLessThan(at(2026, 11, 21, 0))
  })
})

describe('buildSchedule extras', () => {
  const base = { tasks: [], events: [], lists: [] }
  const stamp = { createdAt: 0, updatedAt: 0 }

  it('uses the chosen morning time and event lead, and can turn the summary off', () => {
    const data = { ...base, events: [event({ id: 'd', title: 'Dentist', date: '2026-12-08', start: '15:00' })] }
    const items = buildSchedule(data, now, 3, { ...DEFAULT_REMINDER_PREFS, morning: '07:30', eventLead: 30 })
    expect(items.find((i) => i.tag === 'day-2026-12-08')?.at).toBe(at(2026, 11, 8, 7, 30))
    expect(items.find((i) => i.tag.startsWith('event-d'))?.at).toBe(at(2026, 11, 8, 14, 30))
    const off = buildSchedule(data, now, 3, { ...DEFAULT_REMINDER_PREFS, morning: '' })
    expect(off.some((i) => i.tag.startsWith('day-'))).toBe(false)
  })

  it('puts the number of due and overdue tasks on the badge', () => {
    const items = buildSchedule({ ...base, tasks: [task({ id: 'a', due: '2026-12-07' }), task({ id: 'b', due: '2026-12-01' })] }, now, 1)
    expect(items.find((i) => i.tag === 'day-2026-12-07')?.badge).toBe(2)
  })

  it('reminds about exams a week, a day and an hour before', () => {
    const exams = [{ id: 'x', title: 'Final', courseId: 'c', date: '2026-12-15', time: '09:00', room: 'Hall 3', ...stamp }]
    const courses = [{ id: 'c', name: 'Calculus', code: 'MATH101', color: 'sky' as const, archived: 0 as const, ...stamp }]
    const items = buildSchedule({ ...base, exams, courses }, now, 14)
    const tags = items.filter((i) => i.tag.startsWith('exam')).map((i) => [i.tag, i.at, i.title])
    expect(tags).toEqual([
      ['exam7-x', at(2026, 11, 8, 8), 'Exam in a week: MATH101 · Final'],
      ['exam1-x', at(2026, 11, 14, 20), 'Exam tomorrow: MATH101 · Final'],
      ['exam0-x', at(2026, 11, 15, 8), 'Exam in 1 hour: MATH101 · Final'],
    ])
  })

  it('reminds before subscription renewals, rolling past dates forward', () => {
    const subscriptions = [{ id: 's', name: 'Netflix', amount: 45, currency: 'SAR', cycle: 'monthly' as const, next: '2026-11-10', remindDays: 2, active: 1 as const, ...stamp }]
    const items = buildSchedule({ ...base, subscriptions }, now, 14)
    const r = items.find((i) => i.tag.startsWith('renew-s'))
    expect(r).toMatchObject({ at: at(2026, 11, 8, 8), title: 'Netflix renews in 2 days', url: '#/money?tab=subscriptions' })
    expect(nextRenewal('2026-11-10', 'monthly', '2026-12-07')).toBe('2026-12-10')
    expect(nextRenewal('2025-03-01', 'yearly', '2026-12-07')).toBe('2027-03-01')
  })

  it('keeps a renewal on the 31st instead of drifting to the 28th', () => {
    expect(nextRenewal('2026-01-31', 'monthly', '2026-04-05')).toBe('2026-04-30')
    expect(nextRenewal('2026-01-31', 'monthly', '2026-05-05')).toBe('2026-05-31')
    // Stored as 28 Feb but renews on the 31st.
    expect(nextRenewal('2026-02-28', 'monthly', '2026-03-05', 31)).toBe('2026-03-31')
    expect(nextRenewal('2026-12-20', 'monthly', '2026-12-07', 31)).toBe('2026-12-20')
  })

  it('still sends what is due in the next few seconds when uploaded just before it', () => {
    const justBefore = new Date(2026, 11, 7, 7, 59, 45)
    const items = buildSchedule({ ...base, tasks: [task({ id: 'a', due: '2026-12-07' })] }, justBefore, 1)
    expect(items.find((i) => i.tag === 'day-2026-12-07')?.at).toBe(at(2026, 11, 7, 8))
  })

  it('reminds before things expire, and on the day', () => {
    const expiries = [{ id: 'p', name: 'Passport', kind: 'passport' as const, date: '2026-12-17', remindDays: 7, ...stamp }]
    const items = buildSchedule({ ...base, expiries }, now, 14)
    expect(items.filter((i) => i.tag.startsWith('expiry-p')).map((i) => i.title)).toEqual(['Passport expires in 7 days', 'Passport expires today'])
  })

  it('reminds before the bank link runs out', () => {
    const items = buildSchedule({ ...base, bankLink: { name: 'Revolut', until: '2026-12-15T10:00:00Z' } }, now, 14)
    expect(items.filter((i) => i.tag.startsWith('bank-link')).map((i) => [i.at, i.title, i.url])).toEqual([
      [at(2026, 11, 10, 8), 'Revolut link ends in 5 days', '#/money?tab=import'],
      [at(2026, 11, 14, 8), 'Revolut link ends tomorrow', '#/money?tab=import'],
    ])
  })

  it('reminds 3 days before a birthday and on the day', () => {
    const people = [{ id: 'm', name: 'Mona', birthday: '12-12', birthYear: 2000, ...stamp }]
    const items = buildSchedule({ ...base, people }, now, 14).filter((i) => i.tag.startsWith('bday'))
    expect(items.map((i) => [i.at, i.title])).toEqual([
      [at(2026, 11, 9, 8), 'Mona’s birthday is on Saturday'],
      [at(2026, 11, 12, 8), '🎂 Mona’s birthday today'],
    ])
    expect(items[1].body).toBe('Turning 26. Send a message!')
    expect(isBirthday('02-29', '2027-02-28')).toBe(true)
    expect(isBirthday('02-29', '2028-02-28')).toBe(false)
  })

  it('adds a bedtime reminder each night when set', () => {
    const items = buildSchedule(base, now, 2, { ...DEFAULT_REMINDER_PREFS, bedtime: '23:00', bedtimeLead: 30 })
    expect(items.filter((i) => i.tag.startsWith('bedtime')).map((i) => i.at)).toEqual([at(2026, 11, 7, 22, 30), at(2026, 11, 8, 22, 30)])
  })

  it('respects the switches', () => {
    const people = [{ id: 'm', name: 'Mona', birthday: '12-08', ...stamp }]
    const items = buildSchedule({ ...base, people }, now, 3, { ...DEFAULT_REMINDER_PREFS, birthdays: false })
    expect(items.some((i) => i.tag.startsWith('bday'))).toBe(false)
  })
})

describe('buildSchedule tasks', () => {
  const base = { events: [], lists: [] }

  it('leaves steps out of reminders and the morning summary', () => {
    const items = buildSchedule(
      { ...base, tasks: [task({ id: 'p', title: 'Move flat', due: '2026-12-07' }), task({ id: 's', title: 'Book van', parentId: 'p', due: '2026-12-07', dueTime: '09:00' })] },
      now,
      1,
    )
    expect(items.some((i) => i.tag === 'task-s')).toBe(false)
    expect(items.find((i) => i.tag === 'day-2026-12-07')?.body).toBe('Task: Move flat')
  })

  it('sends an early reminder before a timed task', () => {
    const items = buildSchedule({ ...base, tasks: [task({ id: 'a', title: 'Essay', due: '2026-12-11', dueTime: '17:00', remindBefore: 2880 })] }, now)
    expect(items.find((i) => i.tag === 'task-early-a')).toMatchObject({ at: at(2026, 11, 9, 17), title: 'Essay', body: expect.stringMatching(/^Due in 2 days · .*5/) })
    // The usual reminder at the due time still goes.
    expect(items.find((i) => i.tag === 'task-a')?.at).toBe(at(2026, 11, 11, 17))
    const hour = buildSchedule({ ...base, tasks: [task({ id: 'b', due: '2026-12-08', dueTime: '10:30', remindBefore: 60 })] }, now)
    expect(hour.find((i) => i.tag === 'task-early-b')).toMatchObject({ at: at(2026, 11, 8, 9, 30), body: expect.stringMatching(/^Due in 1 hour · /) })
  })

  it('reminds early about a task with no time at the morning time, whole days before', () => {
    const tasks = [
      task({ id: 'w', due: '2026-12-17', remindBefore: 10080 }),
      task({ id: 'h', due: '2026-12-09', remindBefore: 60 }),
    ]
    const items = buildSchedule({ ...base, tasks }, now, 14, { ...DEFAULT_REMINDER_PREFS, morning: '07:30' })
    expect(items.find((i) => i.tag === 'task-early-w')).toMatchObject({ at: at(2026, 11, 10, 7, 30), body: 'Due in 7 days' })
    // "1 hour before" a task without a time: the morning before.
    expect(items.find((i) => i.tag === 'task-early-h')).toMatchObject({ at: at(2026, 11, 8, 7, 30), body: 'Due tomorrow' })
  })

  it('sends early reminders for tasks due after the planning window, but none already past', () => {
    const tasks = [
      task({ id: 'far', due: '2026-12-25', dueTime: '09:00', remindBefore: 10080 }),
      task({ id: 'past', due: '2026-12-08', dueTime: '09:00', remindBefore: 2880 }),
      task({ id: 'too-far', due: '2027-01-30', remindBefore: 10080 }),
    ]
    const items = buildSchedule({ ...base, tasks }, now, 14)
    expect(items.find((i) => i.tag === 'task-early-far')?.at).toBe(at(2026, 11, 18, 9))
    expect(items.some((i) => i.tag === 'task-early-past' || i.tag === 'task-early-too-far')).toBe(false)
  })

  it('counts a snoozed task on the day it comes back, not before', () => {
    const tasks = [
      task({ id: 'm', title: 'Moodle quiz', due: '2026-12-07', dueTime: '12:00', feedId: 'f', snoozedUntil: '2026-12-09' }),
      task({ id: 'u', title: 'Sort photos', snoozedUntil: '2026-12-08' }),
    ]
    const items = buildSchedule({ ...base, tasks }, now, 3)
    expect(items.find((i) => i.tag === 'day-2026-12-07')).toBeUndefined()
    expect(items.find((i) => i.tag === 'day-2026-12-08')?.body).toBe('Task: Sort photos')
    expect(items.find((i) => i.tag === 'day-2026-12-09')?.body).toMatch(/^Task: Moodle quiz/)
    // Snoozed past its time on purpose: no "Due now", and it isn't counted as overdue.
    expect(items.some((i) => i.tag === 'task-m')).toBe(false)
    expect(items.find((i) => i.tag === 'day-2026-12-09')?.body).not.toMatch(/overdue/)
  })

  it('keeps a monthly task on the 31st through completing it and its reminders', () => {
    // Due 31 January at 9am; ticked off on the day, then again on 28 February.
    let t = task({ id: 'rent', title: 'Rent', due: '2027-01-31', dueTime: '09:00', repeat: 'monthly' })
    t = { ...t, ...nextRepeat(t, new Date(2027, 0, 31, 10)) }
    expect(t).toMatchObject({ due: '2027-02-28', repeatDay: 31 })
    t = { ...t, ...nextRepeat(t, new Date(2027, 1, 28, 10)) }
    expect(t.due).toBe('2027-03-31')
    const items = buildSchedule({ ...base, tasks: [t] }, new Date(2027, 2, 20, 12), 14)
    expect(items.find((i) => i.tag === 'task-rent')?.at).toBe(at(2027, 2, 31, 9))
  })

  it('keeps an older monthly task (no repeatDay) on the day it is on now', () => {
    const t = task({ due: '2026-12-15', repeat: 'monthly' })
    expect(nextRepeat(t, new Date(2026, 11, 15, 10))).toEqual({ due: '2027-01-15', repeatDay: 15 })
    expect(nextRepeat(task({ due: '2026-12-15', repeat: 'weekly' }), new Date(2026, 11, 15, 10))).toEqual({ due: '2026-12-22' })
  })
})

describe('buildPrayerSchedule', () => {
  it('keeps last night’s Isha when it comes after midnight', () => {
    const s = { lat: 59.33, lng: 18.07, place: 'Stockholm', method: 'MuslimWorldLeague', madhab: 'shafi' } as const
    const isha = buildPrayerSchedule(s, new Date(2026, 5, 20, 12, 0), 1).find((r) => r.tag === 'prayer-2026-06-20-isha')!
    const again = buildPrayerSchedule(s, new Date(isha.at - 60_000), 1)
    expect(again.filter((r) => r.tag === isha.tag)).toEqual([isha])
    expect(again.map((r) => r.at)).toEqual([...again.map((r) => r.at)].sort((a, b) => a - b))
  })

  it('gives five prayers a day for a set location', () => {
    const items = buildPrayerSchedule({ lat: 24.7136, lng: 46.6753, place: 'Riyadh', method: 'UmmAlQura', madhab: 'shafi' }, new Date(2026, 11, 7, 0, 0), 2)
    expect(items.length).toBe(10)
    expect(items.map((i) => i.title).slice(0, 5)).toEqual(['Time for Fajr', 'Time for Dhuhr', 'Time for Asr', 'Time for Maghrib', 'Time for Isha'])
    expect(items[0].body).toMatch(/ · Riyadh$/)
  })

  it('adds a suhoor reminder in Ramadan', () => {
    // 1 Ramadan 1448 is around 8 February 2027.
    const items = buildPrayerSchedule({ lat: 24.7136, lng: 46.6753, place: 'Riyadh', method: 'UmmAlQura', madhab: 'shafi' }, new Date(2027, 1, 15, 0, 0), 1)
    expect(items[0].title).toBe('Suhoor')
    expect(items[1].at - items[0].at).toBe(45 * 60_000)
    expect(buildPrayerSchedule({ lat: 24.7136, lng: 46.6753, method: 'UmmAlQura', madhab: 'shafi' }, new Date(2026, 11, 7, 0, 0), 1).some((i) => i.title === 'Suhoor')).toBe(false)
  })

  it('is empty without a location', () => {
    expect(buildPrayerSchedule({ method: 'UmmAlQura', madhab: 'shafi' }, now)).toEqual([])
  })
})

describe('fingerprint', () => {
  it('changes when the schedule changes', () => {
    const a = [{ at: 1, title: 'a', body: '', url: '#/', tag: 'x' }]
    expect(fingerprint(a)).toBe(fingerprint([{ ...a[0] }]))
    expect(fingerprint(a)).not.toBe(fingerprint([{ ...a[0], title: 'b' }]))
  })
})
