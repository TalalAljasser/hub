import { format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Repeat, Wallet } from 'lucide-react'
import { useMemo } from 'react'
import { Tile } from '../../components/Tile'
import { cx } from '../../components/ui'
import { db } from '../../db'
import { relativeDay, todayKey } from '../../lib/dates'
import type { TileProps } from '../types'
import { budgetStatus, daysUntil, inDays, monthOf, nextRenewal, summarize } from './calc'
import { formatMoney } from './format'
import { useMoneyPrefs, useMonthExpenses, useRollRenewals, useSubscriptions } from './hooks'
import { TONE_TEXT } from './tones'
import { Bar } from './ui'

/** Spent this month, the budget bar, the next renewal and the latest payments. */
export function MoneyTile({ go, now, className }: TileProps) {
  const [prefs] = useMoneyPrefs()
  const today = todayKey(now)
  const month = monthOf(now)
  const expenses = useMonthExpenses(month)
  const subs = useSubscriptions()
  useRollRenewals(today)

  const cur = prefs.currency
  const summary = useMemo(() => summarize(expenses ?? [], cur), [expenses, cur])
  const budget = prefs.budgets[''] ?? 0
  const status = budget > 0 ? budgetStatus(summary.spent, budget, month, now) : null
  const next = nextRenewal(subs ?? [], today)
  const loading = expenses === undefined
  // The latest few payments (Apple Pay taps land here by themselves).
  const recent = useLiveQuery(() => db.expenses.orderBy('date').reverse().filter((e) => !e.excluded && e.amount > 0).limit(3).toArray(), [])

  return (
    <Tile
      label="Money"
      icon={<Wallet size={14} />}
      tone="bg-emerald-500"
      meta={format(now, 'MMM')}
      onOpen={() => go('money')}
      className={className}
    >
      {loading ? (
        <div className="flex-1" />
      ) : summary.spent === 0 && summary.otherCount === 0 && !status && !next ? (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">Nothing spent yet this month.</p>
          <p className="mt-auto pt-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">Add “coffee 18”</p>
        </>
      ) : (
        <div className="flex flex-1 gap-4">
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="truncate text-2xl leading-tight font-bold tabular-nums">{formatMoney(summary.spent, cur, { whole: true })}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              spent{summary.otherCount > 0 ? ` · +${summary.otherCount} not in ${cur}` : ' this month'}
            </p>
            {status && (
              <div className="mt-2.5">
                <Bar ratio={status.ratio} tone={status.tone} label={`${Math.round(status.ratio * 100)}% of monthly budget`} className="h-1.5" />
                <p className={cx('mt-1 truncate text-xs tabular-nums', status.tone === 'good' ? 'text-slate-500 dark:text-slate-400' : TONE_TEXT[status.tone])}>
                  {status.left >= 0
                    ? `${formatMoney(status.left, cur, { whole: true })} left`
                    : `Over by ${formatMoney(-status.left, cur, { whole: true })}`}
                </p>
              </div>
            )}
            {next && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  go('money', { tab: 'subscriptions' })
                }}
                className="mt-auto flex min-w-0 items-center gap-1 pt-2 text-left text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
              >
                <Repeat size={12} className="shrink-0" />
                <span className="truncate">
                  <span className="font-medium text-slate-700 dark:text-slate-200">{next.name}</span> {inDays(daysUntil(next.next, today))}
                </span>
              </button>
            )}
          </div>
          {recent && recent.length > 0 && (
            <ul className="w-[55%] min-w-0 space-y-1.5 border-l border-slate-100 pl-4 text-sm dark:border-slate-800/80" aria-label="Latest payments">
              {recent.map((e) => (
                <li key={e.id} className="min-w-0">
                  <p className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{e.note || e.category}</span>
                    <span className="shrink-0 tabular-nums">{formatMoney(e.amount, e.currency, { whole: e.amount >= 100 })}</span>
                  </p>
                  <p className="truncate text-xs text-slate-400 dark:text-slate-500">
                    {relativeDay(e.date, now)} · {e.category}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Tile>
  )
}
