import { occursOn } from '../../lib/dates'
import type { CalEvent } from '../../types'
import { DAY_MIN, daysBetween, durationMin, shiftKey, spanDays, toMin } from './time'

/**
 * Which events show on which days: repeating events expanded, and events that run over
 * several days (a trip, or "7pm–1am") shown on every day they touch.
 */

export interface Occurrence {
  ev: CalEvent
  /** The day this occurrence starts on (differs from ev.date for repeats). */
  date: string
  /** Unique per occurrence: event id + start day. */
  key: string
}

export interface Segment {
  occ: Occurrence
  /** The day this piece is drawn on. */
  day: string
  allDay: boolean
  /** Minutes since midnight on `day` (0 and 1440 for all-day). */
  start: number
  end: number
  /** Started on an earlier day. */
  fromPrev: boolean
  /** Carries on into the next day. */
  toNext: boolean
}

/** Every occurrence that touches a day from `first` to `last` (inclusive, yyyy-MM-dd). */
export function occurrences(events: CalEvent[], first: string, last: string): Occurrence[] {
  const out: Occurrence[] = []
  for (const ev of events) {
    if (!ev.date) continue
    const span = spanDays(ev)
    if (!ev.repeat) {
      if (ev.date <= last && shiftKey(ev.date, span) >= first) out.push({ ev, date: ev.date, key: `${ev.id}|${ev.date}` })
      continue
    }
    // A repeat that started before the range can still run into it.
    let day = ev.date > shiftKey(first, -span) ? ev.date : shiftKey(first, -span)
    for (let i = 0; day <= last && i < 800; i++, day = shiftKey(day, 1)) {
      if (occursOn(ev, day)) out.push({ ev, date: day, key: `${ev.id}|${day}` })
    }
  }
  return out
}

/** The piece of an occurrence drawn on `day`, or null when it isn't on that day. */
export function segmentOn(occ: Occurrence, day: string): Segment | null {
  const ev = occ.ev
  const offset = daysBetween(occ.date, day)
  if (offset < 0) return null
  const span = spanDays(ev)
  if (!ev.start) {
    if (offset > span) return null
    return { occ, day, allDay: true, start: 0, end: DAY_MIN, fromPrev: offset > 0, toNext: offset < span }
  }
  const startAbs = toMin(ev.start) - offset * DAY_MIN
  const endAbs = startAbs + durationMin(ev)
  const start = Math.max(0, startAbs)
  const end = Math.min(DAY_MIN, endAbs)
  // An event that ends exactly at midnight doesn't reach into the next day; one with no
  // length still shows at its start.
  if (offset > 0 && end <= 0) return null
  if (start >= DAY_MIN) return null
  return { occ, day, allDay: false, start, end: Math.max(end, start), fromPrev: startAbs < 0, toNext: endAbs > DAY_MIN }
}

/** Everything on one day: all-day first, then by start time, then title. */
export function segmentsOn(occs: Occurrence[], day: string): Segment[] {
  const out: Segment[] = []
  for (const o of occs) {
    const s = segmentOn(o, day)
    if (s) out.push(s)
  }
  return out.sort(
    (a, b) =>
      Number(b.allDay) - Number(a.allDay) ||
      a.start - b.start ||
      b.end - a.end ||
      a.occ.ev.title.localeCompare(b.occ.ev.title),
  )
}

/** Shortcut: one day's segments straight from the events. */
export function dayItems(events: CalEvent[], day: string): Segment[] {
  return segmentsOn(occurrences(events, day, day), day)
}
