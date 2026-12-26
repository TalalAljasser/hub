import { describe, expect, it, vi } from 'vitest'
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

describe('a broken event', () => {
  const good = ['BEGIN:VEVENT', 'UID:good', 'SUMMARY:Good', 'DTSTART:20261210T120000', 'END:VEVENT']
  const read = (...bad: string[]) => readCalendar(cal(...good, 'BEGIN:VEVENT', 'UID:bad', 'SUMMARY:Bad', ...bad, 'END:VEVENT'), new Date(2026, 11, 1), new Date(2027, 0, 31))

  it('is left out, and the rest still come in', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(read('DTSTART:garbage').map((o) => o.title)).toEqual(['Good'])
    expect(read('DTSTART:garbage', 'RRULE:FREQ=DAILY;COUNT=2').map((o) => o.title)).toEqual(['Good'])
    expect(read('DTSTART:20261211T120000', 'RECURRENCE-ID:garbage').map((o) => o.title)).toEqual(['Good'])
    vi.restoreAllMocks()
  })

  it('doesn’t let one series’ moved date replace another’s', () => {
    const series = (uid: string) => ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${uid}`, 'DTSTART:20261207T120000', 'RRULE:FREQ=WEEKLY;COUNT=2', 'END:VEVENT']
    const moved = ['BEGIN:VEVENT', 'UID:a', 'SUMMARY:a moved', 'RECURRENCE-ID:20261214T120000', 'DTSTART:20261215T120000', 'END:VEVENT']
    const occ = readCalendar(cal(...series('a'), ...series('b'), ...moved), new Date(2026, 11, 1), new Date(2027, 0, 31))
    expect(occ.map((o) => o.title).sort()).toEqual(['a', 'a moved', 'b', 'b'])
  })

  it('gives a plain message when the whole file can’t be read', () => {
    expect(() => readCalendar('not a calendar', new Date(2026, 11, 1), new Date(2027, 0, 31))).toThrow('Couldn’t read that calendar.')
  })
})
