import { describe, expect, it } from 'vitest'
import type { CalEvent, Task } from '../types'
import { buildPrayerSchedule, buildSchedule, fingerprint } from './reminders'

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

describe('buildPrayerSchedule', () => {
  it('gives five prayers a day for a set location', () => {
    const items = buildPrayerSchedule({ lat: 24.7136, lng: 46.6753, place: 'Riyadh', method: 'UmmAlQura', madhab: 'shafi' }, new Date(2026, 11, 7, 0, 0), 2)
    expect(items.length).toBe(10)
    expect(items.map((i) => i.title).slice(0, 5)).toEqual(['Time for Fajr', 'Time for Dhuhr', 'Time for Asr', 'Time for Maghrib', 'Time for Isha'])
    expect(items[0].body).toMatch(/ · Riyadh$/)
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
