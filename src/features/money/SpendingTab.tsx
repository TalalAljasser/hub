import { BarChart3, Check, CheckSquare, EyeOff, Loader2, Plus, Receipt, Settings2, Sparkles, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, Card, Empty, cx } from '../../components/ui'
import { newId } from '../../db'
import { formatNumber, t, tn } from '../../i18n'
import { tx } from '../../i18n/react'
import { AI_CONFIGURED } from '../../lib/ai'
import { relativeDay, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useOnline } from '../../lib/hooks'
import type { MoneyPrefs } from '../../lib/prefs'
import type { Expense } from '../../types'
import { sortOthers } from './aiCategories'
import { showNote } from './applepay'
import { groupByDay, monthBounds, monthLabel, monthName, monthOf, shiftMonth, summarize } from './calc'
import { INCOME, OTHER, categoryLabel, findCategory } from './categories'
import { ExpenseEditor } from './ExpenseEditor'
import { removeExpenses, setCategory, setExcluded } from './store'
import { formatExpense, formatMoney } from './format'
import { convert, useRates } from './fx'
import { useMonthExpenses } from './hooks'
import { ReportBanner, ReportSheet } from './ReportSheet'
import { SafeCard } from './SafeCard'
import { Approx } from './second'
import { Bar, CategoryIcon, MonthSwitcher } from './ui'

const NONE: Expense[] = []

