import { addDays } from 'date-fns'
import { prayerTimesFor, type PrayerKey, type PrayerTime } from '../../lib/prayer'
import { useLocation } from '../profile/useLocation'
import { fastingPhase, type FastPhase } from './fasting'

export interface FastingTimes {
  /** Today's Fajr: suhoor ends */
  fajr: Date
  /** Today's Maghrib: iftar */
  maghrib: Date
  /** Tomorrow's Fajr */
  tomorrowFajr: Date
  phase: FastPhase
  /** What to count down to next, and its label (English, marked with msg(): show with t()) */
  next: Date
  label: string
}

const timeOf = (list: PrayerTime[], key: PrayerKey) => list.find((p) => p.key === key)?.time

/** Suhoor and iftar times for today (from the prayer location); null without a location. */
export function useFastingTimes(now: Date): FastingTimes | null {
  const { settings: prayer } = useLocation()
  const today = prayerTimesFor(prayer, now)
  const tomorrow = prayerTimesFor(prayer, addDays(now, 1))
  const fajr = today && timeOf(today, 'fajr')
  const maghrib = today && timeOf(today, 'maghrib')
  const tomorrowFajr = tomorrow && timeOf(tomorrow, 'fajr')
  if (!fajr || !maghrib || !tomorrowFajr) return null
  return { fajr, maghrib, tomorrowFajr, ...fastingPhase(now, { fajr, maghrib }, tomorrowFajr) }
}
