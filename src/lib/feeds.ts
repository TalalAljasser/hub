import { addDays } from 'date-fns'
import { t } from '../i18n'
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
  /**
   * Tasks links: for each repeating event (by its `seriesTaskId`), the occurrence last brought
   * in and what the link said about it. Kept apart from `seen`, which app 1.1.1 rewrites
   * without the occurrences it doesn't know.
   */
  series?: Record<string, { slot: string; said: string }>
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
  if (guessKind(url) === 'tasks') return t('Course deadlines')
  if (/outlook|office365|live\.com/i.test(url)) return 'Outlook'
  if (/google\.com/i.test(url)) return 'Google Calendar'
  if (/icloud\.com/i.test(url)) return 'iCloud'
  try {
    return new URL(url.replace(/^webcals?:/i, 'https:')).hostname.replace(/^www\./, '')
  } catch {
    return t('Calendar')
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
  /** For one occurrence of a repeating event: the day it falls on in the series (it keeps it when moved). */
  slot?: string
}

/** Course sites like Moodle: "Essay 2 is due" → "Essay 2". */
function cleanTitle(t: string): string {
  return t.replace(/\s+(is due|is due to be graded|should be completed|closes|opens)$/i, '').trim()
}

const taskId = (feed: Feed, key: string) => `feed-${hash(`${feed.id}|${key}`)}`

/**
 * What becomes a task: every single event, and of each repeating one only the next (from
 * `today`, a YYYY-MM-DD day). Occurrences come sorted by date.
 */
export function forTasks(occ: Occurrence[], today: string): Occurrence[] {
  const taken = new Set<string>()
  return occ.filter((o) => {
    if (!o.slot) return true
    if (toKey(o.start) < today || taken.has(o.uid)) return false
    taken.add(o.uid)
    return true
  })
}

/** The id of one occurrence's task. */
export const slotTaskId = (feed: Feed, uid: string, slot: string) => taskId(feed, `${uid}|${slot}`)

/**
 * The id a repeating event's one task had before each occurrence got its own (it was
 * dated to the last one, months ahead).
 */
export const seriesTaskId = (feed: Feed, uid: string) => taskId(feed, uid)

/** Feed occurrences as tasks (one per deadline). `listFor` maps a course to a list id. */
export function toTasks(feed: Feed, occ: Occurrence[], now: number): Omit<Task, 'listId'>[] {
  return occ.map((o) => ({
    id: o.slot ? slotTaskId(feed, o.uid, o.slot) : taskId(feed, o.uid),
    title: cleanTitle(o.title),
    due: toKey(o.start),
    dueTime: o.allDay ? undefined : toTime(o.start),
    priority: 0,
    done: 0,
    notes: o.categories ? t('{course} · from {name}', { course: o.categories, name: feed.name }) : t('From {name}', { name: feed.name }),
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
