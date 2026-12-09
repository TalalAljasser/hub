import { getPref, usePref } from './prefs'

/**
 * Who's using Hub and what they want from it. Synced (same on every device). Features
 * read this instead of assuming one person: e.g. TfL only shows for London, the music
 * buttons open the chosen app, Whoop only appears when it's turned on.
 */
export interface Profile {
  /** First name, for greetings and signing emails; '' = not given */
  name: string
  /** ISO country code where you live, e.g. GB; '' = unknown */
  country: string
  /** City, e.g. London; '' = unknown */
  city: string
  /** Faith features: 'islam' (prayer times, Quran, fasting…) or 'none'. Other faiths later. */
  faith: 'islam' | 'none'
  /** Shows School (courses, exams, grades, study timer). */
  student: boolean
  /** Where health numbers come from. */
  whoop: boolean
  appleHealth: boolean
  /** Which app the music buttons open. */
  music: 'youtube' | 'spotify' | 'apple' | 'none'
  /** A second currency to show amounts in too, e.g. SAR; '' = none. */
  secondCurrency: string
  /** Finished the first-run setup. */
  onboarded: boolean
}

export const DEFAULT_PROFILE: Profile = {
  name: '',
  country: '',
  city: '',
  faith: 'islam',
  student: true,
  whoop: true,
  appleHealth: false,
  music: 'youtube',
  secondCurrency: '',
  onboarded: false,
}

export function useProfile(): [Profile, (patch: Partial<Profile>) => Promise<void>, boolean] {
  return usePref<Profile>('profile', DEFAULT_PROFILE)
}

export function getProfile(): Promise<Profile> {
  return getPref<Profile>('profile', DEFAULT_PROFILE)
}

/** London-only features (TfL). */
export function inLondon(p: Pick<Profile, 'country' | 'city'>): boolean {
  return p.country.toUpperCase() === 'GB' && /london/i.test(p.city)
}
