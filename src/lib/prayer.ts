import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan'
import { addDays } from 'date-fns'
import { hijriMonth } from './dates'

export type MethodKey = keyof typeof CalculationMethod

export const METHODS: { key: MethodKey; label: string }[] = [
  { key: 'UmmAlQura', label: 'Umm al-Qura (Makkah)' },
  { key: 'MuslimWorldLeague', label: 'Muslim World League' },
  { key: 'Egyptian', label: 'Egyptian General Authority' },
  { key: 'Karachi', label: 'University of Islamic Sciences, Karachi' },
  { key: 'Dubai', label: 'Dubai' },
  { key: 'Kuwait', label: 'Kuwait' },
  { key: 'Qatar', label: 'Qatar' },
  { key: 'NorthAmerica', label: 'ISNA (North America)' },
  { key: 'MoonsightingCommittee', label: 'Moonsighting Committee' },
  { key: 'Singapore', label: 'Singapore' },
  { key: 'Turkey', label: 'Diyanet (Turkey)' },
  { key: 'Tehran', label: 'Tehran' },
]

export interface PrayerSettings {
  lat?: number
  lng?: number
  place?: string
  method: MethodKey
  madhab: 'shafi' | 'hanafi'
}

export const DEFAULT_PRAYER: PrayerSettings = { method: 'UmmAlQura', madhab: 'shafi' }

export type PrayerKey = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'

export interface PrayerTime {
  key: PrayerKey
  name: string
  time: Date
  /** Sunrise is shown for reference but is not a prayer. */
  isPrayer: boolean
}

const NAMES: Record<PrayerKey, string> = {
  fajr: 'Fajr',
  sunrise: 'Sunrise',
  dhuhr: 'Dhuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha',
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
      name: NAMES[key],
      time: pt[key],
      isPrayer: key !== 'sunrise',
    }))
    // Far north (or south) some times don't happen on some days; showing one would throw.
    .filter((p) => !Number.isNaN(p.time.getTime()))
}

/** The next prayer from `now`, rolling over to tomorrow's Fajr after Isha. */
export function nextPrayer(s: PrayerSettings, now: Date = new Date()): PrayerTime | null {
  const today = prayerTimesFor(s, now)
  if (!today) return null
  const upcoming = today.find((p) => p.isPrayer && p.time > now)
  if (upcoming) return upcoming
  return prayerTimesFor(s, addDays(now, 1))?.find((p) => p.key === 'fajr') ?? null
}

/** "2h 15m", "14m", "under a minute" */
export function countdown(to: Date, now: Date = new Date()): string {
  const mins = Math.max(0, Math.round((to.getTime() - now.getTime()) / 60000))
  if (mins < 1) return 'now'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}
