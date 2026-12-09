import { getSetting, setSetting } from '../db'
import { guessFromTimeZone } from '../features/profile/places'
import { checkServerAccess } from '../features/profile/serverAccess'
import { DEFAULT_PRAYER, hasLocation, type MethodKey, type PrayerSettings } from './prayer'
import { getProfile } from './profile'
import { serverApi } from './push'

/**
 * Sets prayer times (and so the weather) to roughly where this device is, the first
 * time Hub runs here without a location. Uses the Hub server's guess from the
 * connection (city level) when this account may use the server, otherwise the
 * device's time zone (as first-run setup does), so there's no permission prompt;
 * Settings → Location → "Use my location" switches to exact GPS.
 */

interface Guess {
  lat: number
  lng: number
  city: string
  country: string
}

async function whereAmI(): Promise<Guess | null> {
  if ((await checkServerAccess()) === 'ok') {
    try {
      return await serverApi<Guess>('/whereami')
    } catch {
      /* fall back to the time zone */
    }
  }
  const p = await guessFromTimeZone()
  return p ? { lat: p.lat, lng: p.lng, city: p.name, country: p.country } : null
}

const DONE_KEY = 'auto-located'

/** The usual calculation method for a country. */
export function methodForCountry(country: string): MethodKey {
  switch (country.toUpperCase()) {
    case 'SA':
    case 'YE':
    case 'BH':
      return 'UmmAlQura'
    case 'AE':
      return 'Dubai'
    case 'KW':
      return 'Kuwait'
    case 'QA':
      return 'Qatar'
    case 'EG':
    case 'SD':
    case 'LY':
      return 'Egyptian'
    case 'TR':
      return 'Turkey'
    case 'PK':
    case 'IN':
    case 'BD':
      return 'Karachi'
    case 'US':
    case 'CA':
      return 'NorthAmerica'
    case 'SG':
    case 'MY':
    case 'ID':
      return 'Singapore'
    case 'IR':
      return 'Tehran'
    case 'GB':
    case 'IE':
      return 'MoonsightingCommittee'
    default:
      return 'MuslimWorldLeague'
  }
}

let running = false

export async function autoLocate(): Promise<boolean> {
  if (running) return false
  // First-run setup picks the home city itself; a location saved before it's done would
  // also make this device look already set up (features/profile/existing.ts).
  if (!(await getProfile()).onboarded) return false
  const prayer = await getSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  // Only once per device, and never over a location you set.
  if (hasLocation(prayer) || (await getSetting<boolean>(DONE_KEY, false))) return false
  running = true
  try {
    const here = await whereAmI()
    if (!here) return false
    await setSetting('prayer', {
      ...prayer,
      lat: Math.round(here.lat * 1000) / 1000,
      lng: Math.round(here.lng * 1000) / 1000,
      place: here.city || prayer.place,
      method: methodForCountry(here.country),
    })
    await setSetting(DONE_KEY, true)
    return true
  } finally {
    running = false
  }
}
