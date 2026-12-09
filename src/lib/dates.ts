import {
  addDays,
  addMonths,
  addYears,
  differenceInCalendarDays,
  format,
  getDate,
  getDay,
  getDaysInMonth,
  getMonth,
  isValid,
  parse,
} from 'date-fns'
import type { CalEvent, Repeat } from '../types'

/** Date -> 'yyyy-MM-dd' in local time. */
export function toKey(d: Date): string {
  return format(d, 'yyyy-MM-dd')
}

/** 'yyyy-MM-dd' -> Date at local midnight. */
export function fromKey(key: string): Date {
  const d = parse(key, 'yyyy-MM-dd', new Date())
  return isValid(d) ? d : new Date(NaN)
}

export function todayKey(now: Date = new Date()): string {
  return toKey(now)
}

/** A day ('yyyy-MM-dd') or a full time ('2026-12-07T06:12:00Z') -> the local day it falls on; null if it isn't a date. */
export function dayKeyOf(value: string | undefined): string | null {
  if (!value) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return isValid(fromKey(value)) ? value : null
  const d = new Date(value)
  return isValid(d) ? toKey(d) : null
}

export function toTime(d: Date): string {
  return format(d, 'HH:mm')
}

/** 'HH:mm' -> minutes since midnight */
export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function addMinutesToTime(t: string, minutes: number): string {
  const total = Math.min(timeToMinutes(t) + minutes, 23 * 60 + 59)
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

/** 'HH:mm' -> '3:00 PM' (or '15:00', depending on the device's locale). Bad input is shown as is rather than throwing. */
export function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  const d = new Date()
  d.setHours(h, m, 0, 0)
  return isValid(d) ? timeFmt.format(d) : t
}

/** A time of day; '' for an invalid date (formatting one would throw and take the screen down). */
export function formatClock(d: Date): string {
  return isValid(d) ? timeFmt.format(d) : ''
}

const dateFmts = new Map<string, Intl.DateTimeFormat>()

/**
 * A date in the device's own language and order: { day: 'numeric', month: 'short' } is
 * "12 Dec" on a UK phone and "Dec 12" on a US one. '' for an invalid date.
 */
export function formatDate(d: Date, opts: Intl.DateTimeFormatOptions): string {
  if (!isValid(d)) return ''
  const key = JSON.stringify(opts)
  let fmt = dateFmts.get(key)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(undefined, opts)
    dateFmts.set(key, fmt)
  }
  return fmt.format(d)
}

