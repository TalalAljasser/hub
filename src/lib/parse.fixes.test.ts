import { beforeAll, describe, expect, it, vi } from 'vitest'
import { extractTags, parseEvent, parseTask } from './parse'

const NOW = new Date(2026, 11, 26, 10, 0) // Saturday

/** The parser as a phone set to `language` gets it (which of 3/4 is the month depends on it). */
async function parserFor(language: string) {
  vi.resetModules()
  vi.stubGlobal('navigator', { language, languages: [language] })
  const mod = await import('./parse')
  vi.unstubAllGlobals()
  return mod
}

describe('a length isn’t a time', () => {
  it.each(['study for 2 hours', '5 days a week gym', 'half an hour walk', '1h 30m yoga', '2 hours and 30 minutes study', '3 weeks holiday plan', 'take a few days off', 'walk one hour a day', '90 min workout'])('keeps "%s" whole', (s) => {
    expect(parseTask(s, NOW)).toMatchObject({ title: s, due: undefined, dueTime: undefined })
  })
  it('reads the date or time after it', () => {
    expect(parseTask('study 2 hours tomorrow', NOW)).toMatchObject({ title: 'study 2 hours', due: '2026-12-27', dueTime: undefined })
    expect(parseTask('walk 20 mins at 6pm', NOW)).toMatchObject({ title: 'walk 20 mins', due: '2026-12-26', dueTime: '18:00' })
    expect(parseTask('practice piano 30 minutes daily', NOW)).toMatchObject({ title: 'practice piano 30 minutes', due: '2026-12-26', dueTime: undefined, repeat: 'daily' })
    expect(parseEvent('practice 1 hour every day', NOW)).toMatchObject({ title: 'practice 1 hour', start: undefined, repeat: 'daily' })
  })
})

describe('words like morning and now aren’t dates', () => {
  it.each(['Morning workout', 'buy night cream', 'evening prayer', 'weekend groceries', 'clean the now playing list', 'the night before exam', 'gym at night', 'last night notes', 'do it right now', 'afternoon tea with mum'])('keeps "%s" whole', (s) => {
    expect(parseTask(s, NOW)).toMatchObject({ title: s, due: undefined, dueTime: undefined })
  })
  it('leaves "every night" on the event', () => {
    expect(parseEvent('gym every night', NOW)).toMatchObject({ title: 'gym every night', hasDate: false, start: undefined })
  })
})

describe('fractions and 24/7 aren’t dates', () => {
  it.each(['buy 1/2 kg meat', 'order 24/7 support', 'fix 9/11 doc', 'exam 3/4', 'add 1/2 to 3/4 cup flour', 'buy 5/16 inch bolts', 'order 24/7 support line'])('keeps "%s" whole', (s) => {
    expect(parseTask(s, NOW)).toMatchObject({ title: s, due: undefined })
  })
  it('reads the date after a fraction', () => {
    expect(parseTask('buy 1/2 kg meat tomorrow', NOW)).toMatchObject({ title: 'buy 1/2 kg meat', due: '2026-12-27' })
  })

  describe('month first (US)', () => {
    let us: Awaited<ReturnType<typeof parserFor>>
    beforeAll(async () => void (us = await parserFor('en-US')))
    it('reads them as dates where the words say so', () => {
      expect(us.parseTask('dentist on 1/5', NOW)).toMatchObject({ title: 'dentist', due: '2027-01-05' })
      expect(us.parseTask('report by 12/31', NOW)).toMatchObject({ title: 'report', due: '2026-12-31' })
      expect(us.parseTask('party 12/28', NOW)).toMatchObject({ title: 'party', due: '2026-12-28' })
      expect(us.parseTask('visa due 3/4/2027', NOW)).toMatchObject({ title: 'visa', due: '2027-03-04' })
      expect(us.parseTask('dentist 1/5 3pm', NOW)).toMatchObject({ title: 'dentist', due: '2027-01-05', dueTime: '15:00' })
      expect(us.parseTask('exam mon 3/4', NOW).due).toBe('2027-03-04')
      expect(us.parseTask('اجتماع يوم ٣/٤', NOW).due).toBe('2027-03-04')
      expect(us.parseEvent('camp from 1/5 to 1/7', NOW)).toMatchObject({ title: 'camp', date: '2027-01-05', endDate: '2027-01-07' })
    })
  })

  describe('day first (UK)', () => {
    let gb: Awaited<ReturnType<typeof parserFor>>
    beforeAll(async () => void (gb = await parserFor('en-GB')))
    it('reads the day before the month', () => {
      expect(gb.parseTask('exam on 3/4', NOW)).toMatchObject({ title: 'exam', due: '2027-04-03' })
      expect(gb.parseTask('visa due 3/4/2027', NOW)).toMatchObject({ title: 'visa', due: '2027-04-03' })
      expect(gb.parseTask('visa 3.4.2027', NOW).due).toBe('2027-04-03')
      expect(gb.parseTask('rent on 25/12', NOW).due).toBe('2027-12-25')
      expect(gb.parseTask('iso 2027/3/4', NOW).due).toBe('2027-03-04')
      expect(gb.parseEvent('camp from 1/5 to 3/6', NOW)).toMatchObject({ date: '2027-05-01', endDate: '2027-06-03' })
    })
    it('reads one that can only be a day and month without any other word', () => {
      expect(gb.parseTask('deadline 15/1', NOW)).toMatchObject({ title: 'deadline', due: '2027-01-15' })
      expect(gb.parseTask('15/1 dentist', NOW)).toMatchObject({ title: 'dentist', due: '2027-01-15' })
      expect(gb.parseTask('موعد ١٥/١', NOW)).toMatchObject({ title: 'موعد', due: '2027-01-15' })
      expect(gb.parseEvent('dinner 28/12 with family', NOW)).toMatchObject({ date: '2026-12-28', hasDate: true })
      expect(gb.parseEvent('trip 28/12 - 30/12', NOW)).toMatchObject({ date: '2026-12-28', endDate: '2026-12-30' })
    })
    it('still reads month names and times', () => {
      expect(gb.parseTask('essay due dec 12', NOW).due).toBe('2027-12-12')
      expect(gb.parseTask('call dec 28 at 5pm', NOW)).toMatchObject({ due: '2026-12-28', dueTime: '17:00' })
      expect(gb.parseTask('buy 1/2 kg meat', NOW)).toMatchObject({ title: 'buy 1/2 kg meat', due: undefined })
    })
  })
})

