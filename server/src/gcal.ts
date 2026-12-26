/**
 * Google Calendar, both ways: your calendars, their events in a time range (repeats
 * expanded into single occurrences), and creating, changing and deleting events. It uses
 * the Google sign-in Gmail uses (mail.ts), with calendar access added on top (incremental
 * consent), so connecting needs no new redirect URL. The Google Cloud project needs the
 * Google Calendar API turned on.
 */
import { calendarAccess, forgetGoogle, googleAccessToken, googleTokens, hasGmail, htmlToText, mailConfigured, mailStart, patchGoogleTokens } from './mail'
import { providerOpen } from './providers'
import { HttpError, json, parseJson, readBody, type Env } from './util'

const GCAL = 'https://www.googleapis.com/calendar/v3'
/** Pages of up to 2,500 events each; more than that in one range isn't a calendar Hub can show anyway. */
const MAX_PAGES = 4
const DAY = 86_400_000
const EVENT_FIELDS =
  'nextPageToken,items(id,status,summary,description,location,start,end,recurringEventId,htmlLink,colorId,organizer,guestsCanModify,locked,eventType)'
const LIST_FIELDS = 'nextPageToken,items(id,summary,summaryOverride,backgroundColor,accessRole,primary,selected,deleted)'

export interface GCalendar {
  id: string
  name: string
  /** Its colour in Google Calendar, e.g. #039be5 */
  hex: string
  /** You can add and change events in it. */
  canEdit: boolean
  primary: boolean
  /** Shown in Google Calendar itself (a good default for Hub too). */
  selected: boolean
}

/** One event as the app gets it. */
export interface GEvent {
  id: string
  title: string
  allDay: boolean
  /** yyyy-MM-dd for all-day events (end is the day after the last), otherwise an RFC 3339 time. */
  start: string
  end: string
  location?: string
  notes?: string
  /** Opens it in Google Calendar. */
  link?: string
  /** One occurrence of a repeating event: the series' id. */
  seriesId?: string
  /** Google's event colour (1–11); missing means the calendar's colour. */
  colorId?: string
  /** You can't change it (an invitation from someone else, a birthday…). */
  readOnly?: boolean
}

interface RawTime {
  date?: string
  dateTime?: string
  timeZone?: string
}

interface RawEvent {
  id?: string
  status?: string
  summary?: string
  description?: string
  location?: string
  start?: RawTime
  end?: RawTime
  recurringEventId?: string
  htmlLink?: string
  colorId?: string
  organizer?: { email?: string; self?: boolean }
  guestsCanModify?: boolean
  locked?: boolean
  eventType?: string
}

/** Routes under /gcal (behind device sign-in). Null when nothing here matches. */
export async function gcalRoute(req: Request, env: Env, origin: string): Promise<Response | null> {
  const url = new URL(req.url)
  const m = req.method
  switch (url.pathname) {
    case '/gcal/status':
      if (m === 'GET') return gcalStatus(env)
      break
    case '/gcal/start':
      if (m === 'POST') {
        if (!mailConfigured(env, 'google')) throw new HttpError(503, 'Google isn’t set up on the Hub server yet.')
        return mailStart(env, origin, 'google', parseJson(await readBody(req)), 'calendar')
      }
      break
    case '/gcal':
      if (m === 'DELETE') return gcalDisconnect(env)
      break
    case '/gcal/calendars':
      if (m === 'GET') return json({ calendars: await listCalendars(env) })
      break
    case '/gcal/events':
      if (m === 'GET') return json(await listEvents(env, url.searchParams))
      if (m === 'POST') return json({ event: await createEvent(env, parseJson(await readBody(req))) })
      if (m === 'PUT') return json({ event: await updateEvent(env, parseJson(await readBody(req))) })
      if (m === 'DELETE') return json(await deleteEvent(env, url.searchParams))
      break
  }
  return null
}

/* ---------- Connecting ---------- */

