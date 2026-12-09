import { DATA_TABLES, db, getSetting } from '../../db'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from '../../lib/prayer'
import type { Profile } from '../../lib/profile'
import { setPref } from '../../lib/prefs'
import type { MusicPrefs } from '../connect/tiles'
import { isExistingInstall, profileFromExisting, seedPatch, type InstallSnapshot } from './existing'
import { nearestPlace, searchPlaces } from './places'

/** Reads the database for existing.ts. */
async function snapshot(): Promise<InstallSnapshot> {
  const tables = DATA_TABLES.filter((t) => t !== 'prefs')
  const counts = await Promise.all(tables.map((t) => db.table(t).count()))
  const [prefs, kv] = await Promise.all([db.prefs.toCollection().primaryKeys(), db.kv.toCollection().primaryKeys()])
  return {
    counts: Object.fromEntries(tables.map((t, i) => [t, counts[i]])),
    prefs: prefs.map(String),
    kv: kv.map(String),
  }
}

/**
 * For an install from before profiles: marks setup as done and fills in the profile
 * from what's there (name from Mail, city from prayer times, music, Whoop, Apple
 * Health). Returns false (and changes nothing) for a brand-new install.
 */
export async function adoptExistingInstall(): Promise<boolean> {
  if (!isExistingInstall(await snapshot())) return false
  const [mail, prayer, music, whoop, appleDays, saved] = await Promise.all([
    db.prefs.get('mail'),
    getSetting<PrayerSettings>('prayer', DEFAULT_PRAYER),
    db.prefs.get('music'),
    db.kv.get('whoop-cache'),
    db.healthDays.filter((d) => d.source === 'apple').count(),
    db.prefs.get('profile'),
  ])
  const found = profileFromExisting({
    signName: (mail?.value as { signName?: string } | undefined)?.signName,
    prayer: hasLocation(prayer) ? prayer : { place: prayer.place },
    playlistUrls: ((music?.value as Partial<MusicPrefs> | undefined)?.playlists ?? []).map((p) => p.url),
    whoopConnected: whoop ? !!(whoop.value as { connected?: boolean }).connected : undefined,
    appleHealthDays: appleDays,
  })
  await setPref<Profile>('profile', seedPatch(saved?.value as Partial<Profile> | undefined, found))
  // The country isn't stored anywhere yet: look the city up near the saved location.
  if (found.city && typeof found.lat === 'number' && typeof found.lng === 'number') void fillCountry(found.city, found.lat, found.lng)
  return true
}

/** Best effort, in the background: the country (and time zone) for a city near a point. */
async function fillCountry(city: string, lat: number, lng: number): Promise<void> {
  try {
    const near = nearestPlace(await searchPlaces(city, 10), { lat, lng }, 100)
    if (!near) return
    const p = (await db.prefs.get('profile'))?.value as Partial<Profile> | undefined
    if (p?.country) return
    await setPref<Profile>('profile', { country: near.country, timezone: near.timezone })
  } catch {
    /* offline: it can be set in Settings */
  }
}
