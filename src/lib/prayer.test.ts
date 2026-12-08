import { describe, expect, it } from 'vitest'
import { hasLocation, nextPrayer, prayerTimesFor } from './prayer'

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