/** Whether calendar access is allowed ('none', 'read' or 'full') and with which account. */
async function gcalStatus(env: Env): Promise<Response> {
  const t = await googleTokens(env)
  const access = calendarAccess(t)
  // Not open to this user yet (providers.ts), and not allowed already: shown as not set up.
  const configured = mailConfigured(env, 'google') && (providerOpen(env, 'gcal') || access !== 'none')
  return json({ configured, access, email: t?.email ?? '', gmail: !!t && hasGmail(t) })
}

/**
 * Stop using Google Calendar. Google can't take back one permission on its own, so when
 * Gmail shares the sign-in Hub just stops using the calendar; otherwise the sign-in is
 * handed back to Google.
 */
async function gcalDisconnect(env: Env): Promise<Response> {
  const t = await googleTokens(env)
  if (!t) return json({ ok: true, revoked: false })
  if (hasGmail(t)) {
    await patchGoogleTokens(env, { calendarOff: true })
    return json({ ok: true, revoked: false })
  }
  await forgetGoogle(env)
  return json({ ok: true, revoked: true })
}

/* ---------- Talking to Google ---------- */

const CAL_SCOPE = /^https:\/\/www\.googleapis\.com\/auth\/calendar/

async function calendarToken(env: Env, force = false): Promise<string> {
  try {
    return await googleAccessToken(env, force)
  } catch (e) {
    if (e instanceof HttpError && e.status === 409) throw new HttpError(409, 'Google needs connecting again. Allow calendar access again.')
    throw e
  }
}

