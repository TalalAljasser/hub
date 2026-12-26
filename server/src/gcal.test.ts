import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  eventBody,
  gcalRoute,
  recurrenceRule,
  toGEvent,
  validCalendarId,
  validDate,
  validEventId,
  validRange,
  validTimeZone,
  zonedToUtc,
} from './gcal'
import { GCAL_EVENTS_SCOPE, GCAL_READ_SCOPE, calendarAccess, hasGmail, mailCallback, mailClaim, mailList, mailStatus, type MailSignIn } from './mail'
import { takeSignIn } from './users'
import { HttpError, type Env } from './util'

const GMAIL = 'https://www.googleapis.com/auth/gmail.modify'
const BOTH = `openid email profile ${GMAIL} ${GCAL_EVENTS_SCOPE} ${GCAL_READ_SCOPE}`

const status400 = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e instanceof HttpError ? e.status : -1
  }
  return 0
}

describe('checking what the app sends', () => {
  it('accepts real calendar and event ids only', () => {
    expect(validCalendarId('primary')).toBe('primary')
    expect(validCalendarId('en.uk#holiday@group.v.calendar.google.com')).toBe('en.uk#holiday@group.v.calendar.google.com')
    expect(status400(() => validCalendarId('../../users/me'))).toBe(400)
    expect(status400(() => validCalendarId(''))).toBe(400)
    expect(status400(() => validCalendarId(42))).toBe(400)
    expect(validEventId('abc123def_20261210T100000Z')).toBe('abc123def_20261210T100000Z')
    expect(status400(() => validEventId('a/b'))).toBe(400)
    expect(status400(() => validEventId('x'.repeat(1025)))).toBe(400)
    // "." and ".." would be read as path steps in Google's URL (…/events/.. is the calendar itself).
    for (const dots of ['.', '..', '...']) {
      expect(status400(() => validEventId(dots))).toBe(400)
      expect(status400(() => validCalendarId(dots))).toBe(400)
    }
    expect(validEventId('a.b')).toBe('a.b')
  })

  it('checks dates, ranges and time zones', () => {
    expect(validDate('2028-02-29', 'Date')).toBe('2028-02-29')
    expect(status400(() => validDate('2026-02-30', 'Date'))).toBe(400)
    expect(status400(() => validDate('9/12/2026', 'Date'))).toBe(400)
    expect(validRange('2026-12-01T00:00:00Z', '2027-01-01T00:00:00Z')).toEqual({ timeMin: '2026-12-01T00:00:00.000Z', timeMax: '2027-01-01T00:00:00.000Z' })
    expect(status400(() => validRange('2027-01-01T00:00:00Z', '2026-12-01T00:00:00Z'))).toBe(400)
    expect(status400(() => validRange('2026-01-01T00:00:00Z', '2028-01-01T00:00:00Z'))).toBe(400)
    expect(status400(() => validRange(null, '2026-01-01'))).toBe(400)
    expect(validTimeZone('Europe/London')).toBe('Europe/London')
    expect(status400(() => validTimeZone('Mars/Olympus'))).toBe(400)
  })

  it('builds timed, overnight and all-day events', () => {
    expect(eventBody({ title: ' Dinner ', allDay: false, date: '2026-12-12', start: '19:00', end: '01:00', endDate: '2026-12-13', timeZone: 'Europe/London' }, 'create')).toEqual({
      summary: 'Dinner',
      start: { dateTime: '2026-12-12T19:00:00', timeZone: 'Europe/London' },
      end: { dateTime: '2026-12-13T01:00:00', timeZone: 'Europe/London' },
    })
    // Google's all-day end is the day after the last one.
    expect(eventBody({ title: 'Trip', allDay: true, date: '2026-12-20', endDate: '2026-12-22', location: 'Rome' }, 'create')).toEqual({
      summary: 'Trip',
      location: 'Rome',
      start: { date: '2026-12-20' },
      end: { date: '2026-12-23' },
    })
  })

  it('refuses events that end before they start, or have no title', () => {
    const base = { title: 'X', allDay: false, date: '2026-12-12', start: '10:00', end: '09:00', timeZone: 'Europe/London' }
    expect(status400(() => eventBody(base, 'create'))).toBe(400)
    expect(status400(() => eventBody({ ...base, end: '11:00', title: '  ' }, 'create'))).toBe(400)
    expect(status400(() => eventBody({ ...base, end: '11:00', start: '25:00' }, 'create'))).toBe(400)
    expect(status400(() => eventBody({ ...base, end: '11:00', allDay: 'yes' }, 'create'))).toBe(400)
    expect(status400(() => eventBody('nope', 'create'))).toBe(400)
  })

  it('changes only what was sent, with timing as a whole', () => {
    expect(eventBody({ title: 'New name' }, 'update')).toEqual({ summary: 'New name' })
    expect(eventBody({ location: '', notes: 'Bring cake' }, 'update')).toEqual({ location: '', description: 'Bring cake' })
    // Moving needs the whole timing, not just a date.
    expect(status400(() => eventBody({ date: '2026-12-14' }, 'update'))).toBe(400)
    expect(status400(() => eventBody({}, 'update'))).toBe(400)
    expect(status400(() => eventBody({ title: 'X', repeat: 'weekly' }, 'update'))).toBe(400)
  })

  it('turns repeats into rules, ending on the last day in the event’s time zone', () => {
    expect(recurrenceRule('weekdays', undefined, { date: '2026-12-07' })).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')
    expect(recurrenceRule('weekly', '2027-03-26', { date: '2026-12-07' })).toBe('RRULE:FREQ=WEEKLY;UNTIL=20270326')
    // 23:59:59 on 26 March in Los Angeles (summer time, UTC−7) is 06:59:59 UTC the next day.
    expect(recurrenceRule('daily', '2027-03-26', { dateTime: '2026-12-07T10:00:00', timeZone: 'America/Los_Angeles' })).toBe('RRULE:FREQ=DAILY;UNTIL=20270327T065959Z')
    expect(status400(() => recurrenceRule('fortnightly', undefined, { date: '2026-12-07' }))).toBe(400)
    expect(status400(() => recurrenceRule('toString', undefined, { date: '2026-12-07' }))).toBe(400)
    expect(status400(() => recurrenceRule('daily', '2026-01-01', { date: '2026-12-07' }))).toBe(400)
  })

  it('works out the moment a wall-clock time is, either side of summer time', () => {
    expect(zonedToUtc('2026-12-12', '19:00:00', 'Europe/London').toISOString()).toBe('2026-12-12T19:00:00.000Z')
    expect(zonedToUtc('2026-07-12', '19:00:00', 'Europe/London').toISOString()).toBe('2026-07-12T18:00:00.000Z')
    expect(zonedToUtc('2026-12-12', '10:00:00', 'Asia/Riyadh').toISOString()).toBe('2026-12-12T07:00:00.000Z')
  })
})

