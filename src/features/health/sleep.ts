import { addDays, subDays } from 'date-fns'
import { t } from '../../i18n'
import { formatClock, fromKey, timeToMinutes, toKey } from '../../lib/dates'
import { hasLocation, prayerTimesFor, type PrayerSettings } from '../../lib/prayer'
import type { Reminder } from '../../lib/reminders'

/**
 * A bedtime that fits your sleep need before you have to be up: before Fajr when you
 * pray it (faith 'islam' and a prayer location set), otherwise before your wake time.
 * Your need is Whoop's when it's connected, otherwise the one in your settings.
 */

export interface SleepPrefs {
  /** The smart wind-down reminder (instead of a fixed bedtime). */
  smart: boolean
  /** Hours of sleep you need, when Whoop doesn't say. */
  needHours: number
  /** When you get up, HH:mm (when not waking for Fajr). */
  wake: string
  /** Use Whoop's sleep need when it's connected. */
  useWhoop: boolean
}

export const DEFAULT_SLEEP_PREFS: SleepPrefs = { smart: false, needHours: 8, wake: '07:00', useWhoop: true }
export const SLEEP_PREFS_ID = 'sleep'

/** Time to fall asleep, counted before the sleep itself. */
export const FALL_ASLEEP_MIN = 15
/** No bedtime is suggested before this (minutes after midnight): 9 pm. */
export const EARLIEST_BED_MIN = 21 * 60
/** When waking for Fajr, bed comes this long after Isha at the earliest. */
export const AFTER_ISHA_MIN = 20

export interface BedtimePlan {
  /** The evening the night starts, yyyy-MM-dd */
  night: string
  bedtime: Date
  windDown: Date
  wake: Date
  /** What you're up for */
  wakeFor: 'fajr' | 'wake'
  needHours: number
  /** No bedtime is suggested before this (9 pm, or a while after Isha). */
  earliest: Date
  /** Sleep you'd get going to bed at `bedtime`. */
  sleepHours: number
  /** Minutes short of your need (e.g. Fajr is early in summer far from the equator). */
  shortBy: number
}

export interface NightOptions {
  night: string
  needHours: number
  /** Minutes before bedtime for the wind-down reminder. */
  lead: number
  /** Up for Fajr: prayer settings, used when `fajr` is true and they have a location. */
  fajr: boolean
  prayer: PrayerSettings
  /** HH:mm, when not up for Fajr (or Fajr can't be worked out). */
  wakeTime: string
}

const at = (day: Date, minutes: number) => {
  const d = new Date(day)
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return d
}

/** Sensible bounds: 4 to 12 hours. */
export function clampNeed(hours: number): number {
  return Number.isFinite(hours) ? Math.min(12, Math.max(4, hours)) : DEFAULT_SLEEP_PREFS.needHours
}

/** The plan for one night. */
export function planNight(o: NightOptions): BedtimePlan {
  const evening = fromKey(o.night)
  const morning = addDays(evening, 1)
  const need = clampNeed(o.needHours)
  let wake = at(morning, timeToMinutes(o.wakeTime))
  let wakeFor: BedtimePlan['wakeFor'] = 'wake'
  let earliest = at(evening, EARLIEST_BED_MIN).getTime()
  if (o.fajr && hasLocation(o.prayer)) {
    const fajr = prayerTimesFor(o.prayer, morning)?.find((p) => p.key === 'fajr')
    const isha = prayerTimesFor(o.prayer, evening)?.find((p) => p.key === 'isha')
    if (fajr) {
      wake = fajr.time
      wakeFor = 'fajr'
      if (isha) earliest = Math.max(earliest, isha.time.getTime() + AFTER_ISHA_MIN * 60_000)
    }
  }
  const ideal = wake.getTime() - (need * 60 + FALL_ASLEEP_MIN) * 60_000
  // Whole five minutes: down for the ideal time, up when pushed back to the earliest.
  const five = 5 * 60_000
  const bed = ideal >= earliest ? Math.floor(ideal / five) * five : Math.ceil(earliest / five) * five
  const sleepMin = Math.max(0, Math.round((wake.getTime() - bed) / 60_000) - FALL_ASLEEP_MIN)
  return {
    night: o.night,
    bedtime: new Date(bed),
    windDown: new Date(bed - Math.max(0, o.lead) * 60_000),
    wake,
    wakeFor,
    earliest: new Date(Math.ceil(earliest / five) * five),
    needHours: need,
    sleepHours: sleepMin / 60,
    shortBy: Math.max(0, Math.round(need * 60 - sleepMin)),
  }
}

