import { msg, t } from '../../i18n'
import type { MethodKey, PrayerKey } from '../../lib/prayer'

/*
 * Names Faith shows from lib/prayer, in the app's language. They're looked up by key
 * here, so they don't depend on how lib/prayer spells them.
 */

const PRAYER_NAMES: Record<PrayerKey, string> = {
  fajr: msg('Fajr'),
  sunrise: msg('Sunrise'),
  dhuhr: msg('Dhuhr'),
  asr: msg('Asr'),
  maghrib: msg('Maghrib'),
  isha: msg('Isha'),
}

/** A prayer's name (or Sunrise). */
export function prayerName(key: PrayerKey): string {
  return t(PRAYER_NAMES[key])
}

/** The methods Settings offers (lib/prayer's METHODS); any other shows its key, as before. */
const METHOD_NAMES: Partial<Record<MethodKey, string>> = {
  UmmAlQura: msg('Umm al-Qura (Makkah)'),
  MuslimWorldLeague: msg('Muslim World League'),
  Egyptian: msg('Egyptian General Authority'),
  Karachi: msg('University of Islamic Sciences, Karachi'),
  Dubai: msg('Dubai'),
  Kuwait: msg('Kuwait'),
  Qatar: msg('Qatar'),
  NorthAmerica: msg('ISNA (North America)'),
  MoonsightingCommittee: msg('Moonsighting Committee'),
  Singapore: msg('Singapore'),
  Turkey: msg('Diyanet (Turkey)'),
  Tehran: msg('Tehran'),
}

/** A calculation method's name. */
export function methodName(key: MethodKey): string {
  const name = METHOD_NAMES[key]
  return name ? t(name) : key
}

/** "in 2h 15m", "in 14m" (and "in now" in the last minute), like lib/prayer's countdown. */
export function inCountdown(to: Date, now: Date): string {
  const mins = Math.max(0, Math.round((to.getTime() - now.getTime()) / 60000))
  if (mins < 1) return t('in now')
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return t('in {time}', { time: h > 0 ? t('{h}h {m}m', { h, m }) : t('{m}m', { m }) })
}
