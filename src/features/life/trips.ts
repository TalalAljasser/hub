import { addDays, differenceInCalendarDays, format, parse } from 'date-fns'
import { LOCALE, t, tn } from '../../i18n'
import type { Flight, Trip } from '../../types'

/**
 * Trips: countdowns, time zones, a packing list to start from and the reminders (pack,
 * check in, flight time). Pure functions; the screens are in Trips.tsx.
 */

const dayOf = (key: string) => parse(key, 'yyyy-MM-dd', new Date())
const keyOf = (d: Date) => format(d, 'yyyy-MM-dd')

/* ---------- Countdown ---------- */

export interface TripPhase {
  phase: 'upcoming' | 'now' | 'past'
  /** upcoming: days until it starts; now: day number (1 = first day); past: days since it ended */
  days: number
  /** Days the trip lasts, counting both ends */
  length: number
}

export function tripPhase(trip: Pick<Trip, 'start' | 'end'>, today: string): TripPhase {
  const end = trip.end && trip.end >= trip.start ? trip.end : trip.start
  const length = differenceInCalendarDays(dayOf(end), dayOf(trip.start)) + 1
  if (today < trip.start) return { phase: 'upcoming', days: differenceInCalendarDays(dayOf(trip.start), dayOf(today)), length }
  if (today <= end) return { phase: 'now', days: differenceInCalendarDays(dayOf(today), dayOf(trip.start)) + 1, length }
  return { phase: 'past', days: differenceInCalendarDays(dayOf(today), dayOf(end)), length }
}

/** "in 12 days", "Tomorrow", "Day 3 of 7", "Back 2 days ago". */
export function phaseWords(p: TripPhase): string {
  if (p.phase === 'upcoming') {
    if (p.days === 1) return t('Tomorrow')
    if (p.days < 14) return tn(p.days, 'in {n} day', 'in {n} days')
    if (p.days < 60) return tn(Math.round(p.days / 7), 'in {n} week', 'in {n} weeks')
    return tn(Math.round(p.days / 30.44), 'in {n} month', 'in {n} months')
  }
  if (p.phase === 'now') return p.length === 1 ? t('Today') : t('Day {day} of {total}', { day: p.days, total: p.length })
  return p.days === 1 ? t('Back yesterday') : p.days < 14 ? tn(p.days, 'Back {n} day ago', 'Back {n} days ago') : t('Done')
}

/**
 * "12–19 Dec", "28 Nov – 3 Dec", "30 Dec 2026 – 4 Jan 2027" (years only when not this
 * year), in the app's own date order ("Dec 12–19" in the US). `locale` is for tests.
 */
export function tripDates(trip: Pick<Trip, 'start' | 'end'>, thisYear: number, locale: string = LOCALE): string {
  const s = dayOf(trip.start)
  const e = dayOf(trip.end >= trip.start ? trip.end : trip.start)
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return ''
  const withYear = s.getFullYear() !== thisYear || e.getFullYear() !== thisYear
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) }
  if (keyOf(s) === keyOf(e)) return new Intl.DateTimeFormat(locale, { weekday: 'short', ...opts }).format(s)
  return new Intl.DateTimeFormat(locale, opts).formatRange(s, e)
}

/** Every day of the trip, first to last (at most 90). */
export function tripDays(trip: Pick<Trip, 'start' | 'end'>): string[] {
  const out: string[] = []
  const end = trip.end >= trip.start ? trip.end : trip.start
  for (let d = dayOf(trip.start); out.length < 90; d = addDays(d, 1)) {
    const k = keyOf(d)
    if (k > end) break
    out.push(k)
  }
  return out
}

/* ---------- Time zones ---------- */

/**
 * For working out offsets and comparing days, not for showing: a fixed locale whose parts
 * are always plain 0-9 digits, whatever language the device is in. Anything shown to the
 * user is formatted in the device's own locale instead.
 */
const PARTS_LOCALE = 'en-US-u-nu-latn'

