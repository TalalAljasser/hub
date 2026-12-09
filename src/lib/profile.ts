import Dexie from 'dexie'
import { useEffect } from 'react'
import { db } from '../db'
import { guessCurrency, readPref, updatePref, usePref, type MoneyPrefs } from './prefs'

/**
 * Who's using Hub and what they want from it. Synced (same on every device). Features
 * read this instead of assuming one person: e.g. TfL only shows for London, the music
 * buttons open the chosen app, Whoop only appears when it's turned on.
 * Which sections are on: features/profile/sections.ts (`enabledSections`, `useEnabledSections`).
 */

export type MusicApp = 'youtube' | 'spotify' | 'apple' | 'none'

export interface Profile {
  /** First name, for greetings and signing emails; '' = not given */
  name: string
  /** ISO country code where you live, e.g. FR; '' = unknown */
  country: string
  /** City, e.g. Lyon; '' = unknown */
  city: string
  /** Where that city is: the location weather, rain and prayer times use (see features/profile/useLocation.ts). */
  lat?: number
  lng?: number
  /** IANA time zone of that city, e.g. Europe/Paris */
  timezone?: string
  /** Faith features: 'islam' (prayer times, Quran, fasting…) or 'none'. Other faiths later. */
  faith: 'islam' | 'none'
  /** Shows School (courses, exams, grades, study timer). */
  student: boolean
  /** Where health numbers come from. */
  whoop: boolean
  appleHealth: boolean
  /** Which app the music buttons open. */
  music: MusicApp
  /** A second currency to show amounts in too, e.g. EUR; '' = none. (The main one is the 'money' pref.) */
  secondCurrency: string
  /** Finished the first-run setup. */
  onboarded: boolean
  /** The version of the Terms of use and Privacy policy agreed to in setup (config.ts TERMS_VERSION). */
  termsVersion?: string
  /** When they were agreed to, as an ISO date and time. */
  termsAgreedAt?: string
}

/** Where everyone starts: nothing turned on or connected until the person chooses it. */
export const DEFAULT_PROFILE: Profile = {
  name: '',
  country: '',
  city: '',
  faith: 'none',
  student: false,
  whoop: false,
  appleHealth: false,
  music: 'none',
  secondCurrency: '',
  onboarded: false,
}

/** Where first-run setup starts for someone new: the same neutral profile. */
export const NEW_PROFILE: Profile = DEFAULT_PROFILE

/**
 * A profile saved before Faith and School could be switched off has neither field: both
 * were always on then. This is what such a profile is missing, read as it was. Only for a
 * profile that's been set up: first-run setup always saves both, so one in the middle of
 * setup is never read as having them on.
 */
export function legacyGaps(saved: Partial<Profile> | null | undefined): Partial<Pick<Profile, 'faith' | 'student'>> {
  if (!saved || saved.onboarded !== true) return {}
  const out: Partial<Pick<Profile, 'faith' | 'student'>> = {}
  if (saved.faith === undefined) out.faith = 'islam'
  if (saved.student === undefined) out.student = true
  return out
}

/** The saved profile as everything reads it: defaults for what's missing, older profiles as they were. */
export function readProfile(saved: Partial<Profile> | null | undefined): Profile {
  return { ...DEFAULT_PROFILE, ...saved, ...legacyGaps(saved) }
}

/**
 * For an install from before setup: a main currency that was never saved was read from
 * the device's time zone. Saves that, so the newer guess (from the language setting)
 * can't change it. Nothing happens when one is saved.
 */
export function keepOldCurrency(): Promise<boolean> {
  return updatePref<MoneyPrefs>('money', (money) => (money?.currency ? null : { currency: guessCurrency('') }))
}

/**
 * Saves what legacyGaps fills in, so a later change of defaults can never flip an older
 * profile's sections (and keeps its currency, see keepOldCurrency). Does nothing when
 * there's nothing to fill; safe to call any number of times (and from several places at once).
 */
export function fillLegacyProfile(): Promise<boolean> {
  return db.transaction('rw', db.prefs, async () => {
    const filled = await updatePref<Profile>('profile', (saved) => {
      const gaps = legacyGaps(saved)
      return Object.keys(gaps).length ? gaps : null
    })
    if (filled) await keepOldCurrency()
    return filled
  })
}

let filling: Promise<boolean> | null = null

/** fillLegacyProfile, once at a time, on its own (never inside a caller's database transaction). */
function fillOnce(): void {
  filling ??= Dexie.ignoreTransaction(() => fillLegacyProfile())
    .catch((e: unknown) => {
      console.warn('Profile:', e)
      return false
    })
    .finally(() => {
      filling = null
    })
}

/** [profile, update, loaded]. Until it has loaded, the profile is DEFAULT_PROFILE. */
export function useProfile(): [Profile, (patch: Partial<Profile>) => Promise<void>, boolean] {
  // An empty fallback keeps what's saved apart from the defaults, so gaps can be spotted.
  const [saved, update, loaded] = usePref<Partial<Profile>>('profile', {})
  const needsFill = loaded && Object.keys(legacyGaps(saved)).length > 0
  useEffect(() => {
    if (needsFill) fillOnce()
  }, [needsFill])
  return [readProfile(saved), update, loaded]
}

export async function getProfile(): Promise<Profile> {
  const saved = await readPref<Partial<Profile>>('profile')
  if (Object.keys(legacyGaps(saved)).length) fillOnce()
  return readProfile(saved)
}

/** London-only features (TfL). */
export function inLondon(p: Pick<Profile, 'country' | 'city'>): boolean {
  return p.country.toUpperCase() === 'GB' && /london|لندن/i.test(p.city)
}
