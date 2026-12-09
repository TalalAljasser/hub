import { getSetting, setSetting } from '../../db'
import { methodForCountry } from '../../lib/autolocate'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from '../../lib/prayer'
import { getProfile, type Profile } from '../../lib/profile'
import { setPref } from '../../lib/prefs'
import { serverApi } from '../../lib/push'
import { checkServerAccess } from './serverAccess'
import { guessFromTimeZone, type Place } from './places'

/**
 * Where you live (the profile, synced) and where this device is (prayer times and
 * weather, per device) are kept in step: choosing a home city also points this
 * device at it, and a new device starts from your home city.
 */

/** The per-device 'auto-located' flag: once set, Hub never moves this device's location by itself. */
const AUTO_KEY = 'auto-located'

/** Points this device's prayer times and weather at a place. Keeps a calculation method you chose unless the country changed. */
export async function setDeviceLocation(place: { name: string; lat: number; lng: number; country?: string }, previousCountry?: string): Promise<void> {
  const prayer = await getSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const sameCountry = !!place.country && place.country === previousCountry && hasLocation(prayer)
  await setSetting('prayer', {
    ...prayer,
    lat: place.lat,
    lng: place.lng,
    place: place.name,
    method: place.country && !sameCountry ? methodForCountry(place.country) : prayer.method,
  } satisfies PrayerSettings)
  await setSetting(AUTO_KEY, true)
}

/** Sets your home city (synced) and, unless `device` is false, this device's location too. */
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
 * time zone ("Europe/London" → London). Null when there's nothing to go on.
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

/**
 * A device that has no location of its own yet (a new phone, say) uses your home city,
 * so prayer times and weather work straight away. Never moves a location you set.
 */
export async function applyHomeIfUnset(p: Pick<Profile, 'city' | 'country' | 'lat' | 'lng'>): Promise<boolean> {
  if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return false
  const prayer = await getSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  if (hasLocation(prayer) || (await getSetting<boolean>(AUTO_KEY, false))) return false
  await setDeviceLocation({ name: p.city, lat: p.lat, lng: p.lng, country: p.country })
  return true
}