export function isTimeZone(tz: string | undefined): tz is string {
  if (!tz) return false
  try {
    new Intl.DateTimeFormat(PARTS_LOCALE, { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** This device's time zone. */
export function homeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

/** Minutes the zone is ahead of UTC at that moment (e.g. 180 for Riyadh, 60 for Paris in summer). */
export function zoneOffset(tz: string, at: Date): number {
  const parts = new Intl.DateTimeFormat(PARTS_LOCALE, {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at)
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0)
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour') % 24, n('minute'), n('second'))
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000)
}

/** How far `tz` is ahead of `home` (negative: behind), in minutes. */
export function zoneDiff(tz: string, home: string, at: Date): number {
  return zoneOffset(tz, at) - zoneOffset(home, at)
}

/** "Same time as here", "3h ahead", "5h 30m behind". */
export function zoneDiffWords(minutes: number): string {
  if (minutes === 0) return t('Same time as here')
  const m = Math.abs(minutes)
  const h = Math.floor(m / 60)
  const rest = m % 60
  if (minutes > 0) return h && rest ? t('{h}h {m}m ahead', { h, m: rest }) : h ? t('{h}h ahead', { h }) : t('{m}m ahead', { m: rest })
  return h && rest ? t('{h}h {m}m behind', { h, m: rest }) : h ? t('{h}h behind', { h }) : t('{m}m behind', { m: rest })
}

/** The local clock in a zone right now, e.g. "14:05" or "2:05 pm" (the app's style). */
export function timeIn(tz: string, at: Date): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(at)
}

/** The weekday there, if it isn't the same day as here ("Thu"). */
export function otherDay(tz: string, home: string, at: Date): string | null {
  const day = (zone: string) => new Intl.DateTimeFormat(PARTS_LOCALE, { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
  return day(tz) === day(home) ? null : new Intl.DateTimeFormat(LOCALE, { timeZone: tz, weekday: 'short' }).format(at)
}

/** A wall-clock time in a zone ('yyyy-MM-ddTHH:mm') as ms since epoch; NaN if it can't be read. */
export function zonedTime(local: string, tz: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local)
  if (!m) return NaN
  const guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]))
  if (!isTimeZone(tz)) return NaN
  // Twice, so a guess that lands on the other side of a clock change settles.
  let t = guess - zoneOffset(tz, new Date(guess)) * 60_000
  t = guess - zoneOffset(tz, new Date(t)) * 60_000
  return t
}

/**
 * Which zone a flight's times are in. Flights leaving on or before the first day leave
 * from home; later ones (the way back, or hops during the trip) leave from the destination.
 * On a day trip only the first flight leaves from home.
 * Landing: back home if it's the way back, otherwise the destination.
 */
export function flightZones(trip: Pick<Trip, 'start' | 'end' | 'timezone' | 'flights'>, f: Flight, home: string): { depart: string; arrive: string } {
  const away = isTimeZone(trip.timezone) ? trip.timezone : home
  const leaves = f.departs?.slice(0, 10) ?? trip.start
  const first = trip.start === trip.end ? sortFlights(trip.flights ?? []).find((x) => x.departs)?.departs : undefined
  const outbound = leaves < trip.start || (leaves === trip.start && (!first || !f.departs || f.departs <= first))
  const homeward = !outbound && leaves >= trip.end
  return { depart: outbound ? home : away, arrive: homeward ? home : away }
}

export function flightTime(f: Flight, which: 'departs' | 'arrives', zone: string): number {
  const v = f[which]
  return v ? zonedTime(v, zone) : NaN
}

/** "UA 917 · JFK → NRT" */
export function flightTitle(f: Flight): string {
  const route = f.from && f.to ? `${f.from} → ${f.to}` : f.to ? t('to {place}', { place: f.to }) : f.from ? t('from {place}', { place: f.from }) : ''
  return [f.number, route].filter(Boolean).join(' · ') || t('Flight')
}

/** Flights in the order they leave (ones without a time last). */
export function sortFlights(flights: Flight[]): Flight[] {
  return [...flights].sort((a, b) => (a.departs ?? '9999').localeCompare(b.departs ?? '9999'))
}

/* ---------- Packing ---------- */

export interface PackingOptions {
  nights: number
  abroad: boolean
  flying: boolean
  /** Adds a prayer mat */
  muslim?: boolean
}

