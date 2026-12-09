import { describe, expect, it } from 'vitest'
import { formatTime } from '../../lib/dates'
import type { CalEvent, Course } from '../../types'
import {
  classTitle,
  examCountdown,
  isOver,
  nextDateOnWeekday,
  nowAndNext,
  planClassEvents,
  sessionSummary,
  sessionsFromEvents,
  splitExams,
} from './schedule'

// Monday 7 December 2026, 10:30 local time
const now = new Date(2026, 11, 7, 10, 30)
const today = '2026-12-07'

const course = (over: Partial<Course> = {}): Course => ({
  id: 'c1',
  name: 'Calculus',
  code: 'MATH 101',
  color: 'violet',
  room: 'B12',
  archived: 0,
  createdAt: 0,
  updatedAt: 0,
  ...over,
})

const event = (over: Partial<CalEvent>): CalEvent => ({
  id: over.id ?? 'e',
  title: 'Class',
  date: today,
  color: 'sky',
  repeat: 'weekly',
  courseId: 'c1',
  createdAt: 0,
  updatedAt: 0,
  ...over,
})

describe('nextDateOnWeekday', () => {
  it('finds the next matching day, today included', () => {
    expect(nextDateOnWeekday(today, 1)).toBe('2026-12-07') // Monday: today
    expect(nextDateOnWeekday(today, 2)).toBe('2026-12-08')
    expect(nextDateOnWeekday(today, 0)).toBe('2026-12-13') // Sunday
    expect(nextDateOnWeekday('2026-12-31', 5)).toBe('2027-01-01')
  })
})

describe('classTitle', () => {
  it('adds the code when there is one', () => {
    expect(classTitle({ name: 'Calculus', code: 'MATH 101' })).toBe('MATH 101 · Calculus')
    expect(classTitle({ name: ' Physics ', code: ' ' })).toBe('Physics')
  })
})

describe('planClassEvents', () => {
  let n = 0
  const opts = { today, now: 1000, makeId: () => `new${++n}` }

  it('makes one weekly event per class time', () => {
    n = 0
    const { put, remove } = planClassEvents(
      course(),
      [
        { day: 0, start: '09:00', end: '10:30', room: '' },
        { day: 2, start: '13:00', end: '12:00', room: 'Lab 3' },
      ],
      [],
      { ...opts, until: '2027-01-20' },
    )
    expect(remove).toEqual([])
    expect(put).toEqual([
      {
        id: 'new1',
        title: 'MATH 101 · Calculus',
        date: '2026-12-13',
        start: '09:00',
        end: '10:30',
        location: 'B12',
        color: 'violet',
        repeat: 'weekly',
        repeatUntil: '2027-01-20',
        courseId: 'c1',
        createdAt: 1000,
        updatedAt: 1000,
      },
      expect.objectContaining({ id: 'new2', date: '2026-12-08', start: '13:00', end: '14:00', location: 'Lab 3' }),
    ])
  })

  it('updates kept events, moves changed weekdays and removes dropped ones', () => {
    const existing = [
      event({ id: 'a', date: '2026-11-02', start: '09:00', end: '10:00', notes: 'bring calculator', createdAt: 5 }), // a Monday
      event({ id: 'b', date: '2026-11-03', start: '09:00', end: '10:00' }), // a Tuesday
      event({ id: 'c', date: '2026-11-04', start: '09:00', end: '10:00' }),
    ]
    const { put, remove } = planClassEvents(
      course({ name: 'Calc I', color: 'rose', code: undefined }),
      [
        { eventId: 'a', day: 1, start: '08:00', end: '09:00', room: '' },
        { eventId: 'b', day: 4, start: '09:00', end: '10:00', room: '' },
      ],
      existing,
      opts,
    )
    expect(remove).toEqual(['c'])
    expect(put[0]).toMatchObject({ id: 'a', date: '2026-11-02', start: '08:00', title: 'Calc I', color: 'rose', notes: 'bring calculator', createdAt: 5 })
    expect(put[1]).toMatchObject({ id: 'b', date: '2026-12-10' }) // moved to Thursday
    expect(put[1]).not.toHaveProperty('repeatUntil')
  })

  it('archived courses have no classes', () => {
    const { put, remove } = planClassEvents(course({ archived: 1 }), [{ eventId: 'a', day: 1, start: '08:00', end: '09:00', room: '' }], [event({ id: 'a' })], opts)
    expect(put).toEqual([])
    expect(remove).toEqual(['a'])
  })
})

describe('sessionsFromEvents', () => {
  it('reads class times back, keeping only rooms that differ from the course', () => {
    const s = sessionsFromEvents(
      [
        event({ id: 'b', date: '2026-12-08', start: '13:00', end: '14:00', location: 'Lab 3' }),
        event({ id: 'a', date: '2026-12-13', start: '09:00', end: '10:30', location: 'B12' }),
      ],
      { room: 'B12' },
    )
    expect(s).toEqual([
      { eventId: 'a', day: 0, start: '09:00', end: '10:30', room: '' },
      { eventId: 'b', day: 2, start: '13:00', end: '14:00', room: 'Lab 3' },
    ])
  })
})

