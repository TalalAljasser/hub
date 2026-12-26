import { addDays, startOfDay } from 'date-fns'
import { useCallback, useEffect, useState } from 'react'
import { APP_NAME } from '../../config'
import { db, putOwn } from '../../db'
import { msg, t } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import { useSetting } from '../../lib/hooks'
import { getPref, setPref, usePref } from '../../lib/prefs'
import { ApiError, PUSH_URL, serverApi } from '../../lib/push'
import type { CalEvent } from '../../types'
import { serverErrorMessage } from '../profile/serverAccessLogic'
import {
  GCAL_PREFIX,
  calendarIdOf,
  googleInput,
  googlePatch,
  mergeCalendars,
  sameSynced,
  toCalEvent,
  type GCalendar,
  type GEvent,
  type ServerCalendar,
} from './gcalMap'

/**
 * Google Calendar on the device: whether calendar access is allowed, which calendars you
 * show (synced between your devices), keeping their events in the events table, and
 * writing changes to Google first.
 */

export type GoogleAccess = 'none' | 'read' | 'full'

export interface GoogleStatus {
  /** Google sign-in is set up on the Hub server. */
  configured: boolean
  access: GoogleAccess
  email: string
  /** Gmail is connected (calendar access can be added to it). */
  gmail: boolean
  updatedAt: number
}

export interface GooglePrefs {
  /** Show Google Calendar in Hub. */
  on: boolean
  calendars: GCalendar[]
  /** Where new events go: '' = Hub, otherwise a Google calendar's id. */
  saveTo: string
  lastSync?: number
  lastError?: string
  /** "Not now" on the calendar's suggestion to connect. */
  hideHint?: boolean
}

export const DEFAULT_GOOGLE: GooglePrefs = { on: false, calendars: [], saveTo: '' }
export const NO_GOOGLE: GoogleStatus = { configured: false, access: 'none', email: '', gmail: false, updatedAt: 0 }

/** In English (msg): show it with t(OFFLINE_MSG). */
export const OFFLINE_MSG = msg('You’re offline. Google Calendar events can be changed once you’re back online.')

const STATUS_KEY = 'gcal-status'
const STALE = 5 * 60_000
const SYNC_EVERY = 15 * 60_000

/**
 * Counts changes made to Google events on this device (and hiding them). A sync that was
 * fetching meanwhile has an older list, so it starts over instead of putting it back.
 */
let localWrites = 0

/* ---------- Access ---------- */

export async function fetchGoogleStatus(): Promise<GoogleStatus> {
  const data = await serverApi<Omit<GoogleStatus, 'updatedAt'>>('/gcal/status')
  const status = { ...data, updatedAt: Date.now() }
  await db.kv.put({ key: STATUS_KEY, value: status })
  return status
}

/** Calendar access (saved on the device, checked again when a few minutes old). */
export function useGoogleStatus(): { status: GoogleStatus; refresh: () => Promise<void>; error: string } {
  const [status] = useSetting<GoogleStatus>(STATUS_KEY, NO_GOOGLE)
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    if (!PUSH_URL || !navigator.onLine) return
    try {
      await fetchGoogleStatus()
      setError('')
    } catch (e) {
      setError(errorText(e))
    }
  }, [])
  useEffect(() => {
    if (Date.now() - status.updatedAt > STALE) void refresh()
  }, [status.updatedAt, refresh])
  return { status, refresh, error }
}

export function useGooglePrefs() {
  return usePref<GooglePrefs>('gcal', DEFAULT_GOOGLE)
}

/** Opens Google's screen to add calendar access; it comes back to the Calendar. */
export async function allowCalendarAccess(): Promise<void> {
  requireOnline()
  const { url } = await serverApi<{ url: string }>('/gcal/start', 'POST', { returnTo: location.origin + location.pathname })
  location.href = url
}

/** After calendar access is allowed: fetch the calendars and start showing them. */
export async function turnOnGoogle(): Promise<void> {
  await refreshCalendars()
  await setPref<GooglePrefs>('gcal', { on: true, lastError: undefined })
  await syncGoogle()
}

/** Stops showing Google Calendar (and tells the server to stop using it). */
export async function turnOffGoogle(): Promise<{ revoked: boolean }> {
  const prefs = await getPref<GooglePrefs>('gcal', DEFAULT_GOOGLE)
  await setPref<GooglePrefs>('gcal', { on: false, saveTo: prefs.calendars.some((c) => c.id === prefs.saveTo) ? '' : prefs.saveTo, lastSync: undefined, lastError: undefined })
  localWrites++
  await db.events.where('feedId').startsWith(GCAL_PREFIX).delete()
  const res = await serverApi<{ ok: boolean; revoked: boolean }>('/gcal', 'DELETE')
  await fetchGoogleStatus().catch(() => {})
  return res
}

