import { addDays } from 'date-fns'
import { useSetting } from '../../lib/hooks'
import { DEFAULT_PRAYER, prayerTimesFor, type PrayerKey, type PrayerSettings, type PrayerTime } from '../../lib/prayer'
import { fastingPhase, type FastPhase } from './fasting'

export interface FastingTimes {
  /** Today's Fajr: suhoor ends */
  fajr: Date
  /** Today's Maghrib: iftar */
  maghrib: Date
  /** Tomorrow's Fajr */
  tomorrowFajr: Date
  phase: FastPhase
  /** What to count down to next, and its label */
  next: Date
  label: string
}

const timeOf = (list: PrayerTime[], key: PrayerKey) => list.find((p) => p.key === key)?.time

/** Suhoor and iftar times for today (from the device's prayer location); null without a location. */
export function useFastingTimes(now: Date): FastingTimes | null {
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const today = prayerTimesFor(prayer, now)
  const tomorrow = prayerTimesFor(prayer, addDays(now, 1))
  const fajr = today && timeOf(today, 'fajr')
  const maghrib = today && timeOf(today, 'maghrib')
  const tomorrowFajr = tomorrow && timeOf(tomorrow, 'fajr')
  if (!fajr || !maghrib || !tomorrowFajr) return null
  return { fajr, maghrib, tomorrowFajr, ...fastingPhase(now, { fajr, maghrib }, tomorrowFajr) }
}
