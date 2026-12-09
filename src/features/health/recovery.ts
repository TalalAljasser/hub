import { formatNumber, t } from '../../i18n'

/** Whoop's recovery bands: green 67–100, yellow 34–66, red 0–33. */
export type RecoveryBand = 'green' | 'yellow' | 'red'

export function recoveryBand(score: number): RecoveryBand {
  const s = Math.round(score)
  if (s >= 67) return 'green'
  if (s >= 34) return 'yellow'
  return 'red'
}

/** Ring colour (SVG stroke via currentColor) and text colour per band. */
export const BAND_RING: Record<RecoveryBand, string> = {
  green: 'text-emerald-500',
  yellow: 'text-amber-400',
  red: 'text-rose-500',
}

export const BAND_TEXT: Record<RecoveryBand, string> = {
  green: 'text-emerald-600 dark:text-emerald-400',
  yellow: 'text-amber-600 dark:text-amber-400',
  red: 'text-rose-600 dark:text-rose-400',
}

/** 7.53 -> "7 h 32 m"; 0.5 -> "30 m"; 8 -> "8 h" */
export function formatHours(hours: number): string {
  const total = Math.max(0, Math.round(hours * 60))
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return t('{m} m', { m })
  return m === 0 ? t('{h} h', { h }) : t('{h} h {m} m', { h, m })
}

/** Minutes between two ISO times (0 if either is missing or invalid). */
export function durationMinutes(start: string, end: string): number {
  const ms = new Date(end).getTime() - new Date(start).getTime()
  return Number.isFinite(ms) && ms > 0 ? Math.round(ms / 60_000) : 0
}

/** 75 -> "1 h 15 m" */
export function formatMinutes(min: number): string {
  return formatHours(min / 60)
}

/** Strain is shown with one decimal, like Whoop does: 11.2 */
export function formatStrain(n: number): string {
  return formatNumber(Math.min(21, Math.max(0, n)), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/** When the wind-down reminder goes off: `lead` minutes before bedtime, wrapping past midnight. */
export function windDownTime(bedtime: string, lead: number): string {
  const [h, m] = bedtime.split(':').map(Number)
  const total = (((h * 60 + m - lead) % 1440) + 1440) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
