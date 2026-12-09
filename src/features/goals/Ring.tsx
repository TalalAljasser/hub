import type { ReactNode } from 'react'
import { cx } from '../../components/ui'
import type { ColorName } from '../../types'

// Full class names so Tailwind can see them.
const RING_TEXT: Record<ColorName, string> = {
  teal: 'text-teal-500',
  sky: 'text-sky-500',
  violet: 'text-violet-500',
  rose: 'text-rose-500',
  amber: 'text-amber-500',
  lime: 'text-lime-500',
  slate: 'text-slate-400',
}

/** A goal's progress ring; `value` is 0 to 1. Children sit in the middle. */
export function GoalRing({ value, color, size = 44, stroke = 5, children }: { value: number; color: ColorName; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0))
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-slate-200 dark:stroke-slate-700/80" />
        {v > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c * v} ${c}`}
            className={cx('transition-[stroke-dasharray] duration-300', RING_TEXT[color])}
          />
        )}
      </svg>
      <span className="relative flex items-center justify-center text-[11px] font-semibold tabular-nums">{children}</span>
    </span>
  )
}
