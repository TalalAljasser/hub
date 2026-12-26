import { isValid } from 'date-fns'
import { t } from '../../i18n'
import { toKey, toTime } from '../../lib/dates'
import { privateId } from '../../lib/privateId'
import { googleCalendarIdFromUrl, hash, type Feed } from '../../lib/feeds'
import type { CalEvent, ColorName, Repeat } from '../../types'
import { GOOGLE_EVENT_HEX, hexToColor } from './colors'
import { durationMin, shiftKey, timingFromAbs, toMin } from './time'

/**
 * Google Calendar ⇄ Hub events. Google events live in the events table with feedId
 * 'gcal:<calendar id>' and Google's own id in `externalId`; Google stays the source of
 * truth, so edits go to Google first and the answer is saved here.
 */

export const GCAL_PREFIX = 'gcal:'

/** A Google calendar as Hub remembers it (synced between your devices). */
export interface GCalendar {
  id: string
  name: string
  hex: string
  color: ColorName
  /** You can add and change events in it. */
  canEdit: boolean
  primary: boolean
  /** Shown in Hub. */
  on: boolean
}

/** A calendar as the Hub server lists it. */
export interface ServerCalendar {
  id: string
  name: string
  hex: string
  canEdit: boolean
  primary: boolean
  selected: boolean
}

/** An event as the Hub server sends it. */
export interface GEvent {
  id: string
  title: string
  allDay: boolean
  /** yyyy-MM-dd (all-day; end is the day after the last) or an RFC 3339 time */
  start: string
  end: string
  location?: string
  notes?: string
  link?: string
  seriesId?: string
  colorId?: string
  readOnly?: boolean
}

/** What the Hub server takes to create or change an event. */
export interface GoogleInput {
  title?: string
  allDay?: boolean
  date?: string
  endDate?: string
  start?: string
  end?: string
  timeZone?: string
  location?: string
  notes?: string
  repeat?: Repeat
  repeatUntil?: string
}

export function isGoogleEvent(ev: Pick<CalEvent, 'feedId'> | null | undefined): boolean {
  return !!ev?.feedId?.startsWith(GCAL_PREFIX)
}

export function calendarIdOf(ev: Pick<CalEvent, 'feedId'>): string | null {
  return isGoogleEvent(ev) ? ev.feedId!.slice(GCAL_PREFIX.length) : null
}

export function gcalEventId(calendarId: string, googleId: string): string {
  // Private: anyone showing the same shared calendar (UK holidays…) would make the same id.
  return privateId(`gcal-${hash(`${calendarId}|${googleId}`)}`)
}

/** Google's event → a Hub event (null if its times don't make sense). */
export function toCalEvent(g: GEvent, cal: Pick<GCalendar, 'id' | 'color' | 'canEdit'>, now: number): CalEvent | null {
  const ev: CalEvent = {
    id: gcalEventId(cal.id, g.id),
    // The server fills an untitled event in English; say it in the app's language.
    title: g.title && g.title !== 'No title' ? g.title : t('Untitled'),
    date: '',
    color: g.colorId && GOOGLE_EVENT_HEX[g.colorId] ? hexToColor(GOOGLE_EVENT_HEX[g.colorId]) : cal.color,
    feedId: GCAL_PREFIX + cal.id,
    externalId: g.id,
    location: g.location,
    notes: g.notes,
    externalUrl: g.link,
    seriesId: g.seriesId,
    readOnly: g.readOnly || !cal.canEdit || undefined,
    createdAt: now,
    updatedAt: now,
  }
  if (g.allDay) {
    const date = g.start.slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
    const last = /^\d{4}-\d{2}-\d{2}/.test(g.end) ? shiftKey(g.end.slice(0, 10), -1) : date
    ev.date = date
    if (last > date) ev.endDate = last
  } else {
    const s = new Date(g.start)
    const e = new Date(g.end)
    if (!isValid(s)) return null
    ev.date = toKey(s)
    ev.start = toTime(s)
    if (isValid(e) && e.getTime() > s.getTime()) {
      ev.end = toTime(e)
      const endKey = toKey(e)
      if (endKey > ev.date) ev.endDate = endKey
    }
  }
  return clean(ev)
}

