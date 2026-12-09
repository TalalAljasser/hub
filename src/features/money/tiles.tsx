import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { Square } from '../../components/Square'
import { cx } from '../../components/ui'
import { db } from '../../db'
import { formatNumber, t } from '../../i18n'
import { relativeDay, todayKey } from '../../lib/dates'
import type { SquareProps } from '../types'
import { budgetStatus, monthName, monthOf, summarize } from './calc'
import { showNote } from './applepay'
import { categoryLabel } from './categories'
import { formatMoney } from './format'
import { useMoneyPrefs, useMonthExpenses, useRollRenewals } from './hooks'
import { TONE_TEXT } from './tones'
import { Bar } from './ui'

/** Money: spent this month, the budget bar, and the latest payment (Apple Pay taps land here by themselves). */
export function MoneySquare({ go, now, size = 'small' }: SquareProps) {
  const [prefs] = useMoneyPrefs()
  const today = todayKey(now)
  const month = monthOf(now)
  const expenses = useMonthExpenses(month)
  useRollRenewals(today)
  const last = useLiveQuery(
    () =>
      db.expenses
        .orderBy('date')
        .reverse()
        .filter((e) => !e.excluded && e.amount > 0)
        .first(),
    [],
  )

  const cur = prefs.currency
  const summary = useMemo(() => summarize(expenses ?? [], cur), [expenses, cur])
  const budget = prefs.budgets[''] ?? 0
  const status = budget > 0 ? budgetStatus(summary.spent, budget, month, now) : null

  return (
    <Square section="money" go={go} size={size}>
      {expenses === undefined ? null : summary.spent === 0 && summary.otherCount === 0 ? (
        <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">{t('Nothing spent yet this month.')}</p>
      ) : (
        <>
          <p className="truncate text-[22px] leading-tight font-bold tabular-nums md:text-2xl">{formatMoney(summary.spent, cur, { whole: true })}</p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {summary.otherCount > 0
              ? t('spent in {month} · +{count} other', { month: monthName(month), count: summary.otherCount })
              : t('spent in {month}', { month: monthName(month) })}
          </p>
          {status && (
            <div className="mt-2">
              <Bar ratio={status.ratio} tone={status.tone} label={t('{percent} of monthly budget', { percent: formatNumber(status.ratio, { style: 'percent', maximumFractionDigits: 0 }) })} className="h-1.5" />
              <p className={cx('mt-1 truncate text-xs tabular-nums', status.tone === 'good' ? 'text-slate-500 dark:text-slate-400' : TONE_TEXT[status.tone])}>
                {status.left >= 0
                  ? t('{amount} left', { amount: formatMoney(status.left, cur, { whole: true }) })
                  : t('Over by {amount}', { amount: formatMoney(-status.left, cur, { whole: true }) })}
              </p>
            </div>
          )}
          {size !== 'small' && summary.byCategory.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs">
              {summary.byCategory.slice(0, size === 'large' ? 5 : 2).map((c) => (
                <li key={c.category} className="flex justify-between gap-2 text-slate-500 dark:text-slate-400">
                  <span className="truncate">{categoryLabel(c.category)}</span>
                  <span className="shrink-0 tabular-nums">{formatMoney(c.amount, cur, { whole: true })}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {last && (
        <div className="mt-auto min-w-0 text-xs">
          <p className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate font-medium">{showNote(last.note) || categoryLabel(last.category)}</span>
            <span className="shrink-0 tabular-nums">{formatMoney(last.amount, last.currency, { whole: last.amount >= 100 })}</span>
          </p>
          <p className="truncate text-slate-400 dark:text-slate-500">
            {relativeDay(last.date, now)} · {categoryLabel(last.category)}
          </p>
        </div>
      )}
    </Square>
  )
}