describe('ranges over several days', () => {
  const span = (s: string) => {
    const e = parseEvent(s, NOW)
    return [e.title, e.date, e.start, e.end, e.endDate, e.hasDate]
  }
  it('keeps the last day', () => {
    expect(span('Trip to Paris dec 28 - jan 3')).toEqual(['Trip to Paris', '2026-12-28', undefined, undefined, '2027-01-03', true])
    expect(span('Conference dec 28-30')).toEqual(['Conference', '2026-12-28', undefined, undefined, '2026-12-30', true])
    expect(span('holiday from monday to friday')).toEqual(['holiday', '2026-12-28', undefined, undefined, '2027-01-01', true])
    expect(span('conf dec 28 3pm - dec 30 5pm')).toEqual(['conf', '2026-12-28', '15:00', '17:00', '2026-12-30', true])
    expect(span('conf dec 28 5pm - dec 30 9am')).toEqual(['conf', '2026-12-28', '17:00', '09:00', '2026-12-30', true])
    expect(span('conf dec 28 3pm - dec 30')).toEqual(['conf', '2026-12-28', '15:00', '16:00', '2026-12-30', true])
    expect(span('camp friday 5pm - sunday 2pm')).toEqual(['camp', '2027-01-01', '17:00', '14:00', '2027-01-03', true])
  })
  it('doesn’t turn a time range into several days', () => {
    expect(span('shift tomorrow 10-2pm')).toEqual(['shift', '2026-12-27', '10:00', '14:00', undefined, true])
    expect(span('shift tomorrow 11 to 1')).toEqual(['shift', '2026-12-27', '11:00', '13:00', undefined, true])
    expect(span('on call monday 3pm to 1pm')).toEqual(['on call', '2026-12-28', '15:00', '13:00', '2026-12-29', true])
    expect(span('party tomorrow 9pm to 1')).toEqual(['party', '2026-12-27', '21:00', '01:00', '2026-12-28', true])
  })
  it('ends a daily repeat on the last day instead', () => {
    expect(parseEvent('medicine daily dec 28-30', NOW)).toMatchObject({ title: 'medicine', date: '2026-12-28', repeat: 'daily', repeatUntil: '2026-12-30', endDate: undefined })
    expect(parseEvent('fair yearly dec 28-30', NOW)).toMatchObject({ repeat: 'yearly', endDate: '2026-12-30', repeatUntil: undefined })
  })
  it('keeps the words on a task, which has one date', () => {
    expect(parseTask('holiday dec 28-30', NOW)).toMatchObject({ title: 'holiday dec 28-30', due: '2026-12-28' })
  })
})

describe('a late start', () => {
  it('ends an hour later, on the next day', () => {
    expect(parseEvent('submit assignment fri 11:59pm', NOW)).toMatchObject({ date: '2027-01-01', start: '23:59', end: '00:59', endDate: '2027-01-02' })
    expect(parseEvent('call today 11:30pm', NOW)).toMatchObject({ start: '23:30', end: '00:30', endDate: '2026-12-27' })
  })
})

describe('a month or year counts as a date', () => {
  it('uses it', () => {
    expect(parseEvent('report next month', NOW)).toMatchObject({ title: 'report', date: '2027-01-26', hasDate: true })
    expect(parseEvent('ski trip in may', NOW)).toMatchObject({ title: 'ski trip', date: '2027-05-01', hasDate: true })
    expect(parseEvent('report next year', NOW)).toMatchObject({ title: 'report', date: '2027-12-26', hasDate: true })
  })
  it('leaves one that has already started', () => {
    expect(parseEvent('report this month', NOW)).toMatchObject({ title: 'report this month', hasDate: false })
    expect(parseTask('goals this year', NOW)).toMatchObject({ title: 'goals this year', due: undefined })
  })
})