/** The coach's "go to bed earlier", never before the earliest bedtime; null when there's no room. */
export function earlierBed(p: Pick<BedtimePlan, 'bedtime' | 'earliest'>, minutes: number): { at: Date; minutes: number } | null {
  const at = Math.max(p.bedtime.getTime() - minutes * 60_000, p.earliest.getTime())
  const by = Math.round((p.bedtime.getTime() - at) / 60_000)
  return by > 0 ? { at: new Date(at), minutes: by } : null
}

/** Tonight's plan; in the small hours, still last night's (until you're up). */
export function currentNight(now: Date, opts: Omit<NightOptions, 'night'>): BedtimePlan {
  const last = planNight({ ...opts, night: toKey(subDays(now, 1)) })
  return now < last.wake ? last : planNight({ ...opts, night: toKey(now) })
}

/** Whoop's need (when it's on and sensible), else your setting. */
export function sleepNeed(prefs: Pick<SleepPrefs, 'needHours' | 'useWhoop'>, whoopNeed: number | undefined): { hours: number; from: 'whoop' | 'setting' } {
  if (prefs.useWhoop && typeof whoopNeed === 'number' && whoopNeed >= 4 && whoopNeed <= 14) return { hours: whoopNeed, from: 'whoop' }
  return { hours: clampNeed(prefs.needHours), from: 'setting' }
}

/** Which wind-down reminder is on: the fixed bedtime (Reminder times), the smart one, or none. Never both. */
export function windDownMode(fixedBedtime: string, smart: boolean): 'fixed' | 'smart' | 'off' {
  return fixedBedtime ? 'fixed' : smart ? 'smart' : 'off'
}

/** "7 h 30 m" */
export function hoursLabel(hours: number): string {
  const m = Math.round(hours * 60)
  const h = Math.floor(m / 60)
  return m % 60 ? t('{h} h {m} m', { h, m: m % 60 }) : t('{h} h', { h })
}

/** What you're up for, in words: "Fajr (5:52)" or "your 7:00 alarm". */
export function wakeLabel(p: Pick<BedtimePlan, 'wake' | 'wakeFor'>): string {
  const time = formatClock(p.wake)
  return p.wakeFor === 'fajr' ? t('Fajr ({time})', { time }) : t('getting up at {time}', { time })
}

/** The smart wind-down reminders from `now` for `days` nights. */
export function windDownReminders(opts: Omit<NightOptions, 'night'>, now: Date, days: number): Reminder[] {
  const out: Reminder[] = []
  // From last night: just after midnight its wind-down can still be ahead.
  for (let i = -1; i < days; i++) {
    const p = planNight({ ...opts, night: toKey(addDays(now, i)) })
    if (p.windDown.getTime() <= now.getTime()) continue
    const lead = Math.round((p.bedtime.getTime() - p.windDown.getTime()) / 60_000)
    out.push({
      at: p.windDown.getTime(),
      title: lead ? t('Wind down: bed at {time}', { time: formatClock(p.bedtime) }) : t('Time for bed'),
      body: p.shortBy
        ? t('That gives you {sleep} before {wake}. Screens off soon.', { sleep: hoursLabel(p.sleepHours), wake: wakeLabel(p) })
        : t('{sleep} of sleep before {wake}. Screens off soon.', { sleep: hoursLabel(p.needHours), wake: wakeLabel(p) }),
      url: '#/health',
      tag: `wind-down-${p.night}`,
    })
  }
  return out
}
