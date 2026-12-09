import { getSetting } from '../../db'
import { useSetting } from '../../lib/hooks'
import { DEFAULT_PRAYER, atHome, hasLocation, keepOldMethod, type PrayerSettings } from '../../lib/prayer'
import { getProfile, useProfile } from '../../lib/profile'

/**
 * The one location weather, rain and prayer times work from: where you live (the profile,
 * synced, set in Settings → You → Location) when it has coordinates, otherwise this
 * device's own 'prayer' setting. The calculation method and Asr time are this device's.
 * (Kept small on purpose: lib/weather.ts and the rain forecast import it.)
 */

export interface LocationState {
  /** Prayer settings at that location */
  settings: PrayerSettings
  /** There's a usable location */
  located: boolean
  /** The profile and this device's setting have both loaded */
  loaded: boolean
}

export function useLocation(): LocationState {
  // An empty fallback keeps what's saved apart from the defaults (see devicePrayer).
  const [saved, , deviceLoaded] = useSetting<Partial<PrayerSettings>>('prayer', {})
  const [profile, , profileLoaded] = useProfile()
  const settings = atHome(devicePrayer(saved), profile)
  return { settings, located: hasLocation(settings), loaded: deviceLoaded && profileLoaded }
}

/** This device's saved 'prayer' setting over the defaults; an older location keeps the method it was read with. */
export function devicePrayer(saved: Partial<PrayerSettings> | undefined): PrayerSettings {
  return { ...DEFAULT_PRAYER, ...saved, ...keepOldMethod(saved) }
}

export async function getDevicePrayer(): Promise<PrayerSettings> {
  return devicePrayer(await getSetting<Partial<PrayerSettings> | undefined>('prayer', undefined))
}

/** useLocation's settings, outside React. */
export async function getLocation(): Promise<PrayerSettings> {
  const [device, profile] = await Promise.all([getDevicePrayer(), getProfile()])
  return atHome(device, profile)
}
