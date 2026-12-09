import { db, setSetting } from '../../db'
import { methodForCountry } from '../../lib/autolocate'
import { hasLocation, keepOldMethod, type PrayerSettings } from '../../lib/prayer'
import { getProfile, type Profile } from '../../lib/profile'
import { setPref } from '../../lib/prefs'
import { serverApi } from '../../lib/push'
import { checkServerAccess } from './serverAccess'
import { guessFromTimeZone, type Place } from './places'
import { getDevicePrayer } from './useLocation'

/**
 * Your location is one setting: where you live, in the profile (synced, Settings → You →
 * Location). Weather, rain and prayer times read it through useLocation.ts. Each device
 * also keeps a copy in its 'prayer' setting, next to its calculation method: it's what a
 * device without a location in the profile falls back to (one set up before profiles,
 * or located from its time zone), and it's kept in step with the profile (followHome).
 */

/** The per-device 'auto-located' flag: once set, Hub never guesses this device's location again. */
const AUTO_KEY = 'auto-located'

/**
 * Points this device's copy of the location at a place. Moving to another country picks
 * that country's usual calculation method; otherwise (or when the country isn't known)
 * the method stays, as it may have been chosen by hand.
 */
export async function setDeviceLocation(place: { name: string; lat: number; lng: number; country?: string }, previousCountry?: string): Promise<void> {
  const prayer = await getDevicePrayer()
  const before = previousCountry || prayer.country
  const keepMethod = hasLocation(prayer) && (!place.country || !before || place.country === before)
  await setSetting('prayer', {
    ...prayer,
    lat: place.lat,
    lng: place.lng,
    place: place.name,
    country: place.country || prayer.country,
    method: place.country && !keepMethod ? methodForCountry(place.country) : prayer.method,
  } satisfies PrayerSettings)
  await setSetting(AUTO_KEY, true)
}

/** Sets where you live (synced) and, unless `device` is false, this device's copy too. */
export async function setHome(place: Place, opts: { device?: boolean } = {}): Promise<void> {
  const before = await getProfile()
  await setPref<Profile>('profile', { city: place.name, country: place.country, lat: place.lat, lng: place.lng, timezone: place.timezone })
  if (opts.device !== false) await setDeviceLocation(place, before.country)
}

/** A city typed by hand (no coordinates, e.g. offline): only the profile changes. */
export async function setHomeByName(city: string, country: string): Promise<void> {
  await setPref<Profile>('profile', { city: city.trim(), country, lat: undefined, lng: undefined, timezone: undefined })
}

/**
 * A first guess at where you are, without asking for permission: the Hub server's
 * guess from the connection when this account may use it, otherwise the device's
 * time zone ("Europe/Paris" → Paris). Null when there's nothing to go on.
 */
export async function guessHome(): Promise<Place | null> {
  if ((await checkServerAccess()) === 'ok') {
    try {
      const here = await serverApi<{ lat: number; lng: number; city: string; country: string; timezone?: string }>('/whereami')
      if (here.city) {
        return {
          name: here.city,
          country: (here.country || '').toUpperCase(),
          lat: Math.round(here.lat * 1e3) / 1e3,
          lng: Math.round(here.lng * 1e3) / 1e3,
          timezone: here.timezone || undefined,
        }
      }
    } catch {
      /* fall back to the time zone */
    }
  }
  return guessFromTimeZone()
}

/** About 100 m: closer than this, the copy is already in step. */
const SAME_PLACE = 0.001

/** Whether this device's copy of the location needs to move to match where you live. */
export function needsFollow(device: PrayerSettings, home: Pick<Profile, 'lat' | 'lng'>): boolean {
  if (typeof home.lat !== 'number' || typeof home.lng !== 'number') return false
  if (!hasLocation({ ...device, lat: home.lat, lng: home.lng })) return false
  if (!hasLocation(device)) return true
  return Math.abs(device.lat - home.lat) > SAME_PLACE || Math.abs(device.lng - home.lng) > SAME_PLACE
}

/**
 * Keeps this device's copy of the location at where you live: a new device starts from
 * it, and a change made on another device arrives here too. Does nothing while the
 * profile has no coordinates (the device's own location is used then).
 */
export async function followHome(p: Pick<Profile, 'city' | 'country' | 'lat' | 'lng'>): Promise<boolean> {
  if (!needsFollow(await getDevicePrayer(), p)) return false
  await setDeviceLocation({ name: p.city, lat: p.lat!, lng: p.lng!, country: p.country })
  return true
}

/**
 * A location saved on this device without a method was read with the old default (Umm
 * al-Qura): saves that method, so the new default can't move its prayer times. Once.
 */
export async function keepOldPrayerMethod(): Promise<boolean> {
  return db.transaction('rw', db.kv, async () => {
    const row = await db.kv.get('prayer')
    const patch = keepOldMethod(row?.value as Partial<PrayerSettings> | undefined)
    if (!row || !patch) return false
    await db.kv.put({ key: 'prayer', value: { ...(row.value as object), ...patch } })
    return true
  })
}
