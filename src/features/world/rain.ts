import { LANG, t } from '../../i18n'

/** Arabic lists use the Arabic comma. */
const COMMA = LANG === 'ar' ? '، ' : ', '

/**
 * When will it rain today? Works on Open-Meteo's hourly forecast (times are local to the
 * place, 'yyyy-MM-ddTHH:mm'). Pure, so it's easy to test; fetching lives in forecast.ts.
 */

export interface RainHour {
  /** Local time at the place, yyyy-MM-ddTHH:mm */
  time: string
  /** Chance of rain, 0-100 */
  prob: number
  /** Expected rain in that hour, mm */
  mm: number
  /** WMO weather code */
  code: number
}

export interface RainSpell {
  /** First wet hour, 0-23 */
  start: number
  /** Hour it should be dry again by (last wet hour + 1), 1-24 */
  end: number
  /** Highest chance in the spell, % */
  chance: number
  /** Total expected, mm (rounded to 0.1) */
  mm: number
  /** Wet for most of the day */
  allDay: boolean
}

/** Hours we care about: you're out and about from 7am until 10pm. */
export const DAY_FROM = 7
export const DAY_TO = 22

/** Chance (%) at which rain counts as likely. */
export const LIKELY = 50

/** Drizzle, rain, freezing rain, showers or thunderstorms (WMO codes). */
export function isRainCode(code: number): boolean {
  return (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95
}

/** Likely to rain in this hour: a good chance, and some rain actually expected. */
export function isWetHour(h: Pick<RainHour, 'prob' | 'mm' | 'code'>): boolean {
  return h.prob >= LIKELY && (h.mm >= 0.1 || isRainCode(h.code))
}

/**
 * The rain on `date` (yyyy-MM-dd) between `from` and `to` o'clock: from the first likely
 * hour to the last one. Null when it should stay dry.
 */
export function rainSpell(hours: RainHour[], date: string, from = DAY_FROM, to = DAY_TO): RainSpell | null {
  const window = hours.filter((h) => {
    if (h.time.slice(0, 10) !== date) return false
    const hour = Number(h.time.slice(11, 13))
    return hour >= from && hour < to
  })
  const wet = window.filter(isWetHour)
  if (!wet.length) return null
  const hourOf = (h: RainHour) => Number(h.time.slice(11, 13))
  const start = hourOf(wet[0])
  const end = hourOf(wet[wet.length - 1]) + 1
  const chance = Math.max(...wet.map((h) => h.prob))
  const mm = Math.round(wet.reduce((s, h) => s + h.mm, 0) * 10) / 10
  const span = Math.max(1, to - from)
  // Only when there's most of a day left: one wet hour at 9pm isn't "all day".
  const allDay = span >= 8 && start <= from + 1 && end >= to - 1 && wet.length >= span * 0.6
  return { start, end, chance, mm, allDay }
}

/** 15 -> '3pm', 0 -> 'midnight', 12 -> 'midday', 24 -> 'midnight'. */
export function hourWords(hour: number): string {
  const h = ((hour % 24) + 24) % 24
  if (h === 0) return t('midnight')
  if (h === 12) return t('midday')
  return h < 12 ? t('{hour}am', { hour: h }) : t('{hour}pm', { hour: h - 12 })
}

/** The notification: "Rain from 3pm — take an umbrella". */
export function rainMessage(spell: RainSpell): { title: string; body: string } {
  const title = spell.allDay ? t('Rain on and off all day — take an umbrella') : t('Rain from {time} — take an umbrella', { time: hourWords(spell.start) })
  const parts = [t('{chance}% chance', { chance: spell.chance })]
  if (spell.mm >= 0.5) parts.push(t('about {mm} mm', { mm: spell.mm >= 10 ? Math.round(spell.mm) : spell.mm }))
  if (!spell.allDay) parts.push(spell.end >= 24 ? t('into the night') : t('dry again by {time}', { time: hourWords(spell.end) }))
  return { title, body: `${parts.join(COMMA)}.` }
}

/** A short line for the screen, depending on whether the rain has started yet. */
export function rainLine(spell: RainSpell, nowHour: number): string {
  if (spell.allDay) return t('Rain on and off all day. Take an umbrella.')
  if (nowHour >= spell.start) return spell.end >= 24 ? t('Rain now, on into the night.') : t('Rain now, easing by {time}.', { time: hourWords(spell.end) })
  return t('Rain from {time}. Take an umbrella.', { time: hourWords(spell.start) })
}

export interface RainReminder {
  at: number
  title: string
  body: string
  url: string
  tag: string
}

/** One notification at `time` (HH:mm) for each of the next `days` days with rain likely after it. */
export function rainReminders(hours: RainHour[], now: Date, time: string, days = 2): RainReminder[] {
  const [hh, mm] = time.split(':').map(Number)
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return []
  const out: RainReminder[] = []
  for (let i = 0; i < days; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hh, mm)
    if (at.getTime() <= now.getTime()) continue
    const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
    // Only the rest of the day from the alert on: a 9am alert needn't mention 7am drizzle.
    const spell = rainSpell(hours, key, Math.max(DAY_FROM, hh))
    if (!spell) continue
    out.push({ at: at.getTime(), ...rainMessage(spell), url: '#/', tag: `rain:${key}` })
  }
  return out
}
