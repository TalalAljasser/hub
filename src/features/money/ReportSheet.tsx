import { BarChart3, Loader2, Sparkles, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, IconButton, Sheet, cx } from '../../components/ui'
import { formatDateFns, formatNumber, t } from '../../i18n'
import { tx } from '../../i18n/react'
import { AI_CONFIGURED, aiText } from '../../lib/ai'
import { fromKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useOnline, useSetting } from '../../lib/hooks'
import type { MoneyPrefs } from '../../lib/prefs'
import { showNote } from './applepay'
import { monthBounds, monthLabel, monthName, monthOf, shiftMonth, summarize } from './calc'
import { categoryLabel } from './categories'
import { formatMoney } from './format'
import { useExpensesBetween, useMonthExpenses, useSubscriptions } from './hooks'
import { monthReport, reportForAi, type MonthReport } from './report'
import { Approx } from './second'
import { TONE_TEXT } from './tones'
import { Bar, CategoryIcon, MonthSwitcher } from './ui'

const SEEN_KEY = 'money-report-seen'
const NOTES_KEY = 'money-report-notes'
const percent = (ratio: number) => formatNumber(ratio, { style: 'percent', maximumFractionDigits: 0 })

/** "12% more than October" */
function vsMonth(r: number | null, month: string): string | null {
  if (r === null) return null
  if (Math.abs(r) < 0.005) return t('About the same as {month}', { month })
  return r > 0 ? t('{percent} more than {month}', { percent: percent(r), month }) : t('{percent} less than {month}', { percent: percent(-r), month })
}

/** "8% less than the 3 months before" */
function vsAverage(r: number | null): string | null {
  if (r === null) return null
  if (Math.abs(r) < 0.005) return t('About the same as the 3 months before')
  return r > 0 ? t('{percent} more than the 3 months before', { percent: percent(r) }) : t('{percent} less than the 3 months before', { percent: percent(-r) })
}

/** Spending tab, first week of a month: last month's report is ready. */
export function ReportBanner({ now, prefs, onOpen }: { now: Date; prefs: MoneyPrefs; onOpen: (month: string) => void }) {
  const last = shiftMonth(monthOf(now), -1)
  const [seen, setSeen, loaded] = useSetting<{ month?: string }>(SEEN_KEY, {})
  const expenses = useMonthExpenses(last)
  const spent = useMemo(() => summarize(expenses ?? [], prefs.currency).spent, [expenses, prefs.currency])
  if (now.getDate() > 7 || !loaded || seen.month === last || !expenses || spent <= 0) return null
  const name = monthName(last)
  return (
    <section className="card flex items-center gap-3 p-3 md:p-4" aria-label={t('{month} report', { month: name })}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-700 dark:bg-accent-500/15 dark:text-accent-300">
        <BarChart3 size={18} />
      </span>
      <button
        type="button"
        className="min-w-0 flex-1 text-start"
        onClick={() => {
          haptic()
          void setSeen({ month: last })
          onOpen(last)
        }}
      >
        <span className="block font-medium">{t('Your {month} report', { month: name })}</span>
        <span className="block truncate text-sm text-slate-500 dark:text-slate-400">
          {t('{amount} spent. See where it went.', { amount: formatMoney(spent, prefs.currency, { whole: true }) })}
        </span>
      </button>
      <IconButton label={t('Hide')} onClick={() => void setSeen({ month: last })}>
        <X size={16} />
      </IconButton>
    </section>
  )
}

/** A month looked back on, browsable month by month. */
export function ReportSheet({ month: first, now, prefs, onClose }: { month: string; now: Date; prefs: MoneyPrefs; onClose: () => void }) {
  const current = monthOf(now)
  const [month, setMonth] = useState(first > current ? current : first)
  const cur = prefs.currency
  const { start } = monthBounds(shiftMonth(month, -3))
  const { end } = monthBounds(month)
  const expenses = useExpensesBetween(start, end)
  const subs = useSubscriptions()
  const report = useMemo(
    () => (expenses && subs ? monthReport({ month, expenses, subscriptions: subs, budgets: prefs.budgets, currency: cur }) : null),
    [month, expenses, subs, prefs.budgets, cur],
  )

  return (
    <Sheet open onClose={onClose} title={t('Monthly report')}>
      <div className="space-y-5">
        <MonthSwitcher month={month} current={current} onChange={(m) => setMonth(m > current ? current : m)} />
        {!report ? (
          <div className="h-40" />
        ) : report.spent === 0 && report.income === 0 && report.otherCount === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">{t('Nothing logged in {month}.', { month: monthLabel(month) })}</p>
        ) : (
          <ReportBody report={report} cur={cur} isCurrent={month === current} />
        )}
      </div>
    </Sheet>
  )
}