/** Hides Google Calendar on your devices but keeps access, so it can come back in a tap. */
export async function hideGoogle(): Promise<void> {
  await setPref<GooglePrefs>('gcal', { on: false, lastError: undefined })
  localWrites++
  await db.events.where('feedId').startsWith(GCAL_PREFIX).delete()
}

export async function refreshCalendars(): Promise<GCalendar[]> {
  const { calendars } = await serverApi<{ calendars: ServerCalendar[] }>('/gcal/calendars')
  const prefs = await getPref<GooglePrefs>('gcal', DEFAULT_GOOGLE)
  const merged = mergeCalendars(prefs.calendars, calendars)
  await setPref<GooglePrefs>('gcal', { calendars: merged })
  return merged
}

export async function setCalendarShown(id: string, on: boolean): Promise<void> {
  const prefs = await getPref<GooglePrefs>('gcal', DEFAULT_GOOGLE)
  await setPref<GooglePrefs>('gcal', {
    calendars: prefs.calendars.map((c) => (c.id === id ? { ...c, on } : c)),
    saveTo: !on && prefs.saveTo === id ? '' : prefs.saveTo,
  })
  if (on) await syncGoogle({ only: [id] })
  else {
    localWrites++
    await db.events.where('feedId').equals(GCAL_PREFIX + id).delete()
  }
}

/* ---------- Keeping events in step ---------- */

/** Events kept from Google: a month back to six months ahead. */
export function googleWindow(now: Date): [Date, Date] {
  const today = startOfDay(now)
  return [addDays(today, -31), addDays(today, 183)]
}

let running: Promise<void> = Promise.resolve()

/**
 * Brings the shown calendars' events into Hub for a time range (by default the usual
 * window): new and changed ones are saved, ones gone from Google removed. One sync at a time.
 */
export function syncGoogle(opts: { from?: Date; to?: Date; only?: string[] } = {}): Promise<void> {
  const next = running.then(() => doSync(opts))
  running = next.catch(() => {})
  return next
}

async function doSync({ from, to, only }: { from?: Date; to?: Date; only?: string[] }): Promise<void> {
  const writesBefore = localWrites
  const prefs = await getPref<GooglePrefs>('gcal', DEFAULT_GOOGLE)
  if (!prefs.on || !PUSH_URL) return
  const full = !from && !to && !only
  const [defFrom, defTo] = googleWindow(new Date())
  const f = from ?? defFrom
  const t = to ?? defTo
  const cals = prefs.calendars.filter((c) => c.on && (!only || only.includes(c.id)))
  const q = `&from=${encodeURIComponent(f.toISOString())}&to=${encodeURIComponent(t.toISOString())}`
  const results = await Promise.allSettled(cals.map((c) => serverApi<{ events: GEvent[] }>(`/gcal/events?calendar=${encodeURIComponent(c.id)}${q}`)))
  const stamp = Date.now()
  const fromK = toKey(f)
  const toK = toKey(t)
  const applied = await db.transaction('rw', db.events, async () => {
    if (localWrites !== writesBefore) return false
    for (const [i, r] of results.entries()) {
      if (r.status !== 'fulfilled') continue
      const cal = cals[i]
      const feedId = GCAL_PREFIX + cal.id
      const fresh = r.value.events.map((g) => toCalEvent(g, cal, stamp)).filter((e): e is CalEvent => !!e)
      const keep = new Set(fresh.map((e) => e.id))
      const current = await db.events.where('feedId').equals(feedId).toArray()
      const byId = new Map(current.map((e) => [e.id, e]))
      // `t` is a midnight Google stops at, so that day itself wasn't fetched.
      const stale = current.filter((e) => e.date < toK && (e.endDate ?? e.date) >= fromK && !keep.has(e.id)).map((e) => e.id)
      if (stale.length) await db.events.bulkDelete(stale)
      const changed = fresh.filter((e) => {
        const old = byId.get(e.id)
        return !old || !sameSynced(old, e)
      })
      if (changed.length) await db.events.bulkPut(changed.map((e) => ({ ...e, createdAt: byId.get(e.id)?.createdAt ?? e.createdAt })))
    }
    // Calendars no longer shown (or gone from Google): their events go.
    const shown = new Set(prefs.calendars.filter((c) => c.on).map((c) => GCAL_PREFIX + c.id))
    const orphans = await db.events
      .where('feedId')
      .startsWith(GCAL_PREFIX)
      .filter((e) => !shown.has(e.feedId!))
      .primaryKeys()
    if (orphans.length) await db.events.bulkDelete(orphans)
    return true
  })
  // Fetched again here, not queued: createGoogleEvent waits for the queue.
  if (!applied) return doSync({ from, to, only })
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
  if (failed?.reason instanceof ApiError && failed.reason.status === 409) await fetchGoogleStatus().catch(() => {})
  if (full || failed) await setPref<GooglePrefs>('gcal', { ...(full ? { lastSync: Date.now() } : {}), lastError: failed ? errorText(failed.reason) : undefined })
  if (failed) throw failed.reason
}

