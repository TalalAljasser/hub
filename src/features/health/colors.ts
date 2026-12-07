import type { ColorName } from '../../types'

/** Ring (stroke) colours per habit colour; full class names so Tailwind sees them. */
export const RING_TEXT: Record<ColorName, string> = {
  teal: 'text-teal-500',
  sky: 'text-sky-500',
  violet: 'text-violet-500',
  rose: 'text-rose-500',
  amber: 'text-amber-500',
  lime: 'text-lime-500',
  slate: 'text-slate-400',
}

/** Light fills for partly done days. */
export const FAINT: Record<ColorName, string> = {
  teal: 'bg-teal-500/35',
  sky: 'bg-sky-500/35',
  violet: 'bg-violet-500/35',
  rose: 'bg-rose-500/35',
  amber: 'bg-amber-500/35',
  lime: 'bg-lime-500/35',
  slate: 'bg-slate-400/35',
}
