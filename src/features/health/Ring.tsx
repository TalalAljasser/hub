import type { ReactNode } from 'react'
import { cx } from '../../components/ui'

/**
 * A progress ring. `value` is 0 to 1; the arc uses the text colour in `color`
 * (e.g. 'text-teal-500'). Children sit in the middle.
 */
export function Ring({
  value,
  size = 44,
  stroke = 5,
  color,
  className,
  children,
}: {
  value: number
  size?: number
  stroke?: number
  color: string
  className?: string
  children?: ReactNode
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.min(1, Math.max(0, value))
  return (
    <span className={cx('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }}>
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
            className={cx('transition-[stroke-dasharray] duration-300', color)}
          />
        )}
      </svg>
      <span className="relative flex items-center justify-center">{children}</span>
    </span>
  )
}
