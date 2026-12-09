import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), with no Dexie Cloud: these tests never sync.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { db } from '../db'
import { guessCurrency, readPref, setPref, writePref, type MoneyPrefs } from './prefs'
import { DEFAULT_PROFILE, NEW_PROFILE, fillLegacyProfile, getProfile, legacyGaps, readProfile, type Profile } from './profile'

afterAll(() => vi.unstubAllEnvs())

/** What the owner of an install from before Faith and School could be switched off has saved. */
const OLD_PROFILE: Partial<Profile> = { name: 'Sam', onboarded: true, whoop: true, music: 'youtube' }

describe('defaults', () => {
  it('start with nothing turned on or connected', () => {
    expect(DEFAULT_PROFILE).toMatchObject({ faith: 'none', student: false, whoop: false, appleHealth: false, music: 'none', onboarded: false })
    expect(NEW_PROFILE).toEqual(DEFAULT_PROFILE)
  })
})

describe('readProfile', () => {
  it('gives the neutral defaults when nothing is saved', () => {
    expect(readProfile(undefined)).toEqual(DEFAULT_PROFILE)
    expect(readProfile({})).toEqual(DEFAULT_PROFILE)
  })

  it('reads an older profile without Faith and School as it always was: both on', () => {
    expect(readProfile(OLD_PROFILE)).toMatchObject({ name: 'Sam', faith: 'islam', student: true, whoop: true, music: 'youtube' })
  })

  it('keeps what was chosen', () => {
    expect(readProfile({ ...OLD_PROFILE, faith: 'none', student: false })).toMatchObject({ faith: 'none', student: false })
    expect(readProfile({ onboarded: true, faith: 'islam', student: false })).toMatchObject({ faith: 'islam', student: false })
  })

  it('never turns them on for someone in the middle of setup', () => {
    expect(readProfile({ onboarded: false, name: 'Sam' })).toMatchObject({ faith: 'none', student: false })
    expect(legacyGaps({ name: 'Sam' })).toEqual({})
  })

  it('fills only what’s missing', () => {
    expect(legacyGaps({ onboarded: true, student: false })).toEqual({ faith: 'islam' })
    expect(legacyGaps({ onboarded: true, faith: undefined, student: true })).toEqual({ faith: 'islam' })
    expect(legacyGaps({ ...OLD_PROFILE, faith: 'none', student: false })).toEqual({})
  })
})

describe('keeping an older profile as it was', () => {
  beforeEach(async () => {
    await db.prefs.clear()
  })

  it('saves the filled-in fields once, and only once', async () => {
    await writePref('profile', OLD_PROFILE)
    expect(await fillLegacyProfile()).toBe(true)
    expect(await readPref<Partial<Profile>>('profile')).toEqual({ ...OLD_PROFILE, faith: 'islam', student: true })
    expect(await fillLegacyProfile()).toBe(false)
  })

  it('keeps the main currency it was read with (the time zone’s), and never changes a saved one', async () => {
    await writePref('profile', OLD_PROFILE)
    await writePref('money', { budgets: { '': 500 } })
    await fillLegacyProfile()
    expect(await readPref<Partial<MoneyPrefs>>('money')).toEqual({ budgets: { '': 500 }, currency: guessCurrency('') })

    await db.prefs.clear()
    await writePref('profile', OLD_PROFILE)
    await writePref('money', { currency: 'JPY' })
    await fillLegacyProfile()
    expect((await readPref<Partial<MoneyPrefs>>('money'))?.currency).toBe('JPY')
  })

  it('then stays put even if the person turns them off', async () => {
    await writePref('profile', OLD_PROFILE)
    await fillLegacyProfile()
    await setPref<Profile>('profile', { faith: 'none' })
    expect(await fillLegacyProfile()).toBe(false)
    expect((await getProfile()).faith).toBe('none')
  })

  it('getProfile reads it right away and saves it in the background', async () => {
    await writePref('profile', OLD_PROFILE)
    expect(await getProfile()).toMatchObject({ faith: 'islam', student: true, whoop: true })
    await vi.waitFor(async () => expect((await readPref<Partial<Profile>>('profile'))?.faith).toBe('islam'))
  })

  it('leaves a new person’s profile (and no profile) alone', async () => {
    expect(await fillLegacyProfile()).toBe(false)
    expect(await readPref('profile')).toBeUndefined()
    await writePref('profile', { ...NEW_PROFILE, onboarded: false })
    expect(await fillLegacyProfile()).toBe(false)
    expect(await getProfile()).toMatchObject({ faith: 'none', student: false })
    expect(await readPref('money')).toBeUndefined()
  })
})