/** Calls the Calendar API, refreshing the sign-in once if it has just expired. */
async function gapi<T>(env: Env, path: string, init: RequestInit = {}, write = false): Promise<T> {
  const t = await googleTokens(env)
  const access = calendarAccess(t)
  if (access === 'none') throw new HttpError(409, 'Allow calendar access first.')
  if (write && access !== 'full') throw new HttpError(403, 'Hub can only look at your Google Calendar. Allow calendar access again and tick the box to edit events.')
  let token = await calendarToken(env)
  const call = () => fetch(`${GCAL}${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } })
  let res = await call()
  if (res.status === 401) {
    token = await calendarToken(env, true)
    res = await call()
  }
  if (res.status === 204) return {} as T
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; errors?: { reason?: string }[] } }
  if (res.ok) return data
  const msg = data.error?.message ?? ''
  const reason = data.error?.errors?.map((e) => e.reason).join(' ') ?? ''
  console.warn('gcal api', res.status, reason, msg.slice(0, 200))
  if (res.status === 403 && /insufficient authentication scopes|SCOPE_INSUFFICIENT/i.test(msg)) {
    // The calendar permission was taken away in the Google account: ask for it again.
    await patchGoogleTokens(env, { scopes: (t?.scopes ?? '').split(/\s+/).filter((s) => s && !CAL_SCOPE.test(s)).join(' ') })
    throw new HttpError(409, 'Google Calendar needs allowing again.')
  }
  if (/accessNotConfigured|SERVICE_DISABLED|has not been used in project/i.test(`${reason} ${msg}`)) {
    throw new HttpError(503, 'The Google Calendar API isn’t turned on for the Hub server yet.')
  }
  if (res.status === 429 || /rateLimitExceeded|quotaExceeded/i.test(reason)) throw new HttpError(503, 'Google Calendar is busy. Try again in a minute.')
  if (res.status === 403) throw new HttpError(403, write ? 'Google Calendar didn’t allow that change: you may only be able to view this calendar or event.' : 'Google Calendar didn’t allow that.')
  if (res.status === 404 || res.status === 410) throw new HttpError(404, 'That’s no longer in Google Calendar.')
  if (res.status === 400) throw new HttpError(400, `Google Calendar couldn’t save that${msg ? `: ${msg.slice(0, 200)}` : '.'}`)
  throw new HttpError(502, `Google Calendar answered ${res.status}. Try again in a moment.`)
}

const enc = encodeURIComponent
const jsonInit = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/* ---------- Reading ---------- */

async function listCalendars(env: Env): Promise<GCalendar[]> {
  const out: GCalendar[] = []
  let page: string | undefined
  for (let i = 0; i < MAX_PAGES; i++) {
    const q = new URLSearchParams({ maxResults: '250', fields: LIST_FIELDS })
    if (page) q.set('pageToken', page)
    const data = await gapi<{
      items?: { id?: string; summary?: string; summaryOverride?: string; backgroundColor?: string; accessRole?: string; primary?: boolean; selected?: boolean; deleted?: boolean }[]
      nextPageToken?: string
    }>(env, `/users/me/calendarList?${q}`)
    for (const c of data.items ?? []) {
      // Free/busy-only calendars have no event details to show.
      if (!c.id || c.deleted || c.accessRole === 'freeBusyReader') continue
      out.push({
        id: c.id,
        name: (c.summaryOverride || c.summary || c.id).trim(),
        hex: c.backgroundColor ?? '',
        canEdit: c.accessRole === 'owner' || c.accessRole === 'writer',
        primary: !!c.primary,
        selected: !!c.selected,
      })
    }
    page = data.nextPageToken
    if (!page) break
  }
  return out.sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name))
}

async function listEvents(env: Env, q: URLSearchParams): Promise<{ events: GEvent[]; more: boolean }> {
  const calendar = validCalendarId(q.get('calendar'))
  const { timeMin, timeMax } = validRange(q.get('from'), q.get('to'))
  const events: GEvent[] = []
  let page: string | undefined
  for (let i = 0; i < MAX_PAGES; i++) {
    const p = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '2500', fields: EVENT_FIELDS })
    if (page) p.set('pageToken', page)
    const data = await gapi<{ items?: RawEvent[]; nextPageToken?: string }>(env, `/calendars/${enc(calendar)}/events?${p}`)
    for (const it of data.items ?? []) {
      const g = toGEvent(it, calendar)
      if (g) events.push(g)
    }
    page = data.nextPageToken
    if (!page) return { events, more: false }
  }
  return { events, more: true }
}

/** Google's event → what the app needs. Cancelled ones and "working location" markers are left out. */
export function toGEvent(it: RawEvent, calendarId: string): GEvent | null {
  const start = it.start?.date ?? it.start?.dateTime
  if (!it.id || !start || it.status === 'cancelled' || it.eventType === 'workingLocation') return null
  const org = it.organizer
  // Yours, the calendar's own (a shared calendar you can edit), or guests may change it.
  const editable = !org || !!org.self || org.email?.toLowerCase() === calendarId.toLowerCase() || !!it.guestsCanModify
  const readOnly = !editable || !!it.locked || it.eventType === 'birthday' || it.eventType === 'fromGmail'
  const raw = it.description?.trim()
  const notes = raw ? (/<[a-z][\s\S]*>/i.test(raw) ? htmlToText(raw) : raw).slice(0, 8000) : ''
  const out: GEvent = {
    id: it.id,
    title: it.summary?.trim() || 'No title',
    allDay: !!it.start?.date,
    start,
    end: it.end?.date ?? it.end?.dateTime ?? start,
  }
  if (it.location?.trim()) out.location = it.location.trim()
  if (notes) out.notes = notes
  if (it.htmlLink) out.link = it.htmlLink
  if (it.recurringEventId) out.seriesId = it.recurringEventId
  if (it.colorId) out.colorId = it.colorId
  if (readOnly) out.readOnly = true
  return out
}

/* ---------- Writing ---------- */

async function createEvent(env: Env, body: Record<string, unknown>): Promise<GEvent> {
  const calendar = validCalendarId(body.calendar)
  const ev = eventBody(body.event, 'create')
  const raw = await gapi<RawEvent>(env, `/calendars/${enc(calendar)}/events?sendUpdates=none`, jsonInit('POST', ev), true)
  return toGEvent(raw, calendar) ?? fail()
}

/** Changes an event, or just one occurrence of a repeating one (its own id). */
async function updateEvent(env: Env, body: Record<string, unknown>): Promise<GEvent> {
  const calendar = validCalendarId(body.calendar)
  const id = validEventId(body.id)
  const patch = switchTimes(eventBody(body.event, 'update'))
  const raw = await gapi<RawEvent>(env, `/calendars/${enc(calendar)}/events/${enc(id)}?sendUpdates=none`, jsonInit('PATCH', patch), true)
  return toGEvent(raw, calendar) ?? fail()
}

/**
 * Google merges a change into what's there, so an event going from timed to all-day (or
 * back) would end up with both kinds of time and be refused: blank the kind not in use.
 */
function switchTimes<T extends { start?: GTime; end?: GTime }>(patch: T) {
  const only = (t: GTime) => ('date' in t && t.date ? { date: t.date, dateTime: null, timeZone: null } : { ...t, date: null })
  return { ...patch, ...(patch.start ? { start: only(patch.start) } : {}), ...(patch.end ? { end: only(patch.end) } : {}) }
}

/** Deletes an event (one occurrence, for a repeating one). Already gone counts as done. */
async function deleteEvent(env: Env, q: URLSearchParams): Promise<{ ok: true }> {
  const calendar = validCalendarId(q.get('calendar'))
  const id = validEventId(q.get('id'))
  try {
    await gapi(env, `/calendars/${enc(calendar)}/events/${enc(id)}?sendUpdates=none`, { method: 'DELETE' }, true)
  } catch (e) {
    if (!(e instanceof HttpError && e.status === 404)) throw e
  }
  return { ok: true }
}

function fail(): never {
  throw new HttpError(502, 'Google Calendar sent back something Hub didn’t understand.')
}

/* ---------- Checking what the app sends ---------- */

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

function bad(msg: string): never {
  throw new HttpError(400, msg)
}

export function validCalendarId(v: unknown): string {
  // e.g. primary, you@gmail.com, abc123@group.calendar.google.com, en.uk#holiday@group.v.calendar.google.com
  // Not "." or "..": in a URL those mean "this" and "up a level" (DELETE …/events/.. would hit the calendar itself).
  if (typeof v !== 'string' || !/^[\w.@#+%=:-]{1,256}$/.test(v) || /^\.+$/.test(v)) bad('That isn’t a calendar.')
  return v as string
}

export function validEventId(v: unknown): string {
  // Google's ids, and an occurrence's id (series id + _20261210T100000Z).
  if (typeof v !== 'string' || !/^[A-Za-z0-9_@.-]{1,1024}$/.test(v) || /^\.+$/.test(v)) bad('That isn’t an event.')
  return v as string
}

export function validDate(v: unknown, what: string): string {
  if (typeof v !== 'string' || !DATE.test(v)) bad(`${what} must be a date.`)
  const [y, mo, d] = (v as string).split('-').map(Number)
  const t = new Date(Date.UTC(y, mo - 1, d))
  if (y < 1970 || y > 2200 || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) bad(`${what} isn’t a real date.`)
  return v as string
}

export function validTime(v: unknown, what: string): string {
  if (typeof v !== 'string' || !TIME.test(v)) bad(`${what} must be a time.`)
  return v as string
}

export function validTimeZone(v: unknown): string {
  if (typeof v !== 'string' || !v || v.length > 64) bad('Missing time zone.')
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: v as string })
  } catch {
    bad('Unknown time zone.')
  }
  return v as string
}

/** A time range to list events in: at most 400 days. */
export function validRange(from: string | null, to: string | null): { timeMin: string; timeMax: string } {
  const a = Date.parse(from ?? '')
  const b = Date.parse(to ?? '')
  if (!Number.isFinite(a) || !Number.isFinite(b)) bad('from and to must be times.')
  if (b <= a) bad('to must be after from.')
  if (b - a > 400 * DAY) bad('Ask for at most 400 days at a time.')
  return { timeMin: new Date(a).toISOString(), timeMax: new Date(b).toISOString() }
}

function optText(v: unknown, what: string, max: number): string {
  if (v === null || v === undefined) return ''
  if (typeof v !== 'string') bad(`${what} must be text.`)
  if ((v as string).length > max) bad(`${what} is too long.`)
  return (v as string).trim()
}

const addDays = (key: string, n: number) => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY)

type GTime = { date: string } | { dateTime: string; timeZone: string }

export interface GoogleBody {
  summary?: string
  location?: string
  description?: string
  start?: GTime
  end?: GTime
  recurrence?: string[]
}

const WHEN_KEYS = ['date', 'endDate', 'start', 'end', 'allDay', 'timeZone']

/**
 * The app's event → Google's. For a change, only what's sent is changed; the timing
 * (date, times, all day) always comes as a whole.
 */
export function eventBody(v: unknown, mode: 'create' | 'update'): GoogleBody {
  if (!v || typeof v !== 'object' || Array.isArray(v)) bad('Expected an event.')
  const e = v as Record<string, unknown>
  const out: GoogleBody = {}
  if (mode === 'create' || 'title' in e) {
    const title = typeof e.title === 'string' ? e.title.trim() : ''
    if (!title) bad('Add a title.')
    if (title.length > 1024) bad('That title is too long.')
    out.summary = title
  }
  if ('location' in e) out.location = optText(e.location, 'The location', 1024)
  if ('notes' in e) out.description = optText(e.notes, 'The notes', 8192)
  if (mode === 'create' || WHEN_KEYS.some((k) => k in e)) Object.assign(out, eventTimes(e))
  if (e.repeat !== undefined && e.repeat !== null && e.repeat !== '') {
    if (mode === 'update') bad('Change how it repeats in Google Calendar.')
    out.recurrence = [recurrenceRule(e.repeat, e.repeatUntil, out.start!)]
  }
  if (!Object.keys(out).length) bad('Nothing to change.')
  return out
}

function eventTimes(e: Record<string, unknown>): { start: GTime; end: GTime } {
  const date = validDate(e.date, 'The date')
  const endDate = e.endDate === undefined || e.endDate === null || e.endDate === '' ? date : validDate(e.endDate, 'The end date')
  if (endDate < date) bad('It ends before it starts.')
  if (e.allDay === true) {
    if (daysBetween(date, endDate) > 366) bad('That’s longer than a year.')
    // Google's all-day end is the day after the last day.
    return { start: { date }, end: { date: addDays(endDate, 1) } }
  }
  if (e.allDay !== false) bad('Say whether it’s all day.')
  const start = validTime(e.start, 'The start time')
  const end = validTime(e.end, 'The end time')
  const timeZone = validTimeZone(e.timeZone)
  if (`${endDate}T${end}` <= `${date}T${start}`) bad('It ends before it starts.')
  if (daysBetween(date, endDate) > 31) bad('A timed event can’t run for more than a month.')
  return { start: { dateTime: `${date}T${start}:00`, timeZone }, end: { dateTime: `${endDate}T${end}:00`, timeZone } }
}

const RULES: Record<string, string> = {
  daily: 'FREQ=DAILY',
  weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
  weekly: 'FREQ=WEEKLY',
  monthly: 'FREQ=MONTHLY',
  yearly: 'FREQ=YEARLY',
}

/** Hub's repeats as an RRULE; "until" is the last day, inclusive, in the event's own time zone. */
export function recurrenceRule(repeat: unknown, until: unknown, start: GTime): string {
  if (typeof repeat !== 'string' || !Object.hasOwn(RULES, repeat)) bad('Unknown repeat.')
  let rule = `RRULE:${RULES[repeat as string]}`
  if (until !== undefined && until !== null && until !== '') {
    const u = validDate(until, 'The last repeat')
    const first = 'date' in start ? start.date : start.dateTime.slice(0, 10)
    if (u < first) bad('The repeats end before it starts.')
    rule += `;UNTIL=${'date' in start ? u.replace(/-/g, '') : utcStamp(zonedToUtc(u, '23:59:59', start.timeZone))}`
  }
  return rule
}

/** A wall-clock time in a time zone → the moment it is (handles summer time). */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi, s = 0] = time.split(':').map(Number)
  const wall = Date.UTC(y, mo - 1, d, h, mi, s)
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const offset = (ms: number) => {
    const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ms
  }
  const first = wall - offset(wall)
  return new Date(wall - offset(first))
}

const utcStamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
