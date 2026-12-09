import { DATA_TABLES, db, getSetting } from '../../db'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from '../../lib/prayer'
import { keepOldCurrency, type Profile } from '../../lib/profile'
import { oldId } from '../../lib/privateId'
import { readPref, setPref } from '../../lib/prefs'
import type { MusicPrefs } from '../connect/tiles'
import { isExistingInstall, profileFromExisting, seedPatch, type InstallSnapshot } from './existing'
import { nearestPlace, searchPlaces } from './places'

/**
 * Remembered on the device itself (not in the database, which signing out and erasing
 * empty) once it has been set up or adopted: see isExistingInstall.
 */
const SET_UP_KEY = 'hub-set-up'

/** Notes that this device has been set up. */
export function rememberSetUp(): void {
  try {
    localStorage.setItem(SET_UP_KEY, '1')
  } catch {
    /* storage blocked: the other checks still apply */
  }
}

function wasSetUp(): boolean {
  try {
    return localStorage.getItem(SET_UP_KEY) === '1'
  } catch {
    return false
  }
}

/** Reads the database for existing.ts. */
async function snapshot(): Promise<InstallSnapshot> {
  const tables = DATA_TABLES.filter((t) => t !== 'prefs')
  const counts = await Promise.all(tables.map((t) => db.table(t).count()))
  const [prefs, kv, profile] = await Promise.all([db.prefs.toCollection().primaryKeys(), db.kv.toCollection().primaryKeys(), readPref<Partial<Profile>>('profile')])
  return {
    counts: Object.fromEntries(tables.map((t, i) => [t, counts[i]])),
    // Names as before private ids ('#money' → 'money').
    prefs: prefs.map((k) => oldId(String(k))),
    kv: kv.map(String),
    onboarded: profile?.onboarded,
    setUpBefore: wasSetUp(),
  }
}

/**
 * For an install from before profiles: marks setup as done and fills in the profile
 * from what's there (name from Mail, city from prayer times, music, Whoop, Apple
 * Health), with Faith, School and the currency as they always were then. Returns false
 * (and changes nothing) for a brand-new install, or one in the middle of setup.
 */
export async function adoptExistingInstall(): Promise<boolean> {
  if (!isExistingInstall(await snapshot())) return false
  const [mail, prayer, music, whoop, appleDays, saved] = await Promise.all([
    readPref<{ signName?: string }>('mail'),
    getSetting<PrayerSettings>('prayer', DEFAULT_PRAYER),
    readPref<Partial<MusicPrefs>>('music'),
    db.kv.get('whoop-cache'),
    db.healthDays.filter((d) => d.source === 'apple').count(),
    readPref<Partial<Profile>>('profile'),
  ])
  const found = profileFromExisting({
    signName: mail?.signName,
    prayer: hasLocation(prayer) ? prayer : { place: prayer.place },
    playlistUrls: (music?.playlists ?? []).map((p) => p.url),
    whoopConnected: whoop ? !!(whoop.value as { connected?: boolean }).connected : undefined,
    appleHealthDays: appleDays,
  })
  await setPref<Profile>('profile', seedPatch(saved, { faith: 'islam', student: true, ...found }))
  await keepOldCurrency()
  rememberSetUp()
  // The country isn't stored anywhere yet: look the city up near the saved location.
  if (found.city && typeof found.lat === 'number' && typeof found.lng === 'number') void fillCountry(found.city, found.lat, found.lng)
  return true
}

/** Best effort, in the background: the country (and time zone) for a city near a point. */
async function fillCountry(city: string, lat: number, lng: number): Promise<void> {
  try {
    const near = nearestPlace(await searchPlaces(city, 10), { lat, lng }, 100)
    if (!near) return
    const p = await readPref<Partial<Profile>>('profile')
    if (p?.country) return
    await setPref<Profile>('profile', { country: near.country, timezone: near.timezone })
  } catch {
    /* offline: it can be set in Settings */
  }
}