/** Short, friendly label for a due date: Today, Tomorrow, Friday, Fri 12 Dec (in the device's date order) */
export function relativeDay(key: string, now: Date = new Date()): string {
  const d = fromKey(key)
  // A bad date shouldn't take the screen down with it.
  if (!isValid(d)) return ''
  const diff = differenceInCalendarDays(d, now)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff > 1 && diff < 7) return format(d, 'EEEE')
  if (d.getFullYear() === now.getFullYear()) return formatDate(d, { weekday: 'short', day: 'numeric', month: 'short' })
  return formatDate(d, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function isWeekday(d: Date): boolean {
  const day = getDay(d)
  return day !== 0 && day !== 6
}

/** `d` moved to day `day` (1-31) of its month, or the month's last day if it's shorter. */
function onDay(d: Date, day?: number): Date {
  if (!day) return d
  const n = new Date(d)
  n.setDate(Math.min(day, getDaysInMonth(n)))
  return n
}

/**
 * The next date after `key` on which something repeating `repeat` happens. `day` (the
 * day of the month it repeats on) keeps a monthly or yearly repeat on, say, the 31st:
 * 31 Jan, 28 Feb, 31 Mar… instead of drifting to the 28th and staying there.
 */
export function nextOccurrence(key: string, repeat: Repeat, day?: number): string {
  const d = fromKey(key)
  switch (repeat) {
    case 'daily':
      return toKey(addDays(d, 1))
    case 'weekdays': {
      let n = addDays(d, 1)
      while (!isWeekday(n)) n = addDays(n, 1)
      return toKey(n)
    }
    case 'weekly':
      return toKey(addDays(d, 7))
    case 'monthly':
      return toKey(onDay(addMonths(d, 1), day))
    case 'yearly':
      return toKey(onDay(addYears(d, 1), day))
  }
}

/**
 * The day of the month a monthly or yearly repeat falls on: as saved, else its date's
 * day (older tasks saved before repeatDay existed keep the day they're on now).
 */
export function repeatDayOf(t: { due?: string; repeat?: Repeat; repeatDay?: number }): number | undefined {
  if (t.repeat !== 'monthly' && t.repeat !== 'yearly') return undefined
  if (t.repeatDay && t.repeatDay >= 1 && t.repeatDay <= 31) return t.repeatDay
  if (!t.due) return undefined
  const d = fromKey(t.due)
  return isValid(d) ? getDate(d) : undefined
}

/**
 * When a repeating task is ticked off, move it to its next date. If it was
 * overdue, skip ahead past today so it doesn't land in the past again.
 * `day`: see nextOccurrence.
 */
export function rollForward(due: string | undefined, repeat: Repeat, now: Date = new Date(), day?: number): string {
  const today = todayKey(now)
  let next = nextOccurrence(due ?? today, repeat, day)
  while (next <= today) next = nextOccurrence(next, repeat, day)
  return next
}

/** First date (today or later) that matches a repeat rule; used when no date was given. */
export function firstOccurrenceFrom(now: Date, repeat: Repeat): string {
  if (repeat === 'weekdays' && !isWeekday(now)) return nextOccurrence(toKey(now), 'weekdays')
  return toKey(now)
}

/**
 * Does this (possibly repeating) event start on the given day? (An all-day event over
 * several days covers more days: see coversDay.)
 */
export function occursOn(ev: Pick<CalEvent, 'date' | 'repeat' | 'repeatUntil'>, key: string): boolean {
  if (!ev.repeat) return ev.date === key
  if (key < ev.date) return false
  if (ev.repeatUntil && key > ev.repeatUntil) return false
  const start = fromKey(ev.date)
  const d = fromKey(key)
  switch (ev.repeat) {
    case 'daily':
      return true
    case 'weekdays':
      return isWeekday(d)
    case 'weekly':
      return getDay(d) === getDay(start)
    case 'monthly':
      return getDate(d) === getDate(start)
    case 'yearly':
      return getDate(d) === getDate(start) && getMonth(d) === getMonth(start)
  }
}

/** Longest all-day span looked at (a year), so a typo can't make a long loop. */
const MAX_SPAN_DAYS = 366

/**
 * Is the event on this day? Like occursOn, plus every later day an all-day event with an
 * `endDate` covers (a trip, a conference). Timed events count on the day they start only,
 * so their reminders and "happening now" never fire twice.
 */
export function coversDay(ev: Pick<CalEvent, 'date' | 'endDate' | 'start' | 'repeat' | 'repeatUntil'>, key: string): boolean {
  if (occursOn(ev, key)) return true
  if (ev.start || !ev.endDate || ev.endDate <= ev.date || key <= ev.date) return false
  const span = Math.min(differenceInCalendarDays(fromKey(ev.endDate), fromKey(ev.date)), MAX_SPAN_DAYS)
  if (!ev.repeat) return key <= ev.endDate
  // A repeating one: did an occurrence start within `span` days before this day?
  const day = fromKey(key)
  for (let i = 1; i <= span; i++) if (occursOn(ev, toKey(addDays(day, -i)))) return true
  return false
}

/** Events on a day, all-day first, then by start time. */
export function eventsOn(events: CalEvent[], key: string): CalEvent[] {
  return events
    .filter((e) => coversDay(e, key))
    .sort((a, b) => {
      if (!a.start && b.start) return -1
      if (a.start && !b.start) return 1
      return (a.start ?? '').localeCompare(b.start ?? '') || a.title.localeCompare(b.title)
    })
}

const hijriFmt = (() => {
  try {
    return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' })
  } catch {
    return null
  }
})()

/** e.g. "15 Jumada II 1448 AH" */
export function hijriDate(d: Date): string {
  return hijriFmt ? hijriFmt.format(d) : ''
}

/** Hijri month number (1-12), used for the Ramadan Isha adjustment. */
export function hijriMonth(d: Date): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric' }).formatToParts(d)
    const m = parts.find((p) => p.type === 'month')
    return m ? Number(m.value) : null
  } catch {
    return null
  }
}
