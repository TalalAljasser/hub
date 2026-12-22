import { describe, expect, it } from 'vitest'
import type { Trip } from '../../types'
import {
  defaultPacking,
  flightTitle,
  flightZones,
  isTimeZone,
  phaseWords,
  sortFlights,
  tripDates,
  tripDays,
  tripPhase,
  tripReminders,
  zoneDiff,
  zoneDiffWords,
  zoneOffset,
  zonedTime,
} from './trips'

const trip = (over: Partial<Trip> = {}): Trip => ({
  id: 't1',
  name: 'Paris',
  destination: 'Paris',
  start: '2026-12-18',
  end: '2026-12-22',
  timezone: 'Europe/Paris',
  flights: [],
  plan: [],
  createdAt: 0,
  updatedAt: 0,
  ...over,
})

describe('countdown', () => {
  it('counts down, then counts the days, then says you are back', () => {
    expect(tripPhase(trip(), '2026-12-09')).toEqual({ phase: 'upcoming', days: 9, length: 5 })
    expect(phaseWords(tripPhase(trip(), '2026-12-09'))).toBe('in 9 days')
    expect(phaseWords(tripPhase(trip(), '2026-12-17'))).toBe('Tomorrow')
    expect(phaseWords(tripPhase(trip(), '2026-12-20'))).toBe('Day 3 of 5')
    expect(phaseWords(tripPhase(trip(), '2026-12-23'))).toBe('Back yesterday')
    expect(phaseWords(tripPhase(trip(), '2027-03-01'))).toBe('Done')
    expect(phaseWords(tripPhase(trip({ start: '2027-02-10', end: '2027-02-12' }), '2026-12-09'))).toBe('in 2 months')
  })

  it('treats an end before the start as a day trip', () => {
    expect(tripPhase(trip({ end: '2026-12-01' }), '2026-12-18')).toEqual({ phase: 'now', days: 1, length: 1 })
    expect(phaseWords(tripPhase(trip({ end: '2026-12-18' }), '2026-12-18'))).toBe('Today')
  })

  it('writes the dates in the order the locale uses', () => {
    // Intl puts thin spaces round the dash; plain spaces keep the checks readable.
    const dates = (t: Partial<Trip>, locale: string) => tripDates(trip(t), 2026, locale).replace(/\s+/g, ' ')
    expect(dates({}, 'en-GB')).toBe('18 – 22 Dec')
    expect(dates({ start: '2026-11-28', end: '2026-12-03' }, 'en-GB')).toBe('28 Nov – 3 Dec')
    expect(dates({ start: '2026-12-30', end: '2027-01-04' }, 'en-GB')).toBe('30 Dec 2026 – 4 Jan 2027')
    expect(dates({ start: '2026-12-18', end: '2026-12-18' }, 'en-GB')).toBe('Fri 18 Dec')
    expect(dates({}, 'en-US')).toBe('Dec 18 – 22')
    expect(dates({ start: '2026-12-30', end: '2027-01-04' }, 'en-US')).toBe('Dec 30, 2026 – Jan 4, 2027')
  })

  it('lists every day', () => {
    expect(tripDays(trip())).toEqual(['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'])
    expect(tripDays(trip({ start: '2026-12-31', end: '2027-01-01' }))).toEqual(['2026-12-31', '2027-01-01'])
  })
})

describe('time zones', () => {
  const winter = new Date(Date.UTC(2026, 11, 9, 12))
  const summer = new Date(Date.UTC(2026, 6, 1, 12))

  it('knows a real zone', () => {
    expect(isTimeZone('Asia/Riyadh')).toBe(true)
    expect(isTimeZone('Mars/Olympus')).toBe(false)
    expect(isTimeZone(undefined)).toBe(false)
  })

  it('works out offsets, with summer time', () => {
    expect(zoneOffset('Asia/Riyadh', winter)).toBe(180)
    expect(zoneOffset('Europe/London', winter)).toBe(0)
    expect(zoneOffset('Europe/London', summer)).toBe(60)
    expect(zoneOffset('Asia/Kolkata', winter)).toBe(330)
  })

  it('says how far ahead or behind', () => {
    expect(zoneDiff('Asia/Riyadh', 'Europe/London', winter)).toBe(180)
    expect(zoneDiffWords(180)).toBe('3h ahead')
    expect(zoneDiffWords(-300)).toBe('5h behind')
    expect(zoneDiffWords(330)).toBe('5h 30m ahead')
    expect(zoneDiffWords(0)).toBe('Same time as here')
  })

  it('turns a local wall-clock time into the right moment', () => {
    expect(zonedTime('2026-12-18T09:40', 'Europe/London')).toBe(Date.UTC(2026, 11, 18, 9, 40))
    expect(zonedTime('2026-12-18T09:40', 'Asia/Riyadh')).toBe(Date.UTC(2026, 11, 18, 6, 40))
    expect(zonedTime('2026-07-01T09:00', 'Europe/Paris')).toBe(Date.UTC(2026, 6, 1, 7, 0))
    expect(zonedTime('nonsense', 'Europe/Paris')).toBeNaN()
  })

  it('times the way out from home and the way back from the destination', () => {
    const t = trip()
    expect(flightZones(t, { departs: '2026-12-18T07:00' }, 'Europe/London')).toEqual({ depart: 'Europe/London', arrive: 'Europe/Paris' })
    expect(flightZones(t, { departs: '2026-12-22T18:00' }, 'Europe/London')).toEqual({ depart: 'Europe/Paris', arrive: 'Europe/London' })
    expect(flightZones(t, { departs: '2026-12-20T10:00' }, 'Europe/London')).toEqual({ depart: 'Europe/Paris', arrive: 'Europe/Paris' })
  })
})

