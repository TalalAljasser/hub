import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), with no Dexie Cloud: these tests never sync.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { db, getSetting, setSetting } from '../../db'
import { DEFAULT_PRAYER, type PrayerSettings } from '../../lib/prayer'
import { writePref } from '../../lib/prefs'
import { followHome, keepOldPrayerMethod, needsFollow, setDeviceLocation, setHome } from './location'
import { getLocation } from './useLocation'

afterAll(() => vi.unstubAllEnvs())

const PARIS = { name: 'Paris', country: 'FR', lat: 48.8566, lng: 2.3522, timezone: 'Europe/Paris' }
const LYON = { name: 'Lyon', country: 'FR', lat: 45.764, lng: 4.8357 }
const CAIRO = { name: 'Cairo', country: 'EG', lat: 30.0444, lng: 31.2357 }

const device = () => getSetting<PrayerSettings | undefined>('prayer', undefined)

describe('needsFollow', () => {
  const here = { ...DEFAULT_PRAYER, lat: 48.8566, lng: 2.3522 }

  it('moves a device that has no location, or one somewhere else', () => {
    expect(needsFollow(DEFAULT_PRAYER, { lat: 48.8566, lng: 2.3522 })).toBe(true)
    expect(needsFollow(here, { lat: 45.764, lng: 4.8357 })).toBe(true)
  })

  it('leaves it when it’s already there, or there’s no home to follow', () => {
    expect(needsFollow(here, { lat: 48.8569, lng: 2.3524 })).toBe(false)
    expect(needsFollow(here, {})).toBe(false)
    expect(needsFollow(here, { lat: 948, lng: 2 })).toBe(false)
  })
})

describe('one location', () => {
  beforeEach(async () => {
    await Promise.all([db.prefs.clear(), db.kv.clear()])
  })

  it('prefers where you live, and falls back to this device’s own', async () => {
    expect(await getLocation()).toEqual(DEFAULT_PRAYER)
    await setSetting('prayer', { ...DEFAULT_PRAYER, lat: 30.0444, lng: 31.2357, place: 'Cairo' })
    expect(await getLocation()).toMatchObject({ lat: 30.0444, place: 'Cairo' })
    await writePref('profile', { onboarded: true, city: 'Paris', country: 'FR', lat: 48.8566, lng: 2.3522 })
    expect(await getLocation()).toMatchObject({ lat: 48.8566, lng: 2.3522, place: 'Paris' })
  })

  it('setting where you live moves this device too, with the country’s method', async () => {
    await setHome(PARIS)
    expect(await device()).toMatchObject({ lat: PARIS.lat, place: 'Paris', country: 'FR', method: 'MuslimWorldLeague' })
    await setHome(CAIRO)
    expect(await device()).toMatchObject({ place: 'Cairo', country: 'EG', method: 'Egyptian' })
  })

  it('keeps a method chosen by hand within the same country, or when the country isn’t known', async () => {
    await setDeviceLocation(PARIS)
    await setSetting('prayer', { ...(await device()), method: 'Karachi' })
    await setDeviceLocation(LYON)
    expect((await device())?.method).toBe('Karachi')
    // An older location saved without its country.
    await setSetting('prayer', { lat: 1, lng: 2, method: 'Turkey', madhab: 'shafi' })
    await setDeviceLocation(CAIRO)
    expect((await device())?.method).toBe('Turkey')
  })

  it('a device follows a home set on another device, once', async () => {
    await setSetting('prayer', { ...DEFAULT_PRAYER, lat: 30.0444, lng: 31.2357, place: 'Cairo', country: 'EG', method: 'Egyptian' })
    const home = { city: 'Paris', country: 'FR', lat: PARIS.lat, lng: PARIS.lng }
    expect(await followHome(home)).toBe(true)
    expect(await device()).toMatchObject({ lat: PARIS.lat, place: 'Paris', country: 'FR', method: 'MuslimWorldLeague' })
    expect(await followHome(home)).toBe(false)
    expect(await followHome({ city: 'Paris', country: 'FR' })).toBe(false)
  })

  it('an older location saved without a method keeps the one it was read with', async () => {
    await setSetting('prayer', { lat: 30.0444, lng: 31.2357, place: 'Cairo' })
    expect((await getLocation()).method).toBe('UmmAlQura')
    expect(await keepOldPrayerMethod()).toBe(true)
    expect(await device()).toEqual({ lat: 30.0444, lng: 31.2357, place: 'Cairo', method: 'UmmAlQura' })
    expect(await keepOldPrayerMethod()).toBe(false)
  })
})
