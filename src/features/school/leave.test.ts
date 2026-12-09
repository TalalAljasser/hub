import { describe, expect, it } from 'vitest'
import type { CalEvent, Course, Exam } from '../../types'
import { directionsUrl, isAppleDevice, isPlace, leaveByOn, leaveReminders, travelFor, untilLabel } from './leave'

const day = '2026-12-07' // a Monday
const at = (h: number, m = 0, d = 7) => new Date(2026, 11, d, h, m).getTime()

const ev = (over: Partial<CalEvent>): CalEvent => ({ id: 'e1', title: 'Lunch', date: day, start: '13:00', end: '14:00', color: 'teal', createdAt: 0, updatedAt: 0, ...over })
const exam = (over: Partial<Exam>): Exam => ({ id: 'x1', title: 'Final', date: day, time: '09:30', room: 'Main Hall', createdAt: 0, updatedAt: 0, ...over })
const course = (over: Partial<Course>): Course => ({ id: 'c1', name: 'Calculus', color: 'teal', archived: 0, createdAt: 0, updatedAt: 0, ...over })

describe('isPlace', () => {
  it('skips online meetings and links', () => {
    expect(isPlace('Room B12')).toBe(true)
    expect(isPlace('Café Nero, High Street')).toBe(true)
    for (const l of ['Microsoft Teams Meeting', 'Zoom', 'https://example.com/x', 'Online', '  ', undefined]) expect(isPlace(l), String(l)).toBe(false)
  })
})

describe('travelFor', () => {
  it('uses the course’s own time, else the default', () => {
    const courses = new Map([['c1', { travelMinutes: 35 }], ['c2', {}]])
    expect(travelFor('c1', courses, 20)).toBe(35)
    expect(travelFor('c2', courses, 20)).toBe(20)
    expect(travelFor(undefined, courses, 20)).toBe(20)
    expect(travelFor('c1', new Map([['c1', { travelMinutes: 0 }]]), 20)).toBe(0)
  })
})

describe('leaveByOn', () => {
  it('works out when to leave for events, classes and exams with a place', () => {
    const events = [
      ev({ location: 'Pizza Place' }),
      ev({ id: 'cls', title: 'MATH101 · Calculus', start: '10:00', end: '11:00', courseId: 'c1', location: 'Room B12', date: '2026-11-30', repeat: 'weekly' }),
      ev({ id: 'online', start: '15:00', location: 'Zoom' }),
      ev({ id: 'noplace', start: '16:00' }),
      ev({ id: 'allday', start: undefined, end: undefined, location: 'Somewhere' }),
    ]
    const items = leaveByOn(day, { events, exams: [exam({ courseId: 'c1' })], courses: [course({ travelMinutes: 30 })] }, 20)
    expect(items.map((i) => [i.kind, i.id, i.travel, i.leaveAt])).toEqual([
      ['exam', 'x1', 30, at(9, 0)],
      ['class', 'cls', 30, at(9, 30)],
      ['event', 'e1', 20, at(12, 40)],
    ])
  })

  it('skips something right after something else at the same place', () => {
    const events = [
      ev({ id: 'a', start: '09:00', end: '10:00', location: 'Room B12' }),
      ev({ id: 'b', start: '10:00', end: '11:00', location: 'room b12' }),
      ev({ id: 'c', start: '11:00', end: '12:00', location: 'Library' }),
      ev({ id: 'd', start: '18:00', end: '19:00', location: 'Room B12' }),
    ]
    const ids = leaveByOn(day, { events, exams: [], courses: [] }, 15).map((i) => i.id)
    expect(ids).toEqual(['a', 'c', 'd'])
  })

  it('has nothing when travel time is zero or nothing is timed', () => {
    expect(leaveByOn(day, { events: [ev({ location: 'Gym' })], exams: [], courses: [] }, 0)).toEqual([])
    expect(leaveByOn(day, { events: [], exams: [exam({ time: undefined })], courses: [] }, 20)).toEqual([])
  })
})

describe('leaveReminders', () => {
  it('reminds at the leave time, from now on, across days', () => {
    const events = [ev({ location: 'Gym', repeat: 'daily' })]
    const now = new Date(2026, 11, 7, 12, 50)
    const items = leaveReminders({ events, exams: [], courses: [] }, 20, now, 3)
    // Today's 12:40 has passed; tomorrow's and the day after's remain.
    expect(items.map((r) => r.at)).toEqual([at(12, 40, 8), at(12, 40, 9)])
    expect(items[0]).toMatchObject({ title: 'Time to leave: Lunch', url: '#/calendar?d=2026-12-08', tag: 'leave:event:e1:2026-12-08' })
    expect(items[0].body).toContain('Gym (20 min away)')
  })

  it('opens School for classes and exams', () => {
    const now = new Date(2026, 11, 7, 7, 0)
    const items = leaveReminders({ events: [], exams: [exam({})], courses: [] }, 20, now, 1)
    expect(items).toHaveLength(1)
    expect(items[0].url).toBe('#/school?tab=exams')
  })
})

describe('directions', () => {
  it('opens Apple Maps on Apple devices and Google Maps elsewhere', () => {
    expect(isAppleDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(true)
    expect(isAppleDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe(true)
    expect(isAppleDevice('Mozilla/5.0 (Linux; Android 14)')).toBe(false)
    expect(directionsUrl('Main Hall', { apple: true, city: 'Leeds' })).toBe('https://maps.apple.com/?q=Main%20Hall%2C%20Leeds')
    expect(directionsUrl('1 High St, Leeds', { apple: false, city: 'leeds' })).toBe('https://www.google.com/maps/search/?api=1&query=1%20High%20St%2C%20Leeds')
    expect(directionsUrl('Room 2', { apple: false })).toBe('https://www.google.com/maps/search/?api=1&query=Room%202')
  })
})

describe('untilLabel', () => {
  it('reads naturally', () => {
    const now = at(9)
    expect(untilLabel(at(9, 25), now)).toBe('in 25 min')
    expect(untilLabel(at(10, 5), now)).toBe('in 1 h 5 min')
    expect(untilLabel(at(11), now)).toBe('in 2 h')
    expect(untilLabel(now, now)).toBe('now')
    expect(untilLabel(at(8, 55), now)).toBe('5 min ago')
  })
})
