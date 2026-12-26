import { describe, expect, it } from 'vitest'
import { forTasks, googleCalendarIdFromUrl, guessKind, guessName, toEvents, toTasks, type Feed } from './feeds'
import { readCalendar } from './icalRead'

const moodle = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Moodle Pty Ltd//NONSGML Moodle Version 2024100700//EN
BEGIN:VEVENT
UID:4821@moodle.example.edu
SUMMARY:Essay 2 is due
DTSTAMP:20261201T120000Z
DTSTART:20261210T205900Z
DTEND:20261210T205900Z
CATEGORIES:ENG102
END:VEVENT
END:VCALENDAR`

const outlook = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VTIMEZONE
TZID:Arab Standard Time
BEGIN:STANDARD
DTSTART:16010101T000000
TZOFFSETFROM:+0300
TZOFFSETTO:+0300
END:STANDARD
END:VTIMEZONE
BEGIN:VEVENT
UID:weekly-1
SUMMARY:Calculus lecture
LOCATION:Hall 3
DTSTART;TZID=Arab Standard Time:20261207T100000
DTEND;TZID=Arab Standard Time:20261207T113000
RRULE:FREQ=WEEKLY;COUNT=3
END:VEVENT
BEGIN:VEVENT
UID:weekly-1
RECURRENCE-ID;TZID=Arab Standard Time:20261214T100000
SUMMARY:Calculus lecture (moved)
DTSTART;TZID=Arab Standard Time:20261214T120000
DTEND;TZID=Arab Standard Time:20261214T133000
END:VEVENT
BEGIN:VEVENT
UID:trip
SUMMARY:Trip
DTSTART;VALUE=DATE:20261220
DTEND;VALUE=DATE:20261223
END:VEVENT
END:VCALENDAR`

const feed = (kind: Feed['kind']): Feed => ({ id: 'f1', name: 'Test', url: 'https://x', kind, color: 'violet' })
const from = new Date(2026, 11, 1)
const to = new Date(2027, 0, 31)

describe('calendar links', () => {
  it('guesses Moodle links as tasks', () => {
    expect(guessKind('https://moodle.uni.edu/calendar/export_execute.php?userid=1&authtoken=x&preset_what=all')).toBe('tasks')
    expect(guessKind('https://outlook.office365.com/owa/calendar/abc/calendar.ics')).toBe('events')
    expect(guessName('webcal://outlook.office365.com/owa/calendar/abc/calendar.ics')).toBe('Outlook')
    expect(guessName('https://moodle.uni.edu/calendar/export_execute.php?preset_what=all')).toBe('Moodle')
    expect(guessName('https://learn.example.edu/calendar/export_execute.php?preset_what=all')).toBe('Course deadlines')
  })

  it('turns a Moodle deadline into a task', () => {
    const occ = readCalendar(moodle, from, to)
    const [t] = toTasks(feed('tasks'), occ, 0)
    expect(t.title).toBe('Essay 2')
    expect(occ[0].categories).toBe('ENG102')
    const due = new Date(Date.UTC(2026, 11, 10, 20, 59))
    expect(t.due).toBe(`${due.getFullYear()}-12-${String(due.getDate()).padStart(2, '0')}`)
    expect(t.id).toBe(toTasks(feed('tasks'), readCalendar(moodle, from, to), 5)[0].id)
  })

  it('expands repeating events, with moved occurrences and all-day trips', () => {
    const occ = readCalendar(outlook, from, to)
    expect(occ.map((o) => o.title)).toEqual(['Calculus lecture', 'Calculus lecture (moved)', 'Trip', 'Calculus lecture'])
    expect(occ[0].start.toISOString()).toBe('2026-12-07T07:00:00.000Z')
    expect(occ[1].start.toISOString()).toBe('2026-12-14T09:00:00.000Z')
    const evs = toEvents(feed('events'), occ, 0)
    expect(evs[2]).toMatchObject({ date: '2026-12-20', start: undefined, title: 'Trip', endDate: '2026-12-22' })
    expect(evs[0].location).toBe('Hall 3')
    expect(new Set(evs.map((e) => e.id)).size).toBe(4)
  })
})