describe('flights', () => {
  it('names and sorts them', () => {
    expect(flightTitle({ number: 'BA 304', from: 'LHR', to: 'CDG' })).toBe('BA 304 · LHR → CDG')
    expect(flightTitle({})).toBe('Flight')
    expect(sortFlights([{ number: 'B', departs: '2026-12-22T10:00' }, { number: 'C' }, { number: 'A', departs: '2026-12-18T10:00' }]).map((f) => f.number)).toEqual(['A', 'B', 'C'])
  })
})

describe('packing', () => {
  it('sizes clothes to the trip and adds what going abroad needs', () => {
    const list = defaultPacking({ nights: 4, abroad: true, flying: true })
    expect(list).toContain('Passport')
    expect(list).toContain('Boarding passes')
    expect(list).toContain('5 × underwear')
    expect(list).not.toContain('Laundry bag')
    expect(list).not.toContain('Prayer mat')
  })

  it('keeps a weekend at home simple and caps long trips at a week of clothes', () => {
    const short = defaultPacking({ nights: 1, abroad: false, flying: false })
    expect(short).not.toContain('Passport')
    expect(short).toContain('2 × underwear')
    const long = defaultPacking({ nights: 13, abroad: false, flying: false, muslim: true })
    expect(long).toContain('7 × underwear')
    expect(long).toContain('Laundry bag')
    expect(long).toContain('Prayer mat')
  })
})

describe('tripReminders', () => {
  const home = 'Europe/London'
  const t = trip({
    flights: [
      { number: 'BA 304', from: 'LHR', to: 'CDG', departs: '2026-12-18T09:40', seat: '12A', booking: 'XYZ123' },
      { number: 'AF 1080', from: 'CDG', to: 'LHR', departs: '2026-12-22T19:00' },
    ],
  })

  it('reminds to pack, check in and fly', () => {
    const now = new Date(Date.UTC(2026, 11, 9, 12))
    const list = tripReminders([t], now, 14, home)
    const byTag = Object.fromEntries(list.map((r) => [r.tag, r]))
    expect(byTag['trip-pack:t1'].at).toBe(Date.UTC(2026, 11, 17, 19, 0))
    expect(byTag['trip-pack:t1'].title).toBe('Pack for Paris')
    expect(byTag['trip-checkin:t1:0'].at).toBe(Date.UTC(2026, 11, 17, 9, 40))
    expect(byTag['trip-flight:t1:0'].at).toBe(Date.UTC(2026, 11, 18, 6, 40))
    expect(byTag['trip-flight:t1:0'].body).toBe('LHR → CDG · Seat 12A · Booking XYZ123')
    // The way back leaves Paris at 19:00 Paris time (18:00 in London).
    expect(byTag['trip-flight:t1:1'].at).toBe(Date.UTC(2026, 11, 22, 15, 0))
    expect(byTag['trip-start:t1']).toBeUndefined()
  })

  it('only plans inside the window and skips the past', () => {
    const now = new Date(Date.UTC(2026, 11, 18, 8))
    const list = tripReminders([t], now, 4, home)
    expect(list.map((r) => r.tag)).toEqual(['trip-checkin:t1:1'])
  })

  it('says today’s the day for a trip without flights', () => {
    const list = tripReminders([trip({ id: 't2', destination: 'the Lakes' })], new Date(Date.UTC(2026, 11, 9)), 14, home, '08:00')
    expect(list.find((r) => r.tag === 'trip-start:t2')).toMatchObject({ title: 'Off to the Lakes today', at: Date.UTC(2026, 11, 18, 8) })
  })
})

describe('day trips', () => {
  it('leaves from home and comes back from there', () => {
    const out = { departs: '2026-12-18T07:00' }
    const back = { departs: '2026-12-18T19:00' }
    const trip = { start: '2026-12-18', end: '2026-12-18', timezone: 'Europe/Paris', flights: [out, back] }
    expect(flightZones(trip, out, 'Europe/London').depart).toBe('Europe/London')
    expect(flightZones(trip, back, 'Europe/London')).toEqual({ depart: 'Europe/Paris', arrive: 'Europe/London' })
  })
})