describe('sessionSummary', () => {
  it('groups days that share a start time', () => {
    const s = sessionSummary([
      event({ id: 'a', date: '2026-12-10', start: '13:00' }), // Thu
      event({ id: 'b', date: '2026-12-08', start: '10:00' }), // Tue
      event({ id: 'c', date: '2026-12-13', start: '10:00' }), // Sun
    ])
    expect(s).toBe(`Sun, Tue ${formatTime('10:00')} · Thu ${formatTime('13:00')}`)
    expect(sessionSummary([])).toBe('')
  })
})

describe('nowAndNext', () => {
  const events = [
    event({ id: 'live', date: '2026-11-30', start: '10:00', end: '11:00' }), // Mondays
    event({ id: 'later', date: '2026-11-30', start: '13:00', end: '14:00' }),
    event({ id: 'tue', date: '2026-12-01', start: '08:00', end: '09:00' }),
  ]

  it('finds the class on now and the next one today', () => {
    const r = nowAndNext(events, now)
    expect(r.current).toMatchObject({ key: today, ev: { id: 'live' } })
    expect(r.next).toMatchObject({ key: today, ev: { id: 'later' } })
  })

  it('looks ahead to later days', () => {
    const r = nowAndNext(events, new Date(2026, 11, 7, 15, 0))
    expect(r.current).toBeUndefined()
    expect(r.next).toMatchObject({ key: '2026-12-08', ev: { id: 'tue' } })
  })

  it('returns nothing without classes', () => {
    expect(nowAndNext([], now)).toEqual({ current: undefined, next: undefined })
  })

  it('keeps one that runs past midnight on until it ends', () => {
    const late = event({ id: 'late', date: '2026-12-06', start: '22:00', end: '01:00', endDate: '2026-12-07' })
    expect(nowAndNext([late], new Date(2026, 11, 6, 23, 0)).current).toMatchObject({ key: '2026-12-06', ev: { id: 'late' } })
    expect(nowAndNext([late], new Date(2026, 11, 7, 0, 30)).current).toMatchObject({ key: '2026-12-06', ev: { id: 'late' } })
    expect(nowAndNext([late], new Date(2026, 11, 7, 1, 30)).current).toBeUndefined()
  })
})

describe('isOver', () => {
  it('compares with the end time today', () => {
    expect(isOver(event({ start: '08:00', end: '09:00' }), today, now)).toBe(true)
    expect(isOver(event({ start: '10:00', end: '11:00' }), today, now)).toBe(false)
    expect(isOver(event({ start: '08:00', end: '09:00' }), '2026-12-06', now)).toBe(true)
    expect(isOver(event({ start: '08:00', end: '09:00' }), '2026-12-08', now)).toBe(false)
  })

  it('waits for one past midnight to end the next day', () => {
    const late = event({ start: '22:00', end: '11:00', endDate: today })
    expect(isOver(late, '2026-12-06', now)).toBe(false)
    expect(isOver(late, '2026-12-06', new Date(2026, 11, 7, 11, 0))).toBe(true)
  })
})

describe('examCountdown', () => {
  it('labels and colours by how soon', () => {
    expect(examCountdown({ date: today }, now)).toEqual({ label: 'today', urgency: 'now' })
    expect(examCountdown({ date: '2026-12-08', time: '09:00' }, now)).toEqual({ label: `tomorrow ${formatTime('09:00')}`, urgency: 'now' })
    expect(examCountdown({ date: '2026-12-10' }, now)).toEqual({ label: 'in 3 days', urgency: 'soon' })
    expect(examCountdown({ date: '2026-12-12' }, now)).toEqual({ label: 'in 5 days', urgency: 'week' })
    expect(examCountdown({ date: '2026-12-17' }, now)).toEqual({ label: 'in 10 days', urgency: 'later' })
    expect(examCountdown({ date: '2026-12-28' }, now)).toEqual({ label: 'in 3 weeks', urgency: 'later' })
    expect(examCountdown({ date: '2027-03-07' }, now)).toEqual({ label: 'in 3 months', urgency: 'later' })
    expect(examCountdown({ date: '2026-12-04' }, now)).toEqual({ label: '3 days ago', urgency: 'past' })
  })
})

describe('splitExams', () => {
  it('sorts upcoming soonest first and past most recent first', () => {
    const exams = [
      { id: '1', date: '2026-12-20' },
      { id: '2', date: today, time: '14:00' },
      { id: '3', date: today, time: '09:00' },
      { id: '4', date: '2026-11-01' },
      { id: '5', date: '2026-12-01' },
      { id: '6', date: today },
    ]
    const { upcoming, past } = splitExams(exams, today)
    expect(upcoming.map((e) => e.id)).toEqual(['3', '2', '6', '1'])
    expect(past.map((e) => e.id)).toEqual(['5', '4'])
  })
})