describe('repeating events as tasks', () => {
  it('keeps every single deadline and only the next of each series', () => {
    const occ = forTasks(readCalendar(outlook, from, to), '2026-12-10')
    expect(occ.map((o) => o.title)).toEqual(['Calculus lecture (moved)', 'Trip'])
    const tasks = toTasks(feed('tasks'), occ, 0)
    expect(tasks.map((t) => t.due)).toEqual(['2026-12-14', '2026-12-20'])
    // A moved occurrence keeps its task.
    const unmoved = outlook.replace('DTSTART;TZID=Arab Standard Time:20261214T120000', 'DTSTART;TZID=Arab Standard Time:20261215T120000')
    expect(toTasks(feed('tasks'), forTasks(readCalendar(unmoved, from, to), '2026-12-10'), 0)[0].id).toBe(tasks[0].id)
  })
})

describe('calendar links: older series and odd all-day ends', () => {
  const cal = (body: string) => `BEGIN:VCALENDAR\nVERSION:2.0\n${body}\nEND:VCALENDAR`

  it('still shows a daily series that started years ago', () => {
    const text = cal(`BEGIN:VEVENT
UID:standup
SUMMARY:Standup
DTSTART:20200106T090000Z
DTEND:20200106T091500Z
RRULE:FREQ=DAILY
END:VEVENT`)
    const occ = readCalendar(text, new Date(Date.UTC(2026, 11, 1)), new Date(Date.UTC(2026, 11, 3)))
    expect(occ.map((o) => o.start.toISOString())).toEqual(['2026-12-01T09:00:00.000Z', '2026-12-02T09:00:00.000Z'])
  })

  it('reads an all-day event whose end equals its start as one day', () => {
    const text = cal(`BEGIN:VEVENT
UID:holiday
SUMMARY:Holiday
DTSTART;VALUE=DATE:20261225
DTEND;VALUE=DATE:20261225
END:VEVENT`)
    const [ev] = toEvents(feed('events'), readCalendar(text, from, to), 0)
    expect(ev).toMatchObject({ title: 'Holiday', date: '2026-12-25', start: undefined })
  })
})

describe('calendar links: events over several days', () => {
  const cal = (body: string) => `BEGIN:VCALENDAR\nVERSION:2.0\n${body}\nEND:VCALENDAR`

  it('keeps an evening that runs past midnight as one event ending the next day', () => {
    const text = cal(`BEGIN:VEVENT
UID:party
SUMMARY:Party
DTSTART:20261212T190000
DTEND:20261213T010000
END:VEVENT`)
    const [ev] = toEvents(feed('events'), readCalendar(text, from, to), 0)
    expect(ev).toMatchObject({ title: 'Party', date: '2026-12-12', start: '19:00', end: '01:00', endDate: '2026-12-13' })
  })

  it('leaves one-day events without an end date', () => {
    const text = cal(`BEGIN:VEVENT
UID:lunch
SUMMARY:Lunch
DTSTART:20261212T120000
DTEND:20261212T130000
END:VEVENT`)
    const [ev] = toEvents(feed('events'), readCalendar(text, from, to), 0)
    expect(ev).toMatchObject({ start: '12:00', end: '13:00' })
    expect('endDate' in ev).toBe(false)
  })
})

describe('Google Calendar links', () => {
  it('reads the calendar id from a Google link', () => {
    expect(googleCalendarIdFromUrl('https://calendar.google.com/calendar/ical/jo.bloggs%40gmail.com/private-abc123/basic.ics')).toBe('jo.bloggs@gmail.com')
    expect(googleCalendarIdFromUrl('webcal://calendar.google.com/calendar/ical/abc%40group.calendar.google.com/public/basic.ics')).toBe('abc@group.calendar.google.com')
    expect(googleCalendarIdFromUrl('https://outlook.office365.com/owa/calendar/abc/calendar.ics')).toBeNull()
  })
})