describe('repeat wordings the app doesn’t have', () => {
  it.each([
    'bi-weekly sync', 'biweekly sync', 'semi-monthly review', 'twice weekly run', '3x weekly run', '3 times a week gym', 'twice every week run',
    'every last friday of the month drinks', 'first friday of every month', 'last friday of the month drinks', 'every first monday standup',
    'pay rent every month on the 1st', 'pay rent monthly on the 1st', 'pay rent on the 1st of every month', 'monthly on the first friday', 'gym every monday to friday',
  ])('leaves "%s" whole', (s) => {
    expect(parseTask(s, NOW)).toMatchObject({ title: s, due: undefined, repeat: undefined })
    expect(parseEvent(s, NOW)).toMatchObject({ title: s, repeat: undefined, hasDate: false })
  })
})

describe('Arabic tags and digits', () => {
  it('keeps marks in #tags', () => {
    expect(parseTask('اشتر حليب #البقّالة', NOW)).toMatchObject({ title: 'اشتر حليب', listName: 'البقّالة' })
    expect(parseTask('call #مُهم', NOW)).toMatchObject({ title: 'call', listName: 'مُهم' })
    expect(extractTags('فكرة #البقّالة #مُهم')).toEqual(['البقّالة', 'مُهم'])
  })
  it('keeps digits as typed in the title and list name', () => {
    expect(parseTask('اشتر ٥ تفاحات', NOW).title).toBe('اشتر ٥ تفاحات')
    expect(parseTask('مهمة #صف٢', NOW)).toMatchObject({ title: 'مهمة', listName: 'صف٢' })
    expect(parseTask('راجع ٣ صفحات tomorrow ٥pm !high remind ١h', NOW)).toMatchObject({ title: 'راجع ٣ صفحات', due: '2026-12-27', dueTime: '17:00', priority: 3, remindBefore: 60 })
    expect(parseEvent('درس ٢ every monday ١٠-١١am', NOW)).toMatchObject({ title: 'درس ٢', start: '10:00', end: '11:00', repeat: 'weekly' })
  })
})

describe('an hour right after a date', () => {
  const now = new Date(2026, 11, 26, 12)
  it('is not a year', () => {
    for (const s of ['meeting dec 28 10 to 11', 'meeting dec 28, 10-11', 'meeting 28 dec 10 to 11', 'meeting dec ٢٨ ١٠-١١'])
      expect(parseEvent(s, now)).toMatchObject({ title: 'meeting', date: '2026-12-28', start: '10:00', end: '11:00' })
    expect(parseEvent('exam 28 dec 14-16', now)).toMatchObject({ title: 'exam', date: '2026-12-28', start: '14:00', end: '16:00' })
    expect(parseTask('call mum dec 28 10', now)).toMatchObject({ title: 'call mum', due: '2026-12-28', dueTime: '10:00' })
  })
  it('leaves years and day ranges alone', () => {
    expect(parseEvent('party dec 28 27', now).date).toBe('2027-12-28')
    expect(parseEvent('party dec 28 2027', now).date).toBe('2027-12-28')
    expect(parseEvent('trip jan 10 to 12', now)).toMatchObject({ date: '2027-01-10', endDate: '2027-01-12' })
  })
})

describe('a number after a date', () => {
  it.each([
    ['dentist dec 28 15 min', 'dentist 15 min'],
    ['dec 28 15 minute call', '15 minute call'],
    ['dec 28 14 days trial', '14 days trial'],
    ['dec 28 10h study', '10h study'],
  ])('is a length in "%s"', (s, title) => {
    expect(parseTask(s, NOW)).toMatchObject({ title, due: '2026-12-28', dueTime: undefined })
  })
  it('is a time otherwise', () => {
    expect(parseEvent('gym dec 28 18', NOW)).toMatchObject({ title: 'gym', date: '2026-12-28', start: '18:00' })
    expect(parseEvent('party dec 28 12 midnight', NOW)).toMatchObject({ title: 'party', start: '00:00' })
    expect(parseEvent('lunch dec 28 12 noon', NOW)).toMatchObject({ title: 'lunch', start: '12:00' })
  })
})

it('reads "1h30m" as a length', () => {
  expect(parseTask('reading 1h30m tomorrow', NOW)).toMatchObject({ title: 'reading 1h30m', due: '2026-12-27', dueTime: undefined })
})

it('keeps "monthly on the 2nd friday" whole', () => {
  expect(parseTask('tennis monthly on the 2nd friday', NOW)).toMatchObject({ title: 'tennis monthly on the 2nd friday', due: undefined, repeat: undefined })
})