/** Syncs when the last one is a while ago (call on open, and from the background tick). */
export async function syncGoogleIfDue(force = false): Promise<void> {
  if (!PUSH_URL || !navigator.onLine) return
  const prefs = await getPref<GooglePrefs>('gcal', DEFAULT_GOOGLE)
  if (!prefs.on) return
  if (!force && prefs.lastSync && Date.now() - prefs.lastSync < SYNC_EVERY) return
  await refreshCalendars().catch(() => {})
  await syncGoogle()
}

const fetched = new Map<string, number>()

/** Looking at days outside the usual window (far ahead, or back): fetch just those. */
export async function ensureGoogleRange(first: string, last: string): Promise<void> {
  if (!PUSH_URL || !navigator.onLine) return
  const prefs = await getPref<GooglePrefs>('gcal', DEFAULT_GOOGLE)
  if (!prefs.on) return
  const [f, t] = googleWindow(new Date())
  if (first >= toKey(f) && last < toKey(t)) return
  const k = `${first}|${last}`
  if (Date.now() - (fetched.get(k) ?? 0) < SYNC_EVERY) return
  fetched.set(k, Date.now())
  await syncGoogle({ from: fromKey(first), to: addDays(fromKey(last), 1) }).catch(() => fetched.delete(k))
}

/* ---------- Changing events (Google first) ---------- */

export function timeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

function requireOnline() {
  if (!navigator.onLine) throw new Error(t(OFFLINE_MSG))
}

async function calendarFor(id: string): Promise<GCalendar> {
  const prefs = await getPref<GooglePrefs>('gcal', DEFAULT_GOOGLE)
  const cal = prefs.calendars.find((c) => c.id === id)
  if (!cal) throw new Error(t('That Google calendar isn’t shown in {app} any more.', { app: APP_NAME }))
  return cal
}

async function writeCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) await fetchGoogleStatus().catch(() => {})
    throw e
  }
}

/** Adds an event to a Google calendar; returns it as saved (null for a repeating one, which arrives with the next sync). */
export async function createGoogleEvent(calendarId: string, ev: CalEvent): Promise<CalEvent | null> {
  requireOnline()
  const cal = await calendarFor(calendarId)
  const { event } = await writeCall(() => serverApi<{ event: GEvent }>('/gcal/events', 'POST', { calendar: calendarId, event: googleInput(ev, timeZone()) }))
  if (ev.repeat) {
    // Google sends back the series; its occurrences come from a sync.
    await syncGoogle({ only: [calendarId] }).catch(() => {})
    return null
  }
  const saved = toCalEvent(event, cal, Date.now())
  if (saved) {
    localWrites++
    await db.events.put(saved)
  }
  return saved
}

/** Changes a Google event (one occurrence, for a repeating one) and saves what Google sends back. */
export async function updateGoogleEvent(before: CalEvent, after: CalEvent): Promise<CalEvent> {
  requireOnline()
  const calendarId = calendarIdOf(before)
  if (!calendarId || !before.externalId) throw new Error(t('That isn’t a Google Calendar event.'))
  const patch = googlePatch(before, after, timeZone())
  if (!patch) return before
  const cal = await calendarFor(calendarId)
  const { event } = await writeCall(() => serverApi<{ event: GEvent }>('/gcal/events', 'PUT', { calendar: calendarId, id: before.externalId, event: patch }))
  const saved = toCalEvent(event, cal, Date.now())
  if (!saved) throw new Error(t('Google Calendar sent back something {app} didn’t understand.', { app: APP_NAME }))
  // putOwn: an event still under its old id (see lib/privateId.ts) doesn't stay behind as a copy.
  localWrites++
  await putOwn(db.events, { ...saved, createdAt: before.createdAt })
  return saved
}

export async function deleteGoogleEvent(ev: CalEvent): Promise<void> {
  requireOnline()
  const calendarId = calendarIdOf(ev)
  if (!calendarId || !ev.externalId) throw new Error(t('That isn’t a Google Calendar event.'))
  await writeCall(() => serverApi(`/gcal/events?calendar=${encodeURIComponent(calendarId)}&id=${encodeURIComponent(ev.externalId!)}`, 'DELETE'))
  localWrites++
  await db.events.delete(ev.id)
}

export function errorText(e: unknown): string {
  return serverErrorMessage(e)
}
