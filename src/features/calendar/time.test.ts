import { describe, expect, it } from 'vitest'
import type { CalEvent } from '../../types'
import { occursOn } from '../../lib/dates'
import { durationMin, hhmm, lastDay, moveOccurrence, occurrenceOn, shiftAllDay, spanDays, timeLabel, timingFromAbs, toMin, withTiming } from './time'

const ev = (p: Partial<CalEvent>): CalEvent => ({ id: 'e', title: 'Thing', date: '2026-12-09', color: 'teal', createdAt: 0, updatedAt: 0, ...p })

describe('minutes', () => {
  it('converts both ways and wraps round midnight', () => {
    expect(toMin('07:45')).toBe(465)
    expect(hhmm(465)).toBe('07:45')
    expect(hhmm(1440 + 60)).toBe('01:00')
    expect(hhmm(-15)).toBe('23:45')
  })
})

describe('events over midnight', () => {
  it('works out spans and lengths', () => {
    expect(spanDays(ev({ start: '19:00', end: '01:00', endDate: '2026-12-10' }))).toBe(1)
    expect(durationMin(ev({ start: '19:00', end: '01:00', endDate: '2026-12-10' }))).toBe(360)
    expect(durationMin(ev({ start: '09:00', end: '10:30' }))).toBe(90)
    expect(durationMin(ev({ start: '09:00' }))).toBe(60)
    // An old event typed "ending" before it starts runs into the next day.
    expect(durationMin(ev({ start: '22:00', end: '02:00' }))).toBe(240)
    expect(spanDays(ev({ endDate: '2026-12-12' }))).toBe(3)
  })

  it('knows the last day an event touches', () => {
    expect(lastDay(ev({ start: '19:00', end: '01:00', endDate: '2026-12-10' }))).toBe('2026-12-10')
    expect(lastDay(ev({ start: '23:00', end: '00:00', endDate: '2026-12-10' }))).toBe('2026-12-09')
    expect(lastDay(ev({ endDate: '2026-12-11' }))).toBe('2026-12-11')
  })
})

describe('timingFromAbs', () => {
  it('turns range minutes into dates and times', () => {
    expect(timingFromAbs('2026-12-07', 2 * 1440 + 600, 2 * 1440 + 660)).toEqual({ date: '2026-12-09', start: '10:00', end: '11:00', endDate: undefined })
    expect(timingFromAbs('2026-12-07', 1140, 1500)).toEqual({ date: '2026-12-07', start: '19:00', end: '01:00', endDate: '2026-12-08' })
    // Ending exactly at midnight belongs to the next day's 00:00.
    expect(timingFromAbs('2026-12-07', 1380, 1440)).toEqual({ date: '2026-12-07', start: '23:00', end: '00:00', endDate: '2026-12-08' })
    // Starting before the first visible day.
    expect(timingFromAbs('2026-12-07', -60, 60)).toEqual({ date: '2026-12-06', start: '23:00', end: '01:00', endDate: '2026-12-07' })
  })
})

describe('moving', () => {
  it('moves a one-off event to the new day and time', () => {
    const e = ev({ start: '10:00', end: '11:00' })
    expect(moveOccurrence(e, '2026-12-09', { date: '2026-12-11', start: '14:00', end: '15:00' })).toEqual({ date: '2026-12-11', start: '14:00', end: '15:00', endDate: undefined })
  })

  it('moves a whole repeating series by the same number of days', () => {
    // Weekly from Monday 7 Dec; the occurrence on Monday 14 Dec is dragged to Tuesday 15 Dec, 23:00–01:00.
    const e = ev({ date: '2026-12-07', start: '10:00', end: '11:00', repeat: 'weekly' })
    expect(moveOccurrence(e, '2026-12-14', { date: '2026-12-15', start: '23:00', end: '01:00', endDate: '2026-12-16' })).toEqual({
      date: '2026-12-08',
      start: '23:00',
      end: '01:00',
      endDate: '2026-12-09',
    })
  })

  it('shifts all-day events keeping their length', () => {
    expect(shiftAllDay(ev({ date: '2026-12-20', endDate: '2026-12-22' }), 2)).toEqual({ date: '2026-12-22', endDate: '2026-12-24' })
    expect(shiftAllDay(ev({ date: '2026-12-31' }), 1)).toEqual({ date: '2027-01-01', endDate: undefined })
  })

  it('drops emptied fields instead of keeping them as undefined', () => {
    const out = withTiming(ev({ start: '10:00', end: '11:00', endDate: '2026-12-10' }), { date: '2026-12-09', start: '10:00', end: '12:00', endDate: undefined })
    expect(out).toMatchObject({ start: '10:00', end: '12:00' })
    expect('endDate' in out).toBe(false)
  })
})