describe('reading Google’s events', () => {
  it('keeps what the app needs and leaves out cancelled ones', () => {
    expect(toGEvent({ id: 'a', status: 'cancelled', start: { date: '2026-12-12' } }, 'me@x.com')).toBeNull()
    expect(toGEvent({ id: 'w', eventType: 'workingLocation', start: { date: '2026-12-12' } }, 'me@x.com')).toBeNull()
    const ev = toGEvent(
      {
        id: 'b_20261212T100000Z',
        summary: 'Standup',
        description: '<p>Notes &amp; links</p>',
        start: { dateTime: '2026-12-12T10:00:00Z' },
        end: { dateTime: '2026-12-12T10:15:00Z' },
        recurringEventId: 'b',
        htmlLink: 'https://www.google.com/calendar/event?eid=x',
        organizer: { email: 'me@x.com', self: true },
        colorId: '5',
      },
      'me@x.com',
    )
    expect(ev).toEqual({
      id: 'b_20261212T100000Z',
      title: 'Standup',
      allDay: false,
      start: '2026-12-12T10:00:00Z',
      end: '2026-12-12T10:15:00Z',
      notes: 'Notes & links',
      link: 'https://www.google.com/calendar/event?eid=x',
      seriesId: 'b',
      colorId: '5',
    })
  })

  it('marks invitations from someone else as read-only', () => {
    const invite = toGEvent({ id: 'c', summary: 'Lunch', start: { date: '2026-12-12' }, end: { date: '2026-12-13' }, organizer: { email: 'friend@y.com' } }, 'me@x.com')
    expect(invite).toMatchObject({ allDay: true, readOnly: true })
    const shared = toGEvent({ id: 'd', start: { date: '2026-12-12' }, organizer: { email: 'family@group.calendar.google.com' } }, 'family@group.calendar.google.com')
    expect(shared).toMatchObject({ title: 'No title' })
    expect(shared?.readOnly).toBeUndefined()
  })
})

/* ---------- Scopes: Gmail sign-ins keep working, calendar is added on top ---------- */

