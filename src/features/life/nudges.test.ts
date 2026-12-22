import { describe, expect, it } from 'vitest'
import { cadenceWords, dueWords, getInTouch, nudgeReminders, sinceWords, telNumber, touchState, whatsappNumber } from './nudges'

const p = (name: string, contactEvery?: number, lastContact?: string) => ({ name, contactEvery, lastContact })

describe('touchState', () => {
  it('ignores people without a rhythm', () => {
    expect(touchState(p('Ali'), '2026-12-09')).toBeNull()
    expect(touchState(p('Ali', 0), '2026-12-09')).toBeNull()
  })

  it('works out when they are due', () => {
    expect(touchState(p('Mum', 7, '2026-12-01'), '2026-12-09')).toMatchObject({ due: '2026-12-08', overdue: 1, since: 8 })
    expect(touchState(p('Sara', 14, '2026-12-05'), '2026-12-09')).toMatchObject({ due: '2026-12-19', overdue: -10, since: 4 })
  })

  it('counts someone never logged as due today', () => {
    expect(touchState(p('Omar', 30), '2026-12-09')).toEqual({ person: p('Omar', 30), due: '2026-12-09', overdue: 0 })
  })

  it('treats a last-contact date in the future as today', () => {
    expect(touchState(p('Mum', 7, '2027-01-01'), '2026-12-09')).toMatchObject({ due: '2026-12-16', since: 0 })
  })
})

describe('getInTouch', () => {
  it('sorts the most overdue first', () => {
    const list = getInTouch([p('Sara', 14, '2026-12-05'), p('Mum', 7, '2026-12-01'), p('Dad', 7, '2026-11-20'), p('Zed')], '2026-12-09')
    expect(list.map((s) => s.person.name)).toEqual(['Dad', 'Mum', 'Sara'])
  })
})

describe('words', () => {
  it('describes due dates and the last call', () => {
    expect(dueWords(0)).toBe('Due today')
    expect(dueWords(3)).toBe('3 days overdue')
    expect(dueWords(21)).toBe('3 weeks overdue')
    expect(dueWords(-1)).toBe('Tomorrow')
    expect(dueWords(-5)).toBe('in 5 days')
    expect(sinceWords(undefined)).toBe('Not logged yet')
    expect(sinceWords(0)).toBe('Talked today')
    expect(sinceWords(9)).toBe('Last: 9 days ago')
    expect(cadenceWords(7)).toBe('every week')
    expect(cadenceWords(21)).toBe('every 3 weeks')
    expect(cadenceWords(10)).toBe('every 10 days')
  })
})

describe('nudgeReminders', () => {
  const now = new Date(2026, 11, 9, 9, 0)

  it('bundles everyone due on a day into one nudge', () => {
    const list = nudgeReminders([p('Mum Smith', 7, '2026-12-02'), p('Sara', 7, '2026-12-02'), p('Dad', 14, '2026-12-01')], now, 14, '18:00')
    // Mum and Sara are due today (and again a week later); Dad on the 15th (and the 22nd).
    expect(list.map((r) => r.tag)).toEqual(['nudge:2026-12-09', 'nudge:2026-12-15', 'nudge:2026-12-16', 'nudge:2026-12-22'])
    expect(list[0].title).toBe('Get in touch with Mum and Sara')
    expect(new Date(list[0].at).getHours()).toBe(18)
    expect(list[1].title).toBe('Get in touch with Dad')
    expect(list[1].body).toMatch(/every 2 weeks/)
  })

  it('repeats weekly while overdue, not every day', () => {
    const list = nudgeReminders([p('Mum', 7, '2026-11-25')], now, 14, '18:00')
    // Due on 2 Dec: nudged again on 9 Dec and 16 Dec.
    expect(list.map((r) => r.tag)).toEqual(['nudge:2026-12-09', 'nudge:2026-12-16'])
  })

  it('skips a time already passed and bad times', () => {
    const late = new Date(2026, 11, 9, 19, 0)
    expect(nudgeReminders([p('Mum', 7, '2026-12-02')], late, 3, '18:00')).toEqual([])
    expect(nudgeReminders([p('Mum', 7, '2026-12-02')], now, 3, '')).toEqual([])
  })

  it('names the first three then counts the rest', () => {
    const list = nudgeReminders([p('A', 7), p('B', 7), p('C', 7), p('D', 7), p('E', 7)], now, 1, '18:00')
    expect(list[0].title).toBe('Get in touch with A, B, C and 2 more')
  })
})

describe('phone links', () => {
  it('cleans numbers for tel: links', () => {
    expect(telNumber('+44 7700 900123')).toBe('+447700900123')
    expect(telNumber('07700 900 123')).toBe('07700900123')
  })

  it('makes international numbers for WhatsApp', () => {
    expect(whatsappNumber('+44 7700 900123', 'GB')).toBe('447700900123')
    expect(whatsappNumber('0044 7700 900123', 'SA')).toBe('447700900123')
    expect(whatsappNumber('07700 900123', 'GB')).toBe('447700900123')
    expect(whatsappNumber('050 123 4567', 'SA')).toBe('966501234567')
    expect(whatsappNumber('(555) 123-4567', 'US')).toBe('15551234567')
    expect(whatsappNumber('1 555 123 4567', 'US')).toBe('15551234567')
  })

  it('gives up when the country is unknown or the number is too short', () => {
    expect(whatsappNumber('07700 900123', '')).toBeNull()
    expect(whatsappNumber('123', 'GB')).toBeNull()
  })
})

describe('someone never logged', () => {
  it('is nudged weekly from the day they were added, not daily', () => {
    const sam = { ...p('Sam', 7), createdAt: new Date(2026, 11, 7, 10).getTime() }
    const tags = (d: number) => nudgeReminders([sam], new Date(2026, 11, d, 9), 7, '18:00').map((r) => r.tag)
    expect(tags(8)).toEqual(['nudge:2026-12-14'])
    expect(tags(9)).toEqual(['nudge:2026-12-14'])
  })
})