describe('moving a series that ends', () => {
  it('moves its last day too', () => {
    const e = ev({ date: '2026-12-07', repeat: 'weekly', repeatUntil: '2026-12-21' })
    expect(moveOccurrence(e, '2026-12-14', { date: '2026-12-16' })).toMatchObject({ date: '2026-12-09', repeatUntil: '2026-12-23' })
    expect(shiftAllDay(e, 1).repeatUntil).toBe('2026-12-22')
  })
})

describe('moving a repeat by the day of the month or not at all', () => {
  const at = { start: '14:00', end: '15:00' }

  it('keeps the days of daily and weekday repeats, changing only the times', () => {
    // Weekdays from Monday 28 Dec: Wednesday's block dragged to Saturday.
    const week = ev({ date: '2026-12-28', start: '10:00', end: '11:00', repeat: 'weekdays', repeatUntil: '2027-01-29' })
    expect(moveOccurrence(week, '2026-12-30', { date: '2027-01-02', ...at })).toEqual({ date: '2026-12-28', ...at, endDate: undefined, repeatUntil: '2027-01-29' })
    expect(moveOccurrence(ev({ repeat: 'daily' }), '2026-12-10', { date: '2026-12-11', ...at }).date).toBe('2026-12-09')
    expect(shiftAllDay(ev({ repeat: 'daily', endDate: '2026-12-10' }), 3, '2026-12-12')).toMatchObject({ date: '2026-12-09', endDate: '2026-12-10' })
  })

  it('puts a monthly repeat on the dropped day of the month', () => {
    const e = ev({ date: '2027-01-03', repeat: 'monthly' })
    const moved = { ...e, ...moveOccurrence(e, '2027-03-03', { date: '2027-02-27' }) }
    expect(moved.date).toBe('2026-12-27')
    expect(occursOn(moved, '2027-02-27')).toBe(true)
    expect(shiftAllDay(e, -4, '2027-03-03').date).toBe('2026-12-27')
  })

  it('keeps as many repeats when it ends', () => {
    // 3 January to 3 May; April's dragged to 27 March: May's becomes 27 April and stays.
    const e = ev({ date: '2027-01-03', repeat: 'monthly', repeatUntil: '2027-05-03' })
    const moved = { ...e, ...moveOccurrence(e, '2027-04-03', { date: '2027-03-27' }) }
    expect(occursOn(moved, '2027-04-27')).toBe(true)
    expect(occursOn(moved, '2027-05-27')).toBe(false)
  })

  it('starts where the day exists (31st, 29 February)', () => {
    const month = ev({ date: '2027-02-15', repeat: 'monthly' })
    expect(moveOccurrence(month, '2027-03-15', { date: '2027-03-31' }).date).toBe('2027-03-31')
    const year = ev({ date: '2027-02-10', repeat: 'yearly' })
    expect(moveOccurrence(year, '2028-02-10', { date: '2028-02-29' }).date).toBe('2028-02-29')
    expect(moveOccurrence(year, '2028-02-10', { date: '2028-04-05' }).date).toBe('2027-04-05')
  })
})

describe('labels for a later repeat', () => {
  it('shows that repeat’s days, not the first one’s', () => {
    const e = ev({ date: '2025-12-01', endDate: '2025-12-02', repeat: 'yearly' })
    const now = occurrenceOn(e, '2026-12-01')
    expect(now).toMatchObject({ date: '2026-12-01', endDate: '2026-12-02' })
    expect(timeLabel(now)).not.toBe(timeLabel(e))
    expect(timeLabel(now)).toBe(timeLabel(ev({ date: '2026-12-01', endDate: '2026-12-02' })))
  })
})
