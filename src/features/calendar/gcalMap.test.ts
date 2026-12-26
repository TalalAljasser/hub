import { describe, expect, it } from 'vitest'
import type { CalEvent } from '../../types'
import { duplicateFeeds, gcalEventId, googleInput, googlePatch, hideDuplicates, mergeCalendars, toCalEvent, type GEvent } from './gcalMap'

const cal = { id: 'me@x.com', color: 'sky' as const, canEdit: true }
const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi).toISOString()

describe('Google events in Hub', () => {
  it('turns a timed event into local date and times', () => {
    const g: GEvent = { id: 'g1', title: 'Gym', allDay: false, start: at(2026, 12, 12, 7), end: at(2026, 12, 12, 8, 30), link: 'https://cal/g1' }
    expect(toCalEvent(g, cal, 5)).toEqual({
      id: gcalEventId('me@x.com', 'g1'),
      title: 'Gym',
      date: '2026-12-12',
      start: '07:00',
      end: '08:30',
      color: 'sky',
      feedId: 'gcal:me@x.com',
      externalId: 'g1',
      externalUrl: 'https://cal/g1',
      createdAt: 5,
      updatedAt: 5,
    })
  })

  it('keeps an evening past midnight as one event, and all-day ends inclusive', () => {
    const late = toCalEvent({ id: 'g2', title: 'Party', allDay: false, start: at(2026, 12, 12, 19), end: at(2026, 12, 13, 1) }, cal, 0)
    expect(late).toMatchObject({ date: '2026-12-12', start: '19:00', end: '01:00', endDate: '2026-12-13' })
    const trip = toCalEvent({ id: 'g3', title: 'Trip', allDay: true, start: '2026-12-20', end: '2026-12-23' }, cal, 0)
    expect(trip).toMatchObject({ date: '2026-12-20', endDate: '2026-12-22' })
    expect(trip?.start).toBeUndefined()
    const day = toCalEvent({ id: 'g4', title: 'Holiday', allDay: true, start: '2026-12-25', end: '2026-12-26' }, cal, 0)
    expect(day?.endDate).toBeUndefined()
  })

  it('names an untitled event in the app’s words', () => {
    const g = (title: string): GEvent => ({ id: 'u', title, allDay: true, start: '2026-12-25', end: '2026-12-26' })
    expect(toCalEvent(g('No title'), cal, 0)?.title).toBe('Untitled')
    expect(toCalEvent(g(''), cal, 0)?.title).toBe('Untitled')
    expect(toCalEvent(g('No title yet'), cal, 0)?.title).toBe('No title yet')
  })

  it('uses the event’s own colour, and marks read-only calendars and invitations', () => {
    expect(toCalEvent({ id: 'g5', title: 'X', allDay: true, start: '2026-12-25', end: '2026-12-26', colorId: '11' }, cal, 0)?.color).toBe('rose')
    expect(toCalEvent({ id: 'g6', title: 'X', allDay: true, start: '2026-12-25', end: '2026-12-26' }, { ...cal, canEdit: false }, 0)?.readOnly).toBe(true)
    expect(toCalEvent({ id: 'g7', title: 'X', allDay: true, start: '2026-12-25', end: '2026-12-26', readOnly: true }, cal, 0)?.readOnly).toBe(true)
    expect(toCalEvent({ id: 'g8', title: 'X', allDay: false, start: 'nonsense', end: '' }, cal, 0)).toBeNull()
  })
})

const ev = (p: Partial<CalEvent>): CalEvent => ({ id: 'e', title: 'Dinner', date: '2026-12-12', color: 'teal', createdAt: 0, updatedAt: 0, ...p })

describe('Hub changes for Google', () => {
  it('sends a new event with its times, zone and repeat', () => {
    expect(googleInput(ev({ start: '19:00', end: '01:00', endDate: '2026-12-13', location: 'Home', repeat: 'weekly' }), 'Europe/London')).toEqual({
      title: 'Dinner',
      allDay: false,
      date: '2026-12-12',
      start: '19:00',
      end: '01:00',
      endDate: '2026-12-13',
      timeZone: 'Europe/London',
      location: 'Home',
      repeat: 'weekly',
      repeatUntil: undefined,
    })
    expect(googleInput(ev({ endDate: '2026-12-14' }), 'Europe/London')).toEqual({ title: 'Dinner', allDay: true, date: '2026-12-12', endDate: '2026-12-14' })
    // A start with no end gets an hour.
    expect(googleInput(ev({ start: '23:30' }), 'UTC')).toMatchObject({ start: '23:30', end: '00:30', endDate: '2026-12-13' })
  })

  it('sends only what changed, and timing as a whole', () => {
    const before = ev({ start: '19:00', end: '20:00', location: 'Home' })
    expect(googlePatch(before, { ...before }, 'UTC')).toBeNull()
    expect(googlePatch(before, { ...before, title: 'Supper' }, 'UTC')).toEqual({ title: 'Supper' })
    expect(googlePatch(before, { ...before, location: undefined }, 'UTC')).toEqual({ location: '' })
    expect(googlePatch(before, { ...before, date: '2026-12-13' }, 'UTC')).toEqual({ allDay: false, date: '2026-12-13', start: '19:00', end: '20:00', endDate: undefined, timeZone: 'UTC' })
  })
})

describe('calendars and duplicates', () => {
  it('keeps your choices and follows Google’s for new calendars', () => {
    const merged = mergeCalendars(
      [{ id: 'a', name: 'Old', hex: '', color: 'sky', canEdit: true, primary: true, on: false }],
      [
        { id: 'a', name: 'Me', hex: '#d50000', canEdit: true, primary: true, selected: true },
        { id: 'b', name: 'Family', hex: '#0b8043', canEdit: true, primary: false, selected: true },
        { id: 'c', name: 'Holidays', hex: '#039be5', canEdit: false, primary: false, selected: false },
      ],
    )
    expect(merged.map((c) => [c.id, c.name, c.on, c.color])).toEqual([
      ['a', 'Me', false, 'rose'],
      ['b', 'Family', true, 'lime'],
      ['c', 'Holidays', false, 'sky'],
    ])
  })

  it('hides calendar-link copies of Google events', () => {
    const google = ev({ id: 'g', title: 'Standup', start: '09:00', feedId: 'gcal:me@x.com' })
    const copy = ev({ id: 'l1', title: 'standup ', start: '09:00', feedId: 'link1' })
    const other = ev({ id: 'l2', title: 'Lecture', start: '11:00', feedId: 'link1' })
    const mine = ev({ id: 'h', title: 'Standup', start: '09:00' })
    expect(hideDuplicates([google, copy, other, mine], new Set()).map((e) => e.id)).toEqual(['g', 'l2', 'h'])
    expect(hideDuplicates([google, copy, other, mine], new Set(['link1'])).map((e) => e.id)).toEqual(['g', 'h'])
  })

  it('spots a calendar link that is the same Google calendar', () => {
    const link = { id: 'l', name: 'Google Calendar', url: 'https://calendar.google.com/calendar/ical/Me%40x.com/private-1/basic.ics', kind: 'events' as const, color: 'violet' as const }
    const other = { ...link, id: 'o', url: 'https://outlook.office365.com/owa/calendar/abc/calendar.ics' }
    expect(duplicateFeeds([link, other], [{ id: 'me@x.com', on: true }]).map((f) => f.id)).toEqual(['l'])
    expect(duplicateFeeds([link, other], [{ id: 'me@x.com', on: false }])).toEqual([])
  })
})
