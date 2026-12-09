import type { Tone } from './tfl'

/** Colours for a line's status: good service, minor delays, severe, closed. */
export const TONE_TEXT: Record<Tone, string> = {
  good: 'text-emerald-600 dark:text-emerald-400',
  minor: 'text-amber-600 dark:text-amber-400',
  severe: 'text-rose-600 dark:text-rose-400',
  closed: 'text-slate-400 dark:text-slate-500',
}

export const TONE_DOT: Record<Tone, string> = {
  good: 'bg-emerald-500',
  minor: 'bg-amber-500',
  severe: 'bg-rose-500',
  closed: 'bg-slate-400',
}
