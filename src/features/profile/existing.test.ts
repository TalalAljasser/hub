import { describe, expect, it } from 'vitest'
import { isExistingInstall, profileFromExisting, seedPatch } from './existing'

const empty = { counts: { tasks: 0, events: 0 }, prefs: [], kv: [] }

describe('isExistingInstall', () => {
  it('treats an empty install as new', () => {
    expect(isExistingInstall(empty)).toBe(false)
  })

  it('ignores what Hub saves by itself', () => {
    expect(isExistingInstall({ ...empty, prefs: ['profile'], kv: ['weather', 'auto-located', 'mail-status', 'mail-inbox:google', 'whoop-cache'] })).toBe(false)
    // The hub's streak is saved the moment the hub first opens, before setup has had a look.
    expect(isExistingInstall({ ...empty, prefs: ['profile', 'hub-streak'], kv: ['weather', 'rain-forecast', 'fx-rates'] })).toBe(false)
  })

  it('doesn’t take the reminder registration made during setup for an old install', () => {
    expect(isExistingInstall({ ...empty, prefs: ['profile'], kv: ['push', 'push-once'] })).toBe(false)
    expect(isExistingInstall({ ...empty, kv: ['push'] })).toBe(false)
  })

  it('spots data, synced settings or device settings', () => {
    expect(isExistingInstall({ ...empty, counts: { tasks: 3 } })).toBe(true)
    expect(isExistingInstall({ ...empty, prefs: ['money'] })).toBe(true)
    expect(isExistingInstall({ ...empty, kv: ['lock'] })).toBe(true)
    expect(isExistingInstall({ ...empty, kv: ['prayer'] })).toBe(true)
    expect(isExistingInstall({ ...empty, kv: ['hub-grid'] })).toBe(true)
  })

  it('never adopts once setup has started, or on a device set up before', () => {
    // Setup saves the location, money and name as it goes: that isn't an old install.
    const halfSetUp = { counts: { tasks: 0 }, prefs: ['profile', 'money', 'mail'], kv: ['prayer', 'auto-located'] }
    expect(isExistingInstall(halfSetUp)).toBe(true)
    expect(isExistingInstall({ ...halfSetUp, onboarded: false })).toBe(false)
    // Signed out: the device keeps its lock, location and layout, but the person may be new.
    const signedOut = { ...empty, kv: ['lock', 'prayer', 'hub-grid', 'push'] }
    expect(isExistingInstall({ ...signedOut, setUpBefore: true })).toBe(false)
    expect(isExistingInstall({ ...empty, counts: { tasks: 3 }, setUpBefore: true })).toBe(false)
    // A profile from before setup existed (no flag) still counts.
    expect(isExistingInstall({ ...empty, counts: { tasks: 3 }, onboarded: undefined })).toBe(true)
  })
})

describe('profileFromExisting', () => {
  it('fills in what it can', () => {
    expect(
      profileFromExisting({
        signName: '  Sam Smith ',
        prayer: { lat: 53.8, lng: -1.55, place: 'Leeds' },
        playlistUrls: ['https://example.com', 'https://open.spotify.com/playlist/1'],
        whoopConnected: false,
        appleHealthDays: 4,
      }),
    ).toEqual({ name: 'Sam', city: 'Leeds', lat: 53.8, lng: -1.55, music: 'spotify', whoop: false, appleHealth: true })
  })

  it('leaves out what it doesn’t know', () => {
    expect(profileFromExisting({ prayer: { place: 'My location' } })).toEqual({})
    expect(profileFromExisting({ signName: '' })).toEqual({})
  })
})

describe('seedPatch', () => {
  it('marks setup done and fills gaps only', () => {
    expect(seedPatch(undefined, { name: 'Sam', city: 'Leeds' })).toEqual({ onboarded: true, name: 'Sam', city: 'Leeds' })
    expect(seedPatch({ name: 'Samira', city: '' }, { name: 'Sam', city: 'Leeds' })).toEqual({ onboarded: true, city: 'Leeds' })
  })
})