/** A sensible list to start from, sized to the trip (in the app's language: it becomes your list). */
export function defaultPacking(o: PackingOptions): string[] {
  const days = Math.max(1, Math.min(o.nights + 1, 7))
  const tops = Math.max(1, Math.ceil(days * 0.75))
  const out: string[] = []
  if (o.abroad) out.push(t('Passport'), t('Travel adapter'), t('Travel insurance details'), t('Bank card that works abroad'))
  if (o.flying) out.push(t('Boarding passes'), t('Liquids in a clear bag (100 ml each)'))
  out.push(t('Phone charger'), t('Wallet and keys'), t('Headphones'), t('Medication'))
  out.push(
    t('{n} × underwear', { n: days }),
    t('{n} × socks', { n: days }),
    t('{n} × tops', { n: tops }),
    o.nights >= 3 ? t('{n} × trousers or skirts', { n: 2 }) : t('Trousers or skirt'),
    t('Pyjamas'),
    t('Comfortable shoes'),
    t('Jumper or jacket'),
  )
  out.push(t('Toothbrush and toothpaste'), t('Deodorant'), t('Shampoo and shower gel'), t('Hairbrush or comb'))
  if (o.nights >= 6) out.push(t('Laundry bag'))
  if (o.flying || o.nights >= 2) out.push(t('Something to read or watch'))
  if (o.muslim) out.push(t('Prayer mat'))
  return out
}

/* ---------- Reminders ---------- */

export interface TripReminder {
  at: number
  title: string
  body: string
  url: string
  tag: string
}

const clockOf = (ms: number, tz: string) => new Intl.DateTimeFormat(LOCALE, { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(ms))

/**
 * For each trip: the evening before it starts, "pack"; a day before each flight, "check
 * in"; and on the day, three hours before each flight, its time, seat and booking. Trips
 * without flights get a "today's the day" at `morning`.
 */
export function tripReminders(trips: Trip[], now: Date, days: number, home: string, morning = '08:00', evening = '19:00'): TripReminder[] {
  const out: TripReminder[] = []
  const from = now.getTime()
  const until = from + days * 86_400_000
  const add = (r: TripReminder) => {
    if (r.at > from && r.at <= until) out.push(r)
  }
  const at = (key: string, time: string) => zonedTime(`${key}T${time}`, home)

  for (const trip of trips) {
    const place = trip.destination || trip.name
    const url = `#/life?tab=trips&trip=${trip.id}`
    const flights = sortFlights(trip.flights ?? [])
    const first = flights.find((f) => f.departs)
    const dayBefore = keyOf(addDays(dayOf(trip.start), -1))
    add({
      at: at(dayBefore, evening),
      title: t('Pack for {place}', { place }),
      body: first?.number ? t('You leave tomorrow on {flight}. Time to pack.', { flight: first.number }) : t('You leave tomorrow. Time to pack.'),
      url,
      tag: `trip-pack:${trip.id}`,
    })

    flights.forEach((f, i) => {
      if (!f.departs) return
      const zones = flightZones(trip, f, home)
      const leaves = flightTime(f, 'departs', zones.depart)
      if (!Number.isFinite(leaves)) return
      const clock = clockOf(leaves, zones.depart)
      add({
        at: leaves - 24 * 3_600_000,
        title: f.number
          ? t('Check in for {flight}', { flight: f.number })
          : f.to
            ? t('Check in for your flight to {place}', { place: f.to })
            : t('Check in for your flight'),
        body: f.from
          ? t('Online check-in is usually open now. It leaves tomorrow at {time} from {place}.', { time: clock, place: f.from })
          : t('Online check-in is usually open now. It leaves tomorrow at {time}.', { time: clock }),
        url,
        tag: `trip-checkin:${trip.id}:${i}`,
      })
      add({
        at: leaves - 3 * 3_600_000,
        title: f.number
          ? t('Flight today: {flight} at {time}', { flight: f.number, time: clock })
          : f.to
            ? t('Flight today: {time} to {place}', { time: clock, place: f.to })
            : t('Flight today: {time}', { time: clock }),
        body:
          [f.from && f.to ? `${f.from} → ${f.to}` : '', f.seat ? t('Seat {seat}', { seat: f.seat }) : '', f.booking ? t('Booking {code}', { code: f.booking }) : '']
            .filter(Boolean)
            .join(' · ') || t('Leave in good time.'),
        url,
        tag: `trip-flight:${trip.id}:${i}`,
      })
    })

    if (!first) {
      add({ at: at(trip.start, morning), title: t('Off to {place} today', { place }), body: t('Have a great trip.'), url, tag: `trip-start:${trip.id}` })
    }
  }
  return out
}
