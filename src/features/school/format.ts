import { LOCALE, t } from '../../i18n'
import type { ColorName, Course } from '../../types'
import type { Urgency } from './schedule'

const pctFmt = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 })
const pointsFmt = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 2 })
const gpaFmt = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 86.25 -> "86.3%" */
export const fmtPct = (n: number) => `${pctFmt.format(n)}%`
/** 4.75 -> "4.75", 4 -> "4.0" */
export const fmtPoints = (n: number) => pointsFmt.format(n)
export const fmtGpa = (n: number) => gpaFmt.format(n)
export const fmtNumber = (n: number) => pctFmt.format(n)

/** Text colour for an exam countdown. */
export const URGENCY_TEXT: Record<Urgency, string> = {
  now: 'text-rose-600 dark:text-rose-400',
  soon: 'text-amber-600 dark:text-amber-400',
  week: 'text-indigo-600 dark:text-indigo-400',
  later: 'text-slate-500 dark:text-slate-400',
  past: 'text-slate-400 dark:text-slate-500',
}

/** A soft pill for an exam countdown. */
export const URGENCY_CHIP: Record<Urgency, string> = {
  now: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  soon: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  week: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  later: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  past: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
}

/** Text colour per course colour, for SVG strokes drawn with currentColor. */
export const STROKE: Record<ColorName, string> = {
  teal: 'text-teal-500',
  sky: 'text-sky-500',
  violet: 'text-violet-500',
  rose: 'text-rose-500',
  amber: 'text-amber-500',
  lime: 'text-lime-500',
  slate: 'text-slate-400',
}

/** "in 5 days" -> "In 5 days" */
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

export function courseLabel(c: Pick<Course, 'name' | 'code'> | undefined): string {
  return c ? c.name : t('No course')
}
