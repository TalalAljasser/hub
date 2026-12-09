import { COLORS, type ColorName } from '../../types'

/**
 * Event colours in the calendar: stronger than the soft list colours so a busy week
 * still reads at a glance, in light and dark. Full class names so Tailwind sees them.
 */

/** Timed blocks in the week grid and rows in the day list: tinted fill, solid edge at the start of the line. */
export const BLOCK: Record<ColorName, string> = {
  teal: 'border-s-teal-500 bg-teal-100 text-teal-950 dark:bg-teal-500/25 dark:text-teal-50',
  sky: 'border-s-sky-500 bg-sky-100 text-sky-950 dark:bg-sky-500/25 dark:text-sky-50',
  violet: 'border-s-violet-500 bg-violet-100 text-violet-950 dark:bg-violet-500/25 dark:text-violet-50',
  rose: 'border-s-rose-500 bg-rose-100 text-rose-950 dark:bg-rose-500/25 dark:text-rose-50',
  amber: 'border-s-amber-500 bg-amber-100 text-amber-950 dark:bg-amber-500/25 dark:text-amber-50',
  lime: 'border-s-lime-600 bg-lime-100 text-lime-950 dark:bg-lime-500/25 dark:text-lime-50',
  slate: 'border-s-slate-400 bg-slate-100 text-slate-800 dark:bg-slate-500/25 dark:text-slate-100',
}

/** All-day bars and month-grid chips: solid colour, white text. */
export const SOLID: Record<ColorName, string> = {
  teal: 'bg-teal-600 text-white dark:bg-teal-500/80',
  sky: 'bg-sky-600 text-white dark:bg-sky-500/80',
  violet: 'bg-violet-600 text-white dark:bg-violet-500/80',
  rose: 'bg-rose-600 text-white dark:bg-rose-500/80',
  amber: 'bg-amber-500 text-amber-950 dark:bg-amber-500/80',
  lime: 'bg-lime-600 text-white dark:bg-lime-600/80',
  slate: 'bg-slate-500 text-white dark:bg-slate-600',
}

/** Google Calendar's event colours (colorId 1–11). */
export const GOOGLE_EVENT_HEX: Record<string, string> = {
  '1': '#7986cb',
  '2': '#33b679',
  '3': '#8e24aa',
  '4': '#e67c73',
  '5': '#f6bf26',
  '6': '#f4511e',
  '7': '#039be5',
  '8': '#616161',
  '9': '#3f51b5',
  '10': '#0b8043',
  '11': '#d50000',
}

/** The nearest of Hub's colours to any hex colour (Google calendars come in dozens). */
export function hexToColor(hex: string | undefined): ColorName {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex?.trim() ?? '')
  if (!m) return 'sky'
  const h6 = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h6.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  if (s < 0.18 || d < 0.08) return 'slate'
  let hue = 0
  if (max === r) hue = ((g - b) / d) % 6
  else if (max === g) hue = (b - r) / d + 2
  else hue = (r - g) / d + 4
  hue = (hue * 60 + 360) % 360
  if (hue < 12 || hue >= 330) return 'rose'
  if (hue < 62) return 'amber'
  if (hue < 150) return 'lime'
  if (hue < 185) return 'teal'
  if (hue < 238) return 'sky'
  return 'violet'
}

export function isColorName(c: string): c is ColorName {
  return (COLORS as readonly string[]).includes(c)
}
