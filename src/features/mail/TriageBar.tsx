import { Loader2, RotateCcw } from 'lucide-react'
import { cx } from '../../components/ui'
import { haptic } from '../../lib/haptics'
import { TRIAGES, TRIAGE_LABEL, type Triage } from './triage'

export type TriageFilter = 'all' | Triage

const SHORT: Record<Triage, string> = { reply: 'Needs reply', fyi: 'FYI', promo: 'Newsletters' }

/** All / Needs reply / FYI / Newsletters chips with counts, above the inbox. */
export function TriageBar({
  value,
  onChange,
  counts,
  busy,
  error,
  onRetry,
}: {
  value: TriageFilter
  onChange: (v: TriageFilter) => void
  counts: Record<Triage, number>
  busy: boolean
  error: string
  onRetry: () => void
}) {
  const chip = (v: TriageFilter, label: string, n?: number) => (
    <button
      key={v}
      type="button"
      aria-pressed={value === v}
      onClick={() => {
        haptic()
        onChange(v)
      }}
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition',
        value === v
          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
      )}
    >
      {label}
      {n !== undefined && n > 0 && <span className={cx('text-xs tabular-nums', value === v ? 'opacity-70' : 'text-slate-400')}>{n}</span>}
    </button>
  )
  return (
    <div className="space-y-1.5">
      <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:px-0" role="toolbar" aria-label="Show emails">
        {chip('all', 'All')}
        {TRIAGES.map((t) => chip(t, SHORT[t], counts[t]))}
        {busy && (
          <span className="inline-flex shrink-0 items-center gap-1 pl-1 text-xs text-slate-400" role="status">
            <Loader2 size={13} className="animate-spin" /> Sorting…
          </span>
        )}
      </div>
      {error && (
        <p className="flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400">
          Couldn’t sort new emails: {error}
          <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline">
            <RotateCcw size={12} /> Try again
          </button>
        </p>
      )}
    </div>
  )
}

const TAG_STYLE: Record<Triage, string> = {
  reply: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
  fyi: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  promo: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
}

/** A small "Needs reply" label on an inbox row (only that group gets one, to keep rows calm). */
export function TriageTag({ c }: { c: Triage | undefined }) {
  if (c !== 'reply') return null
  return <span className={cx('shrink-0 rounded px-1.5 py-px text-[10px] font-semibold', TAG_STYLE[c])}>{SHORT[c]}</span>
}

/** Move an open email to another group by hand. */
export function TriagePicker({ value, onChange }: { value: Triage | undefined; onChange: (c: Triage) => void }) {
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
      <span className="sr-only">Group</span>
      <select
        className={cx('rounded-md border-0 py-0.5 pr-6 pl-1.5 text-xs font-medium focus:ring-2 focus:ring-accent-500', value ? TAG_STYLE[value] : TAG_STYLE.fyi)}
        value={value ?? ''}
        onChange={(e) => {
          haptic()
          onChange(e.target.value as Triage)
        }}
      >
        {!value && <option value="">Not sorted</option>}
        {TRIAGES.map((t) => (
          <option key={t} value={t}>
            {TRIAGE_LABEL[t]}
          </option>
        ))}
      </select>
    </label>
  )
}
