import { describe, expect, it } from 'vitest'
import { readCalendar } from './icalRead'

const cal = (...events: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:x', ...events, 'END:VCALENDAR'].join('\r\n')
const event = (...lines: string[]) => ['BEGIN:VEVENT', 'DTSTAMP:20261201T000000Z', ...lines, 'END:VEVENT'].join('\r\n')
const read = (text: string) => readCalendar(text, new Date(2026, 11, 1), new Date(2026, 11, 31)).map((o) => o.title)

describe('readCalendar', () => {
  it('leaves out cancelled events', () => {
    const on = event('UID:a', 'SUMMARY:On', 'DTSTART:20261210T100000Z', 'DTEND:20261210T110000Z')
    const off = event('UID:b', 'SUMMARY:Off', 'STATUS:CANCELLED', 'DTSTART:20261211T100000Z', 'DTEND:20261211T110000Z')
    expect(read(cal(on, off))).toEqual(['On'])
  })
  it('keeps a moved occurrence whose series isn’t in the file', () => {
    const moved = event('UID:c', 'SUMMARY:Moved', 'RECURRENCE-ID:20261214T100000Z', 'DTSTART:20261215T100000Z', 'DTEND:20261215T110000Z')
    expect(read(cal(moved))).toEqual(['Moved'])
  })
})
