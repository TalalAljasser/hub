import { addDays, addMonths, differenceInCalendarDays, differenceInCalendarMonths } from 'date-fns'
import { t } from '../../i18n'
import { formatDate, formatTime, fromKey, toKey } from '../../lib/dates'
import type { CalEvent } from '../../types'

/**
 * Times in the calendar as minutes. A timed event runs from `start` on `date` to `end` on
 * `endDate` (or the same day), so "7pm–1am" is one event that crosses midnight.
 */

export const DAY_MIN = 24 * 60
/** Moves and resizes snap to this many minutes. */
export const SNAP = 15
/** Longest span an event is shown over (a year), so a typo can't make a thousand-day loop. */
const MAX_SPAN = 366

/** 'HH:mm' → minutes since midnight. */
export function toMin(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** Minutes → 'HH:mm' (wrapping round midnight). */
export function hhmm(min: number): string {
  const m = ((Math.round(min) % DAY_MIN) + DAY_MIN) % DAY_MIN
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function snap(min: number, step = SNAP): number {
  return Math.round(min / step) * step
}

/** A day key moved by whole days. */
export function shiftKey(key: string, days: number): string {
  return days ? toKey(addDays(fromKey(key), days)) : key
}

/** Whole days from `a` to `b` (negative when b is earlier). */
export function daysBetween(a: string, b: string): number {
  return differenceInCalendarDays(fromKey(b), fromKey(a))
}

type Timed = Pick<CalEvent, 'date' | 'endDate' | 'start' | 'end'>

/** How many days after its first day it ends (0 = the same day). */
export function spanDays(ev: Timed): number {
  if (ev.endDate && ev.endDate > ev.date) return Math.min(daysBetween(ev.date, ev.endDate), MAX_SPAN)
  // An older event typed as ending "before" it starts runs past midnight.
  if (ev.start && ev.end && ev.end < ev.start) return 1
  return 0
}

/** Length of a timed event in minutes (a start with no end counts as an hour). */
export function durationMin(ev: Timed): number {
  if (!ev.start) return 0
  if (!ev.end) return 60
  return Math.max(0, spanDays(ev) * DAY_MIN + toMin(ev.end) - toMin(ev.start))
}

/** The last day an event touches: an end at exactly midnight doesn't reach into that day. */
export function lastDay(ev: Timed): string {
  const span = spanDays(ev)
  if (span === 0) return ev.date
  if (ev.start && ev.end === '00:00') return shiftKey(ev.date, span - 1)
  return shiftKey(ev.date, span)
}

export interface Timing {
  date: string
  start?: string
  end?: string
  endDate?: string
  /** Repeating events moved to other days: the last day moves too. */
  repeatUntil?: string
}

/**
 * A timed event from minutes counted from midnight at the start of `day0`, e.g. start
 * 1140 and end 1500 on day0 = 19:00 to 01:00 the next day.
 */
export function timingFromAbs(day0: string, startAbs: number, endAbs: number): Timing {
  const sDay = Math.floor(startAbs / DAY_MIN)
  const eDay = Math.floor(endAbs / DAY_MIN)
  const date = shiftKey(day0, sDay)
  const endKey = shiftKey(day0, eDay)
  return { date, start: hhmm(startAbs - sDay * DAY_MIN), end: hhmm(endAbs - eDay * DAY_MIN), endDate: endKey > date ? endKey : undefined }
}

/** Daily and weekday repeats go by no particular day, so they keep theirs: only their times move. */
export function keepsDays(ev: Pick<CalEvent, 'repeat'>): boolean {
  return ev.repeat === 'daily' || ev.repeat === 'weekdays'
}

type Series = { date: string; repeatUntil?: string }

/** Where a series starts (and ends) when the occurrence on `from` is moved to `to`. */
function movedSeries(ev: CalEvent, from: string, to: string): Series {
  if (from === to || keepsDays(ev)) return { date: ev.date, repeatUntil: ev.repeatUntil }
  if (ev.repeat === 'monthly' || ev.repeat === 'yearly') return movedByMonths(ev, from, to)
  const days = daysBetween(from, to)
  return { date: shiftKey(ev.date, days), repeatUntil: ev.repeatUntil && shiftKey(ev.repeatUntil, days) }
}

/**
 * Monthly and yearly repeats go by the day of the month, so they move by whole months and
 * take the dropped day's number. Counting days would drift across short months.
 */
function movedByMonths(ev: CalEvent, from: string, to: string): Series {
  const start = fromKey(ev.date)
  const step = ev.repeat === 'yearly' ? 12 : 1
  const months = differenceInCalendarMonths(fromKey(to), fromKey(from))
  const day = fromKey(to).getDate()
  // Start in the first of its months that has that day (not every one has a 31st or a 29 February).
  let m = months
  while (new Date(start.getFullYear(), start.getMonth() + m, day).getDate() !== day) m += step
  const date = toKey(new Date(start.getFullYear(), start.getMonth() + m, day))
  if (!ev.repeatUntil) return { date }
  // It ends after the same repeat as before: `k` months in, and before the one after that.
  let k = Math.floor(differenceInCalendarMonths(fromKey(ev.repeatUntil), start) / step) * step
  if (toKey(addMonths(start, k)) > ev.repeatUntil) k -= step
  const last = Math.max(0, k - (m - months))
  const min = toKey(addMonths(fromKey(date), last))
  const max = toKey(addDays(addMonths(fromKey(date), last + step), -1))
  const until = shiftKey(ev.repeatUntil, daysBetween(from, to))
  return { date, repeatUntil: until < min ? min : until > max ? max : until }
}

/**
 * Where an event goes when one occurrence of it (starting on `occDate`) is moved to
 * `to`. A repeating event moves as a whole: every repeat takes the new times, and moves
 * to the new day too unless it's daily or on weekdays.
 */
export function moveOccurrence(ev: CalEvent, occDate: string, to: Timing): Timing {
  const { date, repeatUntil } = movedSeries(ev, occDate, to.date)
  const endDate = to.endDate && to.endDate > to.date ? shiftKey(date, daysBetween(to.date, to.endDate)) : undefined
  return { date, start: to.start, end: to.end, endDate, ...(repeatUntil ? { repeatUntil } : {}) }
}

/** An all-day event moved by whole days (keeping how many days it covers), from the occurrence on `occDate`. */
export function shiftAllDay(ev: CalEvent, days: number, occDate = ev.date): Timing {
  const to = shiftKey(occDate, days)
  return moveOccurrence(ev, occDate, { date: to, endDate: ev.endDate ? shiftKey(to, daysBetween(ev.date, ev.endDate)) : undefined })
}

/** A repeating event as it falls on `date`, so its labels show that day and not the series' first. */
export function occurrenceOn<T extends Timed>(ev: T, date: string): T {
  if (date === ev.date) return ev
  const span = spanDays(ev)
  return { ...ev, date, endDate: span ? shiftKey(date, span) : undefined }
}

/** The event with new timing; fields that become empty are removed rather than kept as undefined. */
export function withTiming<T extends CalEvent>(ev: T, t: Timing): T {
  const out = { ...ev, ...t }
  for (const k of ['start', 'end', 'endDate'] as const) if (!out[k]) delete out[k]
  return out
}

/** "Tue 22 Dec" or "Tue, Dec 22" (in the device's own date style). */
export function shortDay(key: string): string {
  const d = fromKey(key)
  return Number.isNaN(d.getTime()) ? key : formatDate(d, { weekday: 'short', day: 'numeric', month: 'short' })
}

/** "All day", "Sat 20 Dec – Tue 22 Dec", "7:00 pm – 8:00 pm", "7:00 pm – 1:00 am next day". */
export function timeLabel(ev: Timed): string {
  const span = spanDays(ev)
  if (!ev.start) return span ? `${shortDay(ev.date)} – ${shortDay(shiftKey(ev.date, span))}` : t('All day')
  if (!ev.end) return formatTime(ev.start)
  const range = `${formatTime(ev.start)} – ${formatTime(ev.end)}`
  if (span === 0) return range
  if (span === 1) return t('{range} next day', { range })
  return `${formatTime(ev.start)} – ${shortDay(shiftKey(ev.date, span))} ${formatTime(ev.end)}`
}
