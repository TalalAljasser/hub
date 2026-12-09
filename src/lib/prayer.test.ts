import { describe, expect, it } from 'vitest'
import { DEFAULT_PRAYER, atHome, hasLocation, keepOldMethod, nextPrayer, prayerTimesFor } from './prayer'

describe('prayerTimesFor', () => {
  it('gives the five prayers and sunrise for London', () => {
    const times = prayerTimesFor({ lat: 51.5074, lng: -0.1278, method: 'MoonsightingCommittee', madhab: 'shafi' }, new Date(2026, 11, 8))
    expect(times?.map((p) => p.key)).toEqual(['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'])
  })

  it('treats an impossible location (a typo) as no location', () => {
    expect(hasLocation({ lat: 515, lng: -0.12, method: 'UmmAlQura', madhab: 'shafi' })).toBe(false)
    expect(prayerTimesFor({ lat: 515, lng: -0.12, method: 'UmmAlQura', madhab: 'shafi' }, new Date(2026, 11, 8))).toBeNull()
  })

  it('leaves out times that don’t happen that day instead of giving invalid dates', () => {
    const arctic = { lat: 70, lng: 20, method: 'UmmAlQura' as const, madhab: 'shafi' as const }
    const times = prayerTimesFor(arctic, new Date(2026, 5, 21))!
    expect(times.length).toBeLessThan(6)
    expect(times.every((p) => !Number.isNaN(p.time.getTime()))).toBe(true)
    const next = nextPrayer(arctic, new Date(2026, 5, 21, 1))
    expect(next === null || !Number.isNaN(next.time.getTime())).toBe(true)
  })
})

describe('DEFAULT_PRAYER', () => {
  it('uses the Muslim World League until a location is set', () => {
    expect(DEFAULT_PRAYER.method).toBe('MuslimWorldLeague')
    expect(hasLocation(DEFAULT_PRAYER)).toBe(false)
  })
})

describe('keepOldMethod', () => {
  it('keeps Umm al-Qura for a location saved without a method', () => {
    expect(keepOldMethod({ lat: 48.86, lng: 2.35 })).toEqual({ method: 'UmmAlQura' })
  })

  it('leaves a chosen method, or no location, alone', () => {
    expect(keepOldMethod({ lat: 48.86, lng: 2.35, method: 'MuslimWorldLeague' })).toBeNull()
    expect(keepOldMethod({ madhab: 'hanafi' })).toBeNull()
    expect(keepOldMethod(undefined)).toBeNull()
  })
})

describe('atHome', () => {
  const device = { lat: 40.71, lng: -74.01, place: 'Here', method: 'NorthAmerica' as const, madhab: 'hanafi' as const }

  it('uses where you live, with this device’s method and Asr time', () => {
    expect(atHome(device, { lat: 48.86, lng: 2.35, city: 'Paris', country: 'FR' })).toEqual({ ...device, lat: 48.86, lng: 2.35, place: 'Paris', country: 'FR' })
  })

  it('falls back to this device’s own location', () => {
    expect(atHome(device, {})).toBe(device)
    expect(atHome(device, { city: 'Paris' })).toBe(device)
    expect(atHome(device, { lat: 948, lng: 2.35 })).toBe(device)
    expect(atHome(DEFAULT_PRAYER, {})).toBe(DEFAULT_PRAYER)
  })
})
