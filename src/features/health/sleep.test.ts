import { describe, expect, it } from 'vitest'
import { prayerTimesFor, type PrayerSettings } from '../../lib/prayer'
import { clampNeed, currentNight, hoursLabel, planNight, sleepNeed, windDownMode, windDownReminders } from './sleep'

const London: PrayerSettings = { lat: 51.5072, lng: -0.1276, method: 'MuslimWorldLeague', madhab: 'shafi' }
const nowhere: PrayerSettings = { method: 'MuslimWorldLeague', madhab: 'shafi' }
const base = { needHours: 8, lead: 30, fajr: false, prayer: nowhere, wakeTime: '07:00' }
const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const MIN = 60_000

describe('planNight before a wake time', () => {
  it('counts back your sleep need and time to fall asleep', () => {
    const p = planNight({ ...base, night: '2026-12-07' })
    expect(hm(p.bedtime)).toBe('22:45')
    expect(hm(p.windDown)).toBe('22:15')
    expect(p.bedtime.getDate()).toBe(7)
    expect(hm(p.wake)).toBe('07:00')
    expect(p.wake.getDate()).toBe(8)
    expect(p).toMatchObject({ wakeFor: 'wake', sleepHours: 8, shortBy: 0, needHours: 8 })
  })

  it('rounds down to five minutes', () => {
    const p = planNight({ ...base, night: '2026-12-07', needHours: 7.6, wakeTime: '06:40' })
    // 06:40 − 7 h 36 m − 15 m = 22:49 → 22:45
    expect(hm(p.bedtime)).toBe('22:45')
    expect(p.shortBy).toBe(0)
  })

  it('never suggests bed before 9 pm, and says how short that leaves you', () => {
    const p = planNight({ ...base, night: '2026-12-07', needHours: 9, wakeTime: '05:00' })
    expect(hm(p.bedtime)).toBe('21:00')
    expect(p.sleepHours).toBeCloseTo(7.75)
    expect(p.shortBy).toBe(75)
  })

  it('uses the wake time when there’s no prayer location', () => {
    expect(planNight({ ...base, night: '2026-12-07', fajr: true }).wakeFor).toBe('wake')
  })
})

describe('planNight before Fajr', () => {
  it('fits your need before Fajr in winter', () => {
    const p = planNight({ ...base, fajr: true, prayer: London, night: '2026-12-07' })
    const fajr = prayerTimesFor(London, new Date(2026, 11, 8))!.find((x) => x.key === 'fajr')!.time
    expect(p.wakeFor).toBe('fajr')
    expect(p.wake.getTime()).toBe(fajr.getTime())
    const ideal = fajr.getTime() - (8 * 60 + 15) * MIN
    expect(p.bedtime.getTime()).toBe(Math.floor(ideal / (5 * MIN)) * 5 * MIN)
    expect(p.shortBy).toBe(0)
  })

  it('in summer, when Fajr is early, goes to bed after Isha and says how short it falls', () => {
    const p = planNight({ ...base, fajr: true, prayer: London, night: '2026-06-20' })
    const isha = prayerTimesFor(London, new Date(2026, 5, 20))!.find((x) => x.key === 'isha')!.time
    expect(p.wakeFor).toBe('fajr')
    expect(p.bedtime.getTime()).toBeGreaterThanOrEqual(isha.getTime() + 20 * MIN)
    expect(p.shortBy).toBeGreaterThan(0)
    expect(p.sleepHours).toBeLessThan(8)
  })
})

describe('currentNight', () => {
  it('is still last night until you’re up, then tonight', () => {
    expect(currentNight(new Date(2026, 11, 8, 2, 0), base).night).toBe('2026-12-07')
    expect(currentNight(new Date(2026, 11, 8, 8, 0), base).night).toBe('2026-12-08')
    expect(currentNight(new Date(2026, 11, 8, 23, 30), base).night).toBe('2026-12-08')
  })
})

describe('sleepNeed', () => {
  it('uses Whoop’s need when on and sensible, else the setting', () => {
    expect(sleepNeed({ needHours: 8, useWhoop: true }, 7.6)).toEqual({ hours: 7.6, from: 'whoop' })
    expect(sleepNeed({ needHours: 8, useWhoop: false }, 7.6)).toEqual({ hours: 8, from: 'setting' })
    expect(sleepNeed({ needHours: 8, useWhoop: true }, 20)).toEqual({ hours: 8, from: 'setting' })
    expect(sleepNeed({ needHours: 8, useWhoop: true }, undefined)).toEqual({ hours: 8, from: 'setting' })
  })

  it('keeps the need between 4 and 12 hours', () => {
    expect(clampNeed(2)).toBe(4)
    expect(clampNeed(15)).toBe(12)
    expect(clampNeed(NaN)).toBe(8)
  })
})

describe('windDownMode', () => {
  it('has at most one wind-down reminder: a fixed bedtime wins', () => {
    expect(windDownMode('23:00', true)).toBe('fixed')
    expect(windDownMode('', true)).toBe('smart')
    expect(windDownMode('', false)).toBe('off')
  })
})

describe('windDownReminders', () => {
  it('has one per night from now, with the bedtime and why', () => {
    const now = new Date(2026, 11, 7, 23, 0)
    const r = windDownReminders(base, now, 3)
    // Tonight's (22:15) has gone, so the next two nights.
    expect(r.map((x) => x.tag)).toEqual(['wind-down-2026-12-08', 'wind-down-2026-12-09'])
    expect(new Date(r[0].at).getHours()).toBe(22)
    expect(new Date(r[0].at).getMinutes()).toBe(15)
    expect(r[0].title).toMatch(/^Wind down: bed at /)
    expect(r[0].body).toMatch(/^8 h of sleep before getting up at /)
    expect(r[0].url).toBe('#/health')
  })

  it('says how much sleep you’ll get when it can’t be enough', () => {
    const r = windDownReminders({ ...base, needHours: 9, wakeTime: '05:00' }, new Date(2026, 11, 7, 12, 0), 1)
    expect(r[0].body).toMatch(/^That gives you 7 h 45 m before/)
  })

  it('formats hours', () => {
    expect(hoursLabel(7.5)).toBe('7 h 30 m')
    expect(hoursLabel(8)).toBe('8 h')
  })
})

describe('wind-down after midnight', () => {
  it('is still ahead just after midnight', () => {
    // Up at 10:00, so bed is about 02:00 and the wind-down about 01:15.
    const r = windDownReminders({ ...base, wakeTime: '10:00' }, new Date(2026, 11, 8, 0, 10), 1)
    expect(r[0].tag).toBe('wind-down-2026-12-07')
    expect(new Date(r[0].at).getDate()).toBe(8)
  })
})