export function SpendingTab({
  prefs,
  month,
  setMonth,
  now,
  onSettings,
  onBudget,
}: {
  prefs: MoneyPrefs
  month: string
  setMonth: (m: string) => void
  now: Date
  onSettings: () => void
  /** Open the Budget tab (to set a budget) */
  onBudget: () => void
}) {
  const cur = prefs.currency
  const expenses = useMonthExpenses(month)
  const all = expenses ?? NONE
  const rates = useRates(cur)
  const online = useOnline()
  const [filter, setFilter] = useState<string | null>(null)
  const [showOthers, setShowOthers] = useState(false)
  const [editing, setEditing] = useState<Expense | null>(null)
  const [report, setReport] = useState<string | null>(null)
  const [sorting, setSorting] = useState(false)
  const current = monthOf(now)
  const other = findCategory(OTHER, prefs.categories) ?? OTHER
  const unsorted = all.filter((e) => e.source === 'import' && e.category === other && e.note && !e.excluded && e.amount > 0)

  async function sortWithAi() {
    haptic()
    setSorting(true)
    try {
      const n = await sortOthers(unsorted)
      toast(n ? tn(n, 'Filed {n} payment in better categories', 'Filed {n} payments in better categories') : t('Claude couldn’t place any of them better'), { tone: n ? 'success' : 'default' })
    } catch (e) {
      toast(e instanceof Error ? e.message : t('Couldn’t sort them just now.'), { tone: 'error' })
    } finally {
      setSorting(false)
    }
  }
  // Select mode: tick several transactions, then delete them, stop counting them or re-file them.
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const stopSelecting = () => {
    setSelecting(false)
    setPicked(new Set())
  }
  const summary = useMemo(() => summarize(all, cur), [all, cur])
  const shown = filter ? all.filter((e) => e.category === filter) : all
  // Only ticked rows still on screen: after switching month or category, hidden ones aren't touched.
  const pickedRows = shown.filter((e) => picked.has(e.id))
  const pickedIds = pickedRows.map((e) => e.id)
  const allExcluded = pickedRows.length > 0 && pickedRows.every((e) => e.excluded)
  async function bulkDelete() {
    const n = pickedIds.length
    await removeExpenses(pickedIds, tn(n, 'Deleted {n} transaction', 'Deleted {n} transactions'))
    stopSelecting()
  }
  const days = useMemo(() => groupByDay(shown, cur), [shown, cur])
  const max = summary.byCategory[0]?.amount ?? 0

  function newExpense() {
    const { start, end } = monthBounds(month)
    const today = todayKey(now)
    const date = today >= start && today <= end ? today : start
    setEditing({
      id: newId(),
      amount: 0,
      currency: cur,
      category: filter ?? findCategory(OTHER, prefs.categories) ?? prefs.categories[0] ?? OTHER,
      date,
      source: 'manual',
      createdAt: 0,
      updatedAt: 0,
    })
  }

  return (
    <div className="space-y-4">
      <ReportBanner now={now} prefs={prefs} onOpen={setReport} />
      {month === current && <SafeCard now={now} onSetBudget={onBudget} />}

      <MonthSwitcher month={month} current={current} onChange={(m) => {
          setMonth(m)
          setFilter(null)
        }} />

      <section className="card p-4" aria-label={t('This month')}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('Spent')}</p>
            <p className="text-3xl leading-tight font-bold tracking-tight tabular-nums">{formatMoney(summary.spent, cur)}</p>
            <Approx amount={summary.spent} currency={cur} />
          </div>
          <button
            type="button"
            onClick={onSettings}
            className="relative tap-target flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label={t('Main currency {code}. Change money settings', { code: cur })}
          >
            {cur} <Settings2 size={13} />
          </button>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-slate-500 dark:text-slate-400">
            {tx('Money in {amount}', {
              amount: <span className="font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">{formatMoney(summary.income, cur)}</span>,
            })}
          </span>
          {summary.excludedCount > 0 && (
            <span className="text-xs text-slate-400 dark:text-slate-500">{t('{count} not counted', { count: summary.excludedCount })}</span>
          )}
          {summary.otherCount > 0 && (
            <button
              type="button"
              onClick={() => setShowOthers((v) => !v)}
              aria-expanded={showOthers}
              className="text-xs font-medium text-accent-600 dark:text-accent-400"
            >
              {t('+ {count} in other currencies', { count: summary.otherCount })}
            </button>
          )}
        </div>
        {showOthers && summary.others.length > 0 && (
          <ul className="mt-2 space-y-0.5 border-t border-slate-100 pt-2 text-sm dark:border-slate-800">
            {summary.others.map((o) => {
              const approx = o.spent > 0 ? convert(o.spent, o.currency, cur, rates) : null
              return (
                <li key={o.currency} className="flex justify-between gap-3 text-slate-600 tabular-nums dark:text-slate-300">
                  <span>{o.currency}</span>
                  <span className="text-end">
                    {t('{amount} spent', { amount: formatMoney(o.spent, o.currency) })}
                    {approx !== null && <span className="text-xs text-slate-400 dark:text-slate-500"> ≈ {formatMoney(approx, cur)}</span>}
                    {o.income > 0 && <span className="text-emerald-700 dark:text-emerald-400"> · {t('{amount} in', { amount: formatMoney(o.income, o.currency) })}</span>}
                  </span>
                </li>
              )
            })}
            <li className="pt-1 text-xs text-slate-400 dark:text-slate-500">
              {rates
                ? t('Kept in their own currency and left out of totals; ≈ at the {date} rate.', { date: rates.date })
                : t('Kept in their own currency and left out of totals.')}
            </li>
          </ul>
        )}
        <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <Button size="sm" variant="ghost" className="-ms-2" onClick={() => setReport(month === current ? shiftMonth(month, -1) : month)}>
            <BarChart3 size={14} /> {month === current ? t('Monthly reports') : t('{month} report', { month: monthName(month) })}
          </Button>
          {AI_CONFIGURED && unsorted.length > 0 && (
            <Button size="sm" variant="ghost" disabled={sorting || !online} onClick={() => void sortWithAi()}>
              {sorting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}{' '}
              {t('Sort {count} in {category} with AI', { count: unsorted.length, category: categoryLabel(other) })}
            </Button>
          )}
        </div>
      </section>

      {summary.byCategory.length > 0 && (
        <Card title={t('By category')}>
          <ul className="-mx-2 space-y-0.5">
            {summary.byCategory.map((c) => {
              const active = filter === c.category
              return (
                <li key={c.category}>
                  <button
                    type="button"
                    onClick={() => setFilter(active ? null : c.category)}
                    aria-pressed={active}
                    className={cx(
                      'w-full rounded-lg px-2 py-1.5 text-start transition',
                      active ? 'bg-accent-50 dark:bg-accent-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50',
                    )}
                    title={tn(c.count, '{n} expense', '{n} expenses')}
                  >
                    <span className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate font-medium">{categoryLabel(c.category)}</span>
                      <span className="shrink-0 tabular-nums">
                        {formatMoney(c.amount, cur)}
                        <span className="ms-1.5 inline-block w-9 text-end text-xs text-slate-400 dark:text-slate-500">
                          {formatNumber(summary.spent > 0 ? c.amount / summary.spent : 0, { style: 'percent', maximumFractionDigits: 0 })}
                        </span>
                      </span>
                    </span>
                    <Bar ratio={max > 0 ? c.amount / max : 0} className="mt-1 h-1.5" />
                  </button>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <Card
        title={filter ? t('{category} in {month}', { category: categoryLabel(filter), month: monthName(month) }) : t('Transactions')}
        action={
          selecting ? (
            <Button size="sm" variant="ghost" onClick={stopSelecting}>
              {t('Done')}
            </Button>
          ) : (
          <div className="flex items-center gap-1">
            {days.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setSelecting(true)}>
                <CheckSquare size={14} /> {t('Select')}
              </Button>
            )}
            {filter && (
              <Button size="sm" variant="ghost" onClick={() => setFilter(null)}>
                <X size={14} /> {t('Show all')}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={newExpense}>
              <Plus size={14} /> {t('Add')}
            </Button>
          </div>
          )
        }
      >
        {expenses === undefined ? (
          <div className="h-24" />
        ) : days.length === 0 ? (
          <Empty icon={<Receipt size={36} />} title={t('Nothing in {month}', { month: monthLabel(month) })}>
            {t('Type something like “coffee 18” above, or import a bank statement.')}
          </Empty>
        ) : (
          <div className="-mx-2">
            {days.map((d) => (
              <div key={d.date} className="mt-3 first:mt-0">
                <h3 className="flex items-baseline justify-between px-2 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                  <span>{relativeDay(d.date, now)}</span>
                  {d.spent > 0 && <span className="font-medium tracking-normal normal-case tabular-nums">{formatMoney(d.spent, cur)}</span>}
                </h3>
                <ul className="mt-0.5">
                  {d.items.map((e) => (
                    <ExpenseRow
                      key={e.id}
                      e={e}
                      selecting={selecting}
                      picked={picked.has(e.id)}
                      onOpen={() => (selecting ? toggle(e.id) : setEditing(e))}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      {selecting && (
        <div className="pb-safe sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:mx-0 md:rounded-2xl md:border dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex flex-wrap items-center gap-2">
            <span className="me-auto text-sm font-medium">{t('{count} selected', { count: pickedIds.length })}</span>
            <select
              aria-label={t('Move to category')}
              disabled={!pickedIds.length}
              value=""
              onChange={(ev) => ev.target.value && void setCategory(pickedIds, ev.target.value).then(stopSelecting)}
              className="field w-auto py-1.5 text-sm"
            >
              <option value="">{t('Category…')}</option>
              {[...new Set([...prefs.categories, INCOME])].map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
            </select>
            <Button size="sm" disabled={!pickedIds.length} onClick={() => void setExcluded(pickedIds, !allExcluded).then(stopSelecting)}>
              {allExcluded ? <Check size={14} /> : <EyeOff size={14} />} {allExcluded ? t('Count') : t('Don’t count')}
            </Button>
            <Button size="sm" variant="danger" disabled={!pickedIds.length} onClick={() => void bulkDelete()}>
              <Trash2 size={14} /> {t('Delete')}
            </Button>
          </div>
        </div>
      )}

      <ExpenseEditor expense={editing} prefs={prefs} onClose={() => setEditing(null)} />
      {report && <ReportSheet month={report} now={now} prefs={prefs} onClose={() => setReport(null)} />}
    </div>
  )
}

function ExpenseRow({ e, onOpen, selecting, picked }: { e: Expense; onOpen: () => void; selecting: boolean; picked: boolean }) {
  const income = e.amount < 0
  const title = showNote(e.note) || categoryLabel(e.category)
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-pressed={selecting ? picked : undefined}
        className={cx(
          'flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start transition hover:bg-slate-50 dark:hover:bg-slate-800/40',
          picked && 'bg-accent-50 dark:bg-accent-500/10',
        )}
      >
        {selecting && (
          <span
            className={cx(
              'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2',
              picked ? 'border-accent-600 bg-accent-600 text-white' : 'border-slate-300 dark:border-slate-600',
            )}
          >
            {picked && <Check size={13} strokeWidth={3} />}
          </span>
        )}
        <span className={cx('contents', e.excluded && '[&>*]:opacity-50')}>
        <CategoryIcon category={e.category} income={income && e.category === INCOME} />
        <span className="min-w-0 flex-1">
          <span className="block truncate leading-snug first-letter:uppercase">{title}</span>
          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
            {categoryLabel(e.category)}
            {e.source === 'import' && ` · ${e.via ?? t('Imported')}`}
            {e.excluded ? ` · ${t('Not counted')}` : ''}
          </span>
        </span>
        <span
          className={cx(
            'shrink-0 text-end font-medium tabular-nums',
            income ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100',
          )}
        >
          <span className={cx('block', e.excluded && 'line-through')}>{formatExpense(e.amount, e.currency)}</span>
          {e.originalCurrency && e.originalAmount !== undefined && (
            <span className="block text-xs font-normal text-slate-400 dark:text-slate-500">{formatExpense(e.originalAmount, e.originalCurrency)}</span>
          )}
        </span>
        </span>
      </button>
    </li>
  )
}
