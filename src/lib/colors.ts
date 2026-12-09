import type { ColorName } from '../types'

// Full class names so Tailwind can see them.
export const DOT: Record<ColorName, string> = {
  teal: 'bg-teal-500',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
  rose: 'bg-rose-500',
  amber: 'bg-amber-500',
  lime: 'bg-lime-500',
  slate: 'bg-slate-400',
}

export const SOFT: Record<ColorName, string> = {
  teal: 'bg-teal-50 text-teal-800 dark:bg-teal-500/15 dark:text-teal-200',
  sky: 'bg-sky-50 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200',
  violet: 'bg-violet-50 text-violet-800 dark:bg-violet-500/15 dark:text-violet-200',
  rose: 'bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200',
  amber: 'bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200',
  lime: 'bg-lime-50 text-lime-900 dark:bg-lime-500/15 dark:text-lime-200',
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-200',
}

/** The colour of a bar on the start side (left, or right in Arabic): use with border-s-4. */
export const BAR: Record<ColorName, string> = {
  teal: 'border-s-teal-500',
  sky: 'border-s-sky-500',
  violet: 'border-s-violet-500',
  rose: 'border-s-rose-500',
  amber: 'border-s-amber-500',
  lime: 'border-s-lime-500',
  slate: 'border-s-slate-400',
}

export function asColor(c: string | undefined): ColorName {
  return c && c in DOT ? (c as ColorName) : 'teal'
}
