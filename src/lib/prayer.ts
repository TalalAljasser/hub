import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan'
import { addDays } from 'date-fns'
import { msg, t } from '../i18n'
import { hijriMonth } from './dates'

export type MethodKey = keyof typeof CalculationMethod

/** Labels are msg() text: show them with t(m.label). */
export const METHODS: { key: MethodKey; label: string }[] = [
  { key: 'UmmAlQura', label: msg('Umm al-Qura (Makkah)') },
  { key: 'MuslimWorldLeague', label: msg('Muslim World League') },
  { key: 'Egyptian', label: msg('Egyptian General Authority') },
  { key: 'Karachi', label: msg('University of Islamic Sciences, Karachi') },
  { key: 'Dubai', label: msg('Dubai') },
  { key: 'Kuwait', label: msg('Kuwait') },
  { key: 'Qatar', label: msg('Qatar') },
  { key: 'NorthAmerica', label: msg('ISNA (North America)') },
  { key: 'MoonsightingCommittee', label: msg('Moonsighting Committee') },
  { key: 'Singapore', label: msg('Singapore') },
  { key: 'Turkey', label: msg('Diyanet (Turkey)') },
  { key: 'Tehran', label: msg('Tehran') },
]

/**
 * This device's 'prayer' setting: the calculation method and Asr time (per device), and a
 * copy of the location kept in step with the profile's (features/profile/location.ts).
 * Read the location through features/profile/useLocation.ts, which prefers the profile's.
 */
export interface PrayerSettings {
  lat?: number
  lng?: number
  place?: string
  /** ISO country code of that place, when known (so a move to another country can change the method). */
  country?: string
  method: MethodKey
  madhab: 'shafi' | 'hanafi'
}

/** Muslim World League until a location is set; then the usual method for that country (lib/autolocate.ts). */
export const DEFAULT_PRAYER: PrayerSettings = { method: 'MuslimWorldLeague', madhab: 'shafi' }

/** The default before a location came with its own method. */
const OLD_DEFAULT_METHOD: MethodKey = 'UmmAlQura'

/**
 * A location saved without a method was read with the old default (Umm al-Qura): the
 * change that keeps it, so its prayer times don't move. Null when there's nothing to keep.
 */
export function keepOldMethod(saved: Partial<PrayerSettings> | undefined): Partial<PrayerSettings> | null {
  if (!saved || saved.method || typeof saved.lat !== 'number' || typeof saved.lng !== 'number') return null
  return { method: OLD_DEFAULT_METHOD }
}

/** Where you live, from the profile (synced). */
export interface HomeLocation {
  lat?: number
  lng?: number
  city?: string
  country?: string
}

/**
 * The settings everything location-based works from: this device's method and Asr time,
 * at where you live (the profile) when that has a usable location, otherwise at this
 * device's own location.
 */
export function atHome(device: PrayerSettings, home: HomeLocation): PrayerSettings {
  if (typeof home.lat !== 'number' || typeof home.lng !== 'number') return device
  const at: PrayerSettings = { ...device, lat: home.lat, lng: home.lng, place: home.city || device.place, country: home.country || device.country }
  return hasLocation(at) ? at : device
}

export type PrayerKey = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'

export interface PrayerTime {
  key: PrayerKey
  /** In the app's language. */
  name: string
  time: Date
  /** Sunrise is shown for reference but is not a prayer. */
  isPrayer: boolean
}

const NAMES: Record<PrayerKey, string> = {
  fajr: msg('Fajr'),
  sunrise: msg('Sunrise'),
  dhuhr: msg('Dhuhr'),
  asr: msg('Asr'),
  maghrib: msg('Maghrib'),
  isha: msg('Isha'),
}

/** A usable location: a typo like latitude 515 counts as none (it would give impossible times). */
export function hasLocation(s: PrayerSettings): s is PrayerSettings & { lat: number; lng: number } {
  return typeof s.lat === 'number' && typeof s.lng === 'number' && Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180
}

/** Calculated on the device: works fully offline. */
export function prayerTimesFor(s: PrayerSettings, date: Date): PrayerTime[] | null {
  if (!hasLocation(s)) return null
  const params = CalculationMethod[s.method]()
  params.madhab = s.madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi
  // Umm al-Qura uses a 120-minute Isha interval during Ramadan.
  if (s.method === 'UmmAlQura' && hijriMonth(date) === 9) params.ishaInterval = 120
  const pt = new PrayerTimes(new Coordinates(s.lat, s.lng), date, params)
  return (['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const)
    .map((key) => ({
      key,
      name: t(NAMES[key]),
      time: pt[key],
      isPrayer: key !== 'sunrise',
    }))
    // Far north (or south) some times don't happen on some days; showing one would throw.
    .filter((p) => !Number.isNaN(p.time.getTime()))
}

/**
 * The next prayer from `now`: the earliest still to come of yesterday's, today's and tomorrow's.
 * Far north, yesterday's Maghrib and Isha can come after midnight, or there may be no Fajr.
 */
export function nextPrayer(s: PrayerSettings, now: Date = new Date()): PrayerTime | null {
  const coming = [-1, 0, 1].flatMap((n) => prayerTimesFor(s, addDays(now, n)) ?? []).filter((p) => p.isPrayer && p.time > now)
  return coming.length ? coming.reduce((a, b) => (b.time < a.time ? b : a)) : null
}

/** "2h 15m", "14m", "under a minute" */
export function countdown(to: Date, now: Date = new Date()): string {
  const mins = Math.max(0, Math.round((to.getTime() - now.getTime()) / 60000))
  if (mins < 1) return t('now')
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? t('{h}h {m}m', { h, m }) : t('{m}m', { m })
}
