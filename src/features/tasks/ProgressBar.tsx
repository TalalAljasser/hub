import { cx } from '../../components/ui'

/** A thin progress bar; `value` is 0 to 1 and `tone` a background class, e.g. 'bg-teal-500'. */
export function ProgressBar({ value, tone = 'bg-accent-500', className, label }: { value: number; tone?: string; className?: string; label?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0)) * 100)
  return (
    <div
      className={cx('h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800', className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <div className={cx('h-full rounded-full transition-[width] duration-300', tone)} style={{ width: `${pct}%` }} />
    </div>
  )
}
