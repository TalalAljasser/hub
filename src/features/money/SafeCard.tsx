import { format } from 'date-fns'
import { ChevronDown, PiggyBank, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Button, cx } from '../../components/ui'
import { fromKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { formatMoney } from './format'
import { useSafeToSpend } from './hooks'
import { forecastLine } from './safe'
import { Approx } from './second'
import { TONE_TEXT } from './tones'

/** Spending tab: what's safe to spend today, the bills still to come and where the month is heading. */
export function SafeCard({ now, onSetBudget }: { now: Date; onSetBudget: () => void }) {
  const data = useSafeToSpend(now)
  const [open, setOpen] = useState(false)
  if (!data) return <div className="card h-28" aria-hidden />
  const { safe: s, prefs } = data
  const cur = prefs.currency
  const f = forecastLine(s, cur, now)
  const over = s.budget > 0 && s.today < 0

  return (
    <section className="card p-4" aria-label="Safe to spend">
      {s.budget > 0 ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Safe to spend today</p>
              <p className={cx('text-3xl leading-tight font-bold tracking-tight tabular-nums', over && 'text-rose-600 dark:text-rose-400')}>
                {formatMoney(Math.max(0, s.today), cur)}
              </p>
              <Approx amount={Math.max(0, s.today)} currency={cur} />
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <ShieldCheck size={18} />
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {over
              ? `You’re ${formatMoney(-s.today, cur)} over today’s share. Tomorrow’s share shrinks a little to make up for it.`
              : s.left < 0
                ? `The month’s budget is gone: ${formatMoney(-s.left, cur)} over, counting bills still to come.`
                : `About ${formatMoney(Math.max(0, s.perDay), cur, { whole: s.perDay >= 100 })} a day for the ${s.daysLeft === 1 ? 'last day' : `next ${s.daysLeft} days`} · ${formatMoney(s.left, cur, { whole: s.left >= 100 })} left this month`}
          </p>
        </>
      ) : (
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <PiggyBank size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">See what’s safe to spend each day</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">Set a monthly budget and Hub works it out, bills included.</p>
          </div>
          <Button size="sm" variant="primary" onClick={onSetBudget}>
            Set budget
          </Button>
        </div>
      )}

      {(s.spent > 0 || s.upcomingTotal > 0) && (
        <p className={cx('mt-2 text-sm', f.tone === 'plain' || f.tone === 'good' ? 'text-slate-500 dark:text-slate-400' : TONE_TEXT[f.tone])}>{f.text}.</p>
      )}

      {s.upcoming.length > 0 && (
        <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              haptic()
              setOpen((v) => !v)
            }}
            aria-expanded={open}
            className="flex w-full items-center justify-between gap-2 text-left text-xs font-medium text-slate-500 dark:text-slate-400"
          >
            <span>
              {s.upcoming.length} {s.upcoming.length === 1 ? 'bill' : 'bills'} still to come: {formatMoney(s.upcomingTotal, cur)}
            </span>
            <ChevronDown size={14} className={cx('transition', open && 'rotate-180')} />
          </button>
          {open && (
            <ul className="mt-1.5 space-y-0.5 text-sm">
              {s.upcoming.map((r) => (
                <li key={`${r.id}-${r.date}`} className="flex justify-between gap-3 text-slate-600 tabular-nums dark:text-slate-300">
                  <span className="truncate">
                    {r.name} <span className="text-xs text-slate-400 dark:text-slate-500">{format(fromKey(r.date), 'EEE d')}</span>
                  </span>
                  <span>{formatMoney(r.amount, cur)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {s.leftOut > 0 && (
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
          {s.leftOut} in other currencies left out (no exchange rate yet).
        </p>
      )}
    </section>
  )
}