/** Drops empty optional fields so stored events stay tidy (and compare equal). */
function clean(ev: CalEvent): CalEvent {
  const out = ev as unknown as Record<string, unknown>
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === '') delete out[k]
  return ev
}

/** The timing part of an event, as Google takes it. A start with no end gets an hour. */
function timing(ev: CalEvent, timeZone: string): GoogleInput {
  if (!ev.start) return { allDay: true, date: ev.date, endDate: ev.endDate && ev.endDate > ev.date ? ev.endDate : undefined }
  const s = toMin(ev.start)
  const t = timingFromAbs(ev.date, s, s + Math.max(durationMin(ev), 15))
  return { allDay: false, date: t.date, start: t.start, end: t.end, endDate: t.endDate, timeZone }
}

/** A new event for Google (with its repeat, if any). */
export function googleInput(ev: CalEvent, timeZone: string): GoogleInput {
  return {
    title: ev.title.trim(),
    ...timing(ev, timeZone),
    ...(ev.location?.trim() ? { location: ev.location.trim() } : {}),
    ...(ev.notes?.trim() ? { notes: ev.notes } : {}),
    ...(ev.repeat ? { repeat: ev.repeat, repeatUntil: ev.repeatUntil } : {}),
  }
}

const WHEN: (keyof CalEvent)[] = ['date', 'endDate', 'start', 'end']

/** Only what changed, for editing a Google event (timing goes as a whole). Null if nothing did. */
export function googlePatch(before: CalEvent, after: CalEvent, timeZone: string): GoogleInput | null {
  const out: GoogleInput = {}
  if (after.title.trim() !== before.title.trim()) out.title = after.title.trim()
  if ((after.location ?? '') !== (before.location ?? '')) out.location = after.location ?? ''
  if ((after.notes ?? '') !== (before.notes ?? '')) out.notes = after.notes ?? ''
  if (WHEN.some((k) => (after[k] ?? '') !== (before[k] ?? ''))) Object.assign(out, timing(after, timeZone))
  return Object.keys(out).length ? out : null
}

const SYNCED: (keyof CalEvent)[] = ['title', 'date', 'endDate', 'start', 'end', 'location', 'notes', 'color', 'externalUrl', 'seriesId', 'readOnly']

/** Same as what's stored, so a sync doesn't rewrite (and re-sync) unchanged events. */
export function sameSynced(a: CalEvent, b: CalEvent): boolean {
  return SYNCED.every((k) => (a[k] ?? '') === (b[k] ?? ''))
}

/** Fresh calendar list, keeping which ones you chose to show; new ones follow Google's own choice. */
export function mergeCalendars(prev: GCalendar[], fresh: ServerCalendar[]): GCalendar[] {
  const was = new Map(prev.map((c) => [c.id, c]))
  return fresh.map((c) => ({
    id: c.id,
    name: c.name,
    hex: c.hex,
    color: hexToColor(c.hex),
    canEdit: c.canEdit,
    primary: c.primary,
    on: was.get(c.id)?.on ?? (c.primary || c.selected),
  }))
}

const sig = (e: CalEvent) => `${e.title.trim().toLowerCase()}|${e.date}|${e.start ?? ''}`

/**
 * Leaves out calendar-link copies of Google events: whole links that are the same
 * calendar (`hiddenFeeds`), and any link event matching a Google one (title, day, time).
 */
export function hideDuplicates(events: CalEvent[], hiddenFeeds: Set<string>): CalEvent[] {
  const google = new Set<string>()
  for (const e of events) if (isGoogleEvent(e)) google.add(sig(e))
  if (!google.size && !hiddenFeeds.size) return events
  return events.filter((e) => !e.feedId || isGoogleEvent(e) || (!hiddenFeeds.has(e.feedId) && !google.has(sig(e))))
}

/** Calendar links that are the same calendar as a Google calendar you show (so their events are hidden). */
export function duplicateFeeds(feeds: Feed[], calendars: Pick<GCalendar, 'id' | 'on'>[]): Feed[] {
  const shown = new Set(calendars.filter((c) => c.on).map((c) => c.id.toLowerCase()))
  if (!shown.size) return []
  return feeds.filter((f) => {
    const id = f.kind === 'events' ? googleCalendarIdFromUrl(f.url) : null
    return !!id && shown.has(id)
  })
}