describe('Google sign-in scopes', () => {
  it('treats sign-ins saved before scopes were kept as Gmail only', () => {
    expect(hasGmail({})).toBe(true)
    expect(calendarAccess({})).toBe('none')
    expect(calendarAccess({ scopes: BOTH })).toBe('full')
    expect(calendarAccess({ scopes: `${GMAIL} ${GCAL_READ_SCOPE}` })).toBe('read')
    expect(calendarAccess({ scopes: BOTH, calendarOff: true })).toBe('none')
    expect(hasGmail({ scopes: `openid ${GCAL_READ_SCOPE}` })).toBe(false)
  })

  const kv = new Map<string, string>()
  const store = {
    get: async (k: string) => kv.get(k) ?? null,
    put: async (k: string, v: string) => void kv.set(k, v),
    delete: async (k: string) => void kv.delete(k),
  }
  // Signed in (users.ts gives each request its user); the store here is that user's part.
  const env = {
    HUB: store,
    // No Claude API key of their own (mail status asks).
    DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) },
    APP_URL: 'https://app.example',
    ALLOWED_ORIGINS: 'https://app.example',
    OWNER_SUB_SHA256: 'a'.repeat(64),
    PUBLIC_PROVIDERS: 'gmail,gcal',
    GOOGLE_CLIENT_ID: 'cid',
    GOOGLE_CLIENT_SECRET: 'secret',
    user: { id: 'b'.repeat(64), owner: false, tester: false, root: store },
  } as unknown as Env
  const stored = () => JSON.parse(kv.get('mail:google') ?? 'null')
  const legacy = { access: 'tok', refresh: 'r1', expiresAt: Date.now() + 3_600_000, email: 'me@x.com', name: 'Me' }
  const req = (method: string, path: string, body?: unknown) =>
    new Request(`https://hub.example${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) })

  beforeEach(() => kv.clear())
  afterEach(() => vi.unstubAllGlobals())

  it('keeps an older Gmail sign-in working for mail, and offers calendar access', async () => {
    kv.set('mail:google', JSON.stringify(legacy))
    expect(await (await mailStatus(env)).json()).toMatchObject({ google: { connected: true, email: 'me@x.com' } })
    expect(await (await gcalRoute(req('GET', '/gcal/status'), env, 'https://hub.example'))!.json()).toEqual({
      configured: true,
      access: 'none',
      email: 'me@x.com',
      gmail: true,
    })
    await expect(gcalRoute(req('GET', '/gcal/calendars'), env, 'https://hub.example')).rejects.toMatchObject({ status: 409 })
  })

  it('asks Google for calendar access on top of what’s allowed, for the same account', async () => {
    kv.set('mail:google', JSON.stringify(legacy))
    const res = await gcalRoute(req('POST', '/gcal/start', { returnTo: 'https://app.example/' }), env, 'https://hub.example')
    const url = new URL(((await res!.json()) as { url: string }).url)
    expect(url.searchParams.get('include_granted_scopes')).toBe('true')
    expect(url.searchParams.get('scope')).toContain(GCAL_EVENTS_SCOPE)
    expect(url.searchParams.get('scope')).toContain(GCAL_READ_SCOPE)
    expect(url.searchParams.get('scope')).not.toContain('gmail')
    expect(url.searchParams.get('login_hint')).toBe('me@x.com')
    expect(url.searchParams.get('redirect_uri')).toBe('https://hub.example/mail/google/callback')
    expect(JSON.parse(kv.get(`mail-state:${url.searchParams.get('state')}`)!)).toMatchObject({ purpose: 'calendar' })
  })

  async function callback(scope: string, email = 'me@x.com', tokenScope = scope) {
    kv.set('mail-state:s1', JSON.stringify({ returnTo: 'https://app.example/', p: 'google', purpose: 'calendar', uid: 'b'.repeat(64) }))
    vi.stubGlobal('fetch', async (url: string) => {
      if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'new', refresh_token: 'r2', expires_in: 3600, scope: tokenScope })
      if (url.includes('userinfo')) return Response.json({ email, name: 'Me' })
      if (url.includes('revoke')) return new Response(null, { status: 200 })
      throw new Error(`unexpected fetch ${url}`)
    })
    const res = await mailCallback(new Request(`https://hub.example/mail/google/callback?state=s1&code=c&scope=${encodeURIComponent(scope)}`), env, 'google')
    const location = res.headers.get('Location')!
    // Back in the app, which claims it (users.ts): the user's who started it.
    const claim = /[?&]claim=([\w-]+)$/.exec(location)?.[1]
    if (!claim) return location
    expect(location).toBe(`https://app.example/#/calendar?claim=${claim}`)
    const taken = await takeSignIn(env, claim)
    if (typeof taken === 'string') return taken
    return `https://app.example/${(await mailClaim(env, taken.data as MailSignIn)).hash}`
  }

  it('comes back to the Calendar and keeps Gmail and Calendar on one sign-in', async () => {
    kv.set('mail:google', JSON.stringify(legacy))
    expect(await callback(BOTH)).toBe('https://app.example/#/calendar?gcal=connected')
    expect(stored()).toMatchObject({ access: 'new', refresh: 'r2', scopes: BOTH, email: 'me@x.com' })
    expect((await (await mailStatus(env)).json()) as object).toMatchObject({ google: { connected: true } })
  })

  it('says when the calendar box was left unticked, or only viewing was allowed', async () => {
    kv.set('mail:google', JSON.stringify(legacy))
    expect(await callback(`openid email ${GMAIL}`)).toBe('https://app.example/#/calendar?gcal=scopes')
    expect(stored()).toMatchObject({ refresh: 'r1' })
    expect(await callback(`openid email ${GMAIL} ${GCAL_READ_SCOPE}`)).toBe('https://app.example/#/calendar?gcal=readonly')
  })

  it('won’t swap your Gmail for another Google account', async () => {
    kv.set('mail:google', JSON.stringify(legacy))
    expect(await callback(BOTH, 'someone.else@y.com')).toBe('https://app.example/#/calendar?gcal=account')
    expect(stored()).toMatchObject({ refresh: 'r1', email: 'me@x.com' })
  })

  it('a calendar-only sign-in isn’t an email account', async () => {
    expect(await callback(`openid email ${GCAL_EVENTS_SCOPE} ${GCAL_READ_SCOPE}`)).toBe('https://app.example/#/calendar?gcal=connected')
    expect(((await (await mailStatus(env)).json()) as { google: { connected: boolean } }).google.connected).toBe(false)
  })

  it('stopping the calendar keeps Gmail', async () => {
    kv.set('mail:google', JSON.stringify({ ...legacy, scopes: BOTH }))
    const res = await gcalRoute(req('DELETE', '/gcal'), env, 'https://hub.example')
    expect(await res!.json()).toEqual({ ok: true, revoked: false })
    expect(calendarAccess(stored())).toBe('none')
    expect(hasGmail(stored())).toBe(true)
  })

  it('a missing Gmail permission doesn’t throw away the calendar', async () => {
    kv.set('mail:google', JSON.stringify({ ...legacy, scopes: BOTH }))
    vi.stubGlobal('fetch', async () => Response.json({ error: { message: 'Request had insufficient authentication scopes.' } }, { status: 403 }))
    await expect(mailList(env, 'google', null)).rejects.toMatchObject({ status: 409 })
    expect(stored()).not.toBeNull()
    expect(hasGmail(stored())).toBe(false)
    expect(calendarAccess(stored())).toBe('full')
  })

  it('lists a calendar’s events through the sign-in', async () => {
    kv.set('mail:google', JSON.stringify({ ...legacy, scopes: BOTH }))
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url)
      return Response.json({
        items: [
          { id: 'e1', summary: 'Gym', start: { dateTime: '2026-12-12T07:00:00Z' }, end: { dateTime: '2026-12-12T08:00:00Z' }, organizer: { self: true } },
          { id: 'e2', status: 'cancelled', start: { date: '2026-12-13' } },
        ],
      })
    })
    const res = await gcalRoute(req('GET', '/gcal/events?calendar=me%40x.com&from=2026-12-01T00:00:00Z&to=2027-01-01T00:00:00Z'), env, 'https://hub.example')
    expect(await res!.json()).toEqual({ events: [{ id: 'e1', title: 'Gym', allDay: false, start: '2026-12-12T07:00:00Z', end: '2026-12-12T08:00:00Z' }], more: false })
    expect(calls[0]).toContain('/calendars/me%40x.com/events?')
    expect(calls[0]).toContain('singleEvents=true')
  })

  it('won’t change events with view-only access', async () => {
    kv.set('mail:google', JSON.stringify({ ...legacy, scopes: `${GMAIL} ${GCAL_READ_SCOPE}` }))
    vi.stubGlobal('fetch', async () => {
      throw new Error('should not call Google')
    })
    const body = { calendar: 'primary', event: { title: 'X', allDay: true, date: '2026-12-12' } }
    await expect(gcalRoute(req('POST', '/gcal/events', body), env, 'https://hub.example')).rejects.toMatchObject({ status: 403 })
  })

  it.each([
    ['all-day', { title: 'X', allDay: true, date: '2026-12-12' }, { date: '2026-12-12', dateTime: null, timeZone: null }],
    ['timed', { title: 'X', allDay: false, date: '2026-12-12', start: '09:00', end: '10:00', timeZone: 'Europe/London' }, { dateTime: expect.any(String), timeZone: 'Europe/London', date: null }],
  ])('making an event %s clears its other kind of time', async (_, event, start) => {
    kv.set('mail:google', JSON.stringify({ ...legacy, scopes: BOTH }))
    let sent: Record<string, unknown> = {}
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body))
      return Response.json({ id: 'e1', summary: 'X', start: { date: '2026-12-12' }, end: { date: '2026-12-13' } })
    })
    await gcalRoute(req('PUT', '/gcal/events', { calendar: 'primary', id: 'e1', event }), env, 'https://hub.example')
    expect(sent.start).toEqual(start)
    expect(Object.keys(sent.end as object).sort()).toEqual(['date', 'dateTime', 'timeZone'])
  })
})