function ReportBody({ report: r, cur, isCurrent }: { report: MonthReport; cur: string; isCurrent: boolean }) {
  const prevName = monthName(r.trend[2].month)
  const top = Math.max(1, ...r.trend.map((x) => x.spent))
  const lines = [vsMonth(r.vsLast, prevName), vsAverage(r.vsAverage)].filter(Boolean)
  return (
    <>
      <section>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{isCurrent ? t('Spent so far') : t('Spent')}</p>
        <p className="text-3xl leading-tight font-bold tracking-tight tabular-nums">
          {formatMoney(r.spent, cur)} <Approx amount={r.spent} currency={cur} />
        </p>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          {tx('Money in {amount}', { amount: <span className="font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">{formatMoney(r.income, cur)}</span> })}
          {r.otherCount > 0 && ` · ${t('{count} in other currencies not included', { count: r.otherCount })}`}
        </p>
        {r.budget && (
          <p className={cx('mt-1 text-sm font-medium', r.budget.tone === 'good' ? 'text-slate-600 dark:text-slate-300' : TONE_TEXT[r.budget.tone])}>
            {r.budget.left >= 0
              ? t('{amount} under your {budget} budget', { amount: formatMoney(r.budget.left, cur), budget: formatMoney(r.budget.amount, cur, { whole: true }) })
              : t('{amount} over your {budget} budget', { amount: formatMoney(-r.budget.left, cur), budget: formatMoney(r.budget.amount, cur, { whole: true }) })}
          </p>
        )}
        {lines.length > 0 && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{lines.join(' · ')}.</p>}
      </section>

      <section aria-label={t('Last four months')}>
        <div className="flex h-28 items-end gap-3">
          {r.trend.map((x, i) => (
            <div key={x.month} className="flex h-full flex-1 flex-col items-center gap-1">
              <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">{x.spent > 0 ? formatMoney(x.spent, cur, { whole: true }) : ''}</span>
              <div className="flex w-full flex-1 items-end rounded-md bg-slate-100 dark:bg-slate-800">
                <div
                  className={cx('w-full rounded-md', i === 3 ? 'bg-accent-500' : 'bg-slate-300 dark:bg-slate-600')}
                  style={{ height: `${x.spent > 0 ? Math.max(4, (x.spent / top) * 100) : 0}%` }}
                />
              </div>
              <span className={cx('text-xs font-semibold', i === 3 ? 'text-accent-600 dark:text-accent-400' : 'text-slate-400 dark:text-slate-500')}>
                {formatDateFns(fromKey(`${x.month}-01`), 'MMM')}
              </span>
            </div>
          ))}
        </div>
      </section>

      {r.byCategory.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">{t('By category')}</h3>
          <ul className="space-y-2.5">
            {r.byCategory.map((c) => (
              <li key={c.category}>
                <div className="flex items-center gap-2.5 text-sm">
                  <CategoryIcon category={c.category} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{categoryLabel(c.category)}</span>
                  <span className="shrink-0 tabular-nums">
                    {formatMoney(c.amount, cur)}
                    {c.budget ? <span className="text-slate-400 dark:text-slate-500"> / {formatMoney(c.budget, cur, { whole: true })}</span> : null}
                  </span>
                </div>
                <Bar ratio={c.budget ? c.amount / c.budget : r.spent > 0 ? c.amount / r.spent : 0} tone={c.tone ?? 'plain'} className="mt-1 h-1.5" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.biggest.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-sm font-semibold">{t('Biggest purchases')}</h3>
          <ul className="space-y-1 text-sm">
            {r.biggest.map((e) => (
              <li key={e.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate first-letter:uppercase">
                  {showNote(e.note) || categoryLabel(e.category)}{' '}
                  <span className="text-xs text-slate-400 dark:text-slate-500">{formatDateFns(fromKey(e.date), 'd MMM')}</span>
                </span>
                <span className="shrink-0 font-medium tabular-nums">{formatMoney(e.amount, e.currency)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.subscriptions.active + r.subscriptions.otherCount > 0 && (
        <section>
          <h3 className="mb-1.5 text-sm font-semibold">{t('Subscriptions')}</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {r.subscriptions.active > 0 &&
              tx(
                '{count} active, about {amount} a month.',
                { amount: <span className="font-medium text-slate-700 tabular-nums dark:text-slate-200">{formatMoney(r.subscriptions.monthly, cur)}</span> },
                { count: r.subscriptions.active },
              )}
            {r.subscriptions.otherCount > 0 && <span className="block">{t('+ {count} in other currencies', { count: r.subscriptions.otherCount })}</span>}
          </p>
          {r.subscriptions.renewed.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-sm">
              {r.subscriptions.renewed.map((s) => (
                <li key={`${s.name}-${s.date}`} className="flex justify-between gap-3 tabular-nums">
                  <span className="truncate">
                    {s.name} <span className="text-xs text-slate-400 dark:text-slate-500">{formatDateFns(fromKey(s.date), 'd MMM')}</span>
                  </span>
                  <span>{formatMoney(s.amount, s.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {AI_CONFIGURED && <Commentary report={r} cur={cur} />}
    </>
  )
}

function Commentary({ report, cur }: { report: MonthReport; cur: string }) {
  const [notes, setNotes] = useSetting<Record<string, { text: string; at: number }>>(NOTES_KEY, {})
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const saved = notes[report.month]

  async function ask() {
    haptic()
    setBusy(true)
    setError('')
    try {
      const text = await aiText({ feature: 'money-report', data: { report: reportForAi(report, cur) } })
      await setNotes({ [report.month]: { text: text.trim(), at: Date.now() } })
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t get that just now.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
      {saved ? (
        <>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Sparkles size={13} /> {t('What stands out')}
          </p>
          <p className="mt-1 text-sm leading-relaxed whitespace-pre-line">{saved.text}</p>
          <Button size="sm" variant="ghost" className="mt-1 -ms-2" disabled={busy || !online} onClick={() => void ask()}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {t('Ask again')}
          </Button>
        </>
      ) : (
        <Button size="sm" variant="subtle" disabled={busy || !online} onClick={() => void ask()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {t('What stands out?')}
        </Button>
      )}
      {!online && !saved && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('Needs the internet.')}</p>}
      {error && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </section>
  )
}
