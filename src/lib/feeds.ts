import { addDays } from 'date-fns'
import ICAL from 'ical.js'
import type { CalEvent, ColorName, Task } from '../types'
import { toKey, toTime } from './dates'

/**
 * Calendar links (.ics): Google / Outlook / iCloud / work calendars become events;
 * deadlines from course sites (like Moodle) become tasks. The Hub server fetches the file
 * (calendar sites don't let web pages read them), and this parses it on the device.
 */

export type FeedKind = 'tasks' | 'events'

export interface Feed {
  id: string
  name: string
  url: string
  kind: FeedKind
  color: ColorName
  /** When any device last synced it (ms) */
  lastSync?: number
  lastError?: string
  count?: number
  /**
   * Tasks links: each deadline already brought in (task id → what the link said: title, date,
   * time), so one you delete (or clear once done) doesn't come back, and your own changes to
   * a task stay until the link itself changes it.
   */
  seen?: Record<string, string>
}

export interface FeedPrefs {
  list: Feed[]
}

export const DEFAULT_FEEDS: FeedPrefs = { list: [] }

/** A course site's deadline export (Moodle's is the one recognised) → tasks; anything else → events. Either can be switched. */
export function guessKind(url: string): FeedKind {
  return /moodle|export_execute\.php|preset_what=/i.test(url) ? 'tasks' : 'events'
}

export function guessName(url: string): string {
  if (/moodle/i.test(url)) return 'Moodle'
  if (guessKind(url) === 'tasks') return 'Course deadlines'
  if (/outlook|office365|live\.com/i.test(url)) return 'Outlook'
  if (/google\.com/i.test(url)) return 'Google Calendar'
  if (/icloud\.com/i.test(url)) return 'iCloud'
  try {
    return new URL(url.replace(/^webcals?:/i, 'https:')).hostname.replace(/^www\./, '')
  } catch {
    return 'Calendar'
  }
}

/** Short stable hash for ids. */
export function hash(s: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36)
}

export interface Occurrence {
  uid: string
  title: string
  start: Date
  end?: Date
  allDay: boolean
  location?: string
  categories?: string
}

/** Every occurrence between `from` and `to` (repeating events expanded). */
export function readCalendar(text: string, from: Date, to: Date, max = 1500): Occurrence[] {
  const root = new ICAL.Component(ICAL.parse(text))
  for (const tz of root.getAllSubcomponents('vtimezone')) {
    try {
      ICAL.TimezoneService.register(tz)
    } catch {
      /* unknown zone: times are read as local */
    }
  }
  const vevents = root.getAllSubcomponents('vevent')
  const byUid = new Map<string, ICAL.Event>()
  const exceptions: ICAL.Event[] = []
  for (const ve of vevents) {
    const ev = new ICAL.Event(ve)
    if (ev.isRecurrenceException()) exceptions.push(ev)
    else byUid.set(ev.uid || hash(ve.toString()), ev)
  }
  for (const ex of exceptions) byUid.get(ex.uid)?.relateException(ex)

  const out: Occurrence[] = []
  const fromT = from.getTime()
  const toT = to.getTime()
  const add = (ev: ICAL.Event, start: ICAL.Time, end: ICAL.Time | null) => {
    const s = start.toJSDate()
    const e = end ? end.toJSDate() : undefined
    if ((e ?? s).getTime() < fromT || s.getTime() > toT) return
    const cats = ev.component.getFirstPropertyValue('categories')
    out.push({
      uid: ev.uid,
      title: (ev.summary || 'Untitled').trim(),
      start: s,
      end: e,
      allDay: start.isDate,
      location: ev.location?.trim() || undefined,
      categories: typeof cats === 'string' ? cats : undefined,
    })
  }

  // Repeats are walked from their first date, so a daily series that began years ago
  // needs thousands of steps to reach the window; ones well before it are skipped cheaply
  // (a month's slack keeps an occurrence that was moved into the window).
  const early = fromT - 31 * 86_400_000
  for (const ev of byUid.values()) {
    if (out.length >= max) break
    if (!ev.startDate) continue
    if (ev.isRecurring()) {
      const it = ev.iterator()
      for (let i = 0, next = it.next(); next && i < 20_000 && out.length < max; i++, next = it.next()) {
        const t = next.toJSDate().getTime()
        if (t > toT) break
        if (t < early) continue
        const d = ev.getOccurrenceDetails(next)
        add(d.item, d.startDate, d.endDate)
      }
    } else add(ev, ev.startDate, ev.endDate)
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime())
}

/** Course sites like Moodle: "Essay 2 is due" → "Essay 2". */
function cleanTitle(t: string): string {
  return t.replace(/\s+(is due|is due to be graded|should be completed|closes|opens)$/i, '').trim()
}

/** Feed occurrences as tasks (one per deadline). `listFor` maps a course to a list id. */
export function toTasks(feed: Feed, occ: Occurrence[], now: number): Omit<Task, 'listId'>[] {
  return occ.map((o) => ({
    id: `feed-${hash(`${feed.id}|${o.uid}`)}`,
    title: cleanTitle(o.title),
    due: toKey(o.start),
    dueTime: o.allDay ? undefined : toTime(o.start),
    priority: 0,
    done: 0,
    notes: o.categories ? `${o.categories} · from ${feed.name}` : `From ${feed.name}`,
    feedId: feed.id,
    createdAt: now,
    updatedAt: now,
  }))
}

export function toEvents(feed: Feed, occ: Occurrence[], now: number): CalEvent[] {
  return occ.map((o) => {
    const date = toKey(o.start)
    // An all-day event's end is the day after its last day; a timed one can end after midnight.
    const endKey = o.end ? toKey(o.allDay ? addDays(o.end, -1) : o.end) : date
    const ev: CalEvent = {
      id: `feed-${hash(`${feed.id}|${o.uid}|${o.start.getTime()}`)}`,
      title: o.title,
      date,
      start: o.allDay ? undefined : toTime(o.start),
      end: o.allDay || !o.end || o.end.getTime() <= o.start.getTime() ? undefined : toTime(o.end),
      endDate: endKey > date ? endKey : undefined,
      location: o.location,
      color: feed.color,
      feedId: feed.id,
      createdAt: now,
      updatedAt: now,
    }
    if (!ev.endDate) delete ev.endDate
    return ev
  })
}

/**
 * A Google Calendar link (…/calendar/ical/<calendar id>/private-…/basic.ics) → the
 * calendar's id, so Hub can tell when the same calendar is also connected through Google.
 */
export function googleCalendarIdFromUrl(url: string): string | null {
  const m = /^(?:https?|webcals?):\/\/(?:calendar|www)\.google\.com\/calendar\/ical\/([^/?#]+)\//i.exec(url.trim())
  if (!m) return null
  try {
    return decodeURIComponent(m[1]).toLowerCase()
  } catch {
    return null
  }
}

/** The window of events kept from a calendar link. */
export function feedWindow(now: Date): [Date, Date] {
  return [addDays(now, -14), addDays(now, 180)]
}
