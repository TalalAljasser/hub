import { Plus, Receipt, Settings2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Card, Empty, cx } from '../../components/ui'
import { newId } from '../../db'
import { relativeDay, todayKey } from '../../lib/dates'
import type { MoneyPrefs } from '../../lib/prefs'
import type { Expense } from '../../types'
import { groupByDay, monthBounds, monthLabel, monthOf, summarize } from './calc'
import { INCOME, OTHER, findCategory } from './categories'
import { ExpenseEditor } from './ExpenseEditor'
import { formatExpense, formatMoney } from './format'
import { useMonthExpenses } from './hooks'
import { Bar, CategoryIcon, MonthSwitcher } from './ui'

const NONE: Expense[] = []

export function SpendingTab({
  prefs,
  month,
  setMonth,
  now,
  onSettings,
}: {
  prefs: MoneyPrefs
  month: string
  setMonth: (m: string) => void
  now: Date
  onSettings: () => void
}) {
  const cur = prefs.currency
  const expenses = useMonthExpenses(month)
  const all = expenses ?? NONE
  const [filter, setFilter] = useState<string | null>(null)
  const [showOthers, setShowOthers] = useState(false)
  const [editing, setEditing] = useState<Expense | null>(null)

  const summary = useMemo(() => summarize(all, cur), [all, cur])
  const shown = filter ? all.filter((e) => e.category === filter) : all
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
      <MonthSwitcher month={month} current={monthOf(now)} onChange={(m) => {
          setMonth(m)
          setFilter(null)
        }} />

      <section className="card p-4" aria-label="This month">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Spent</p>
            <p className="text-3xl leading-tight font-bold tracking-tight tabular-nums">{formatMoney(summary.spent, cur)}</p>
          </div>
          <button
            type="button"
            onClick={onSettings}
            className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label={`Main currency ${cur}. Change money settings`}
          >
            {cur} <Settings2 size={13} />
          </button>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-slate-500 dark:text-slate-400">
            Money in{' '}
            <span className="font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">{formatMoney(summary.income, cur)}</span>
          </span>
          {summary.otherCount > 0 && (
            <button
              type="button"
              onClick={() => setShowOthers((v) => !v)}
              aria-expanded={showOthers}
              className="text-xs font-medium text-accent-600 dark:text-accent-400"
            >
              + {summary.otherCount} in other currencies
            </button>
          )}
        </div>
        {showOthers && summary.others.length > 0 && (
          <ul className="mt-2 space-y-0.5 border-t border-slate-100 pt-2 text-sm dark:border-slate-800">
            {summary.others.map((o) => (
              <li key={o.currency} className="flex justify-between gap-3 text-slate-600 tabular-nums dark:text-slate-300">
                <span>{o.currency}</span>
                <span>
                  {formatMoney(o.spent, o.currency)} spent
                  {o.income > 0 && <span className="text-emerald-700 dark:text-emerald-400"> · {formatMoney(o.income, o.currency)} in</span>}
                </span>
              </li>
            ))}
            <li className="pt-1 text-xs text-slate-400 dark:text-slate-500">Shown in their own currency, not converted.</li>
          </ul>
        )}
      </section>

      {summary.byCategory.length > 0 && (
        <Card title="By category">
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
                      'w-full rounded-lg px-2 py-1.5 text-left transition',
                      active ? 'bg-accent-50 dark:bg-accent-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50',
                    )}
                    title={`${c.count} ${c.count === 1 ? 'expense' : 'expenses'}`}
                  >
                    <span className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate font-medium">{c.category}</span>
                      <span className="shrink-0 tabular-nums">
                        {formatMoney(c.amount, cur)}
                        <span className="ml-1.5 inline-block w-9 text-right text-xs text-slate-400 dark:text-slate-500">
                          {summary.spent > 0 ? Math.round((c.amount / summary.spent) * 100) : 0}%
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
        title={filter ? `${filter} in ${monthLabel(month).split(' ')[0]}` : 'Transactions'}
        action={
          <div className="flex items-center gap-1">
            {filter && (
              <Button size="sm" variant="ghost" onClick={() => setFilter(null)}>
                <X size={14} /> Show all
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={newExpense}>
              <Plus size={14} /> Add
            </Button>
          </div>
        }
      >
        {expenses === undefined ? (
          <div className="h-24" />
        ) : days.length === 0 ? (
          <Empty icon={<Receipt size={36} />} title={`Nothing in ${monthLabel(month)}`}>
            Type something like “coffee 18” above, or import a bank statement.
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
                    <ExpenseRow key={e.id} e={e} onOpen={() => setEditing(e)} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      <ExpenseEditor expense={editing} prefs={prefs} onClose={() => setEditing(null)} />
    </div>
  )
}

function ExpenseRow({ e, onOpen }: { e: Expense; onOpen: () => void }) {
  const income = e.amount < 0
  const title = e.note?.trim() || e.category
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
      >
        <CategoryIcon category={e.category} income={income && e.category === INCOME} />
        <span className="min-w-0 flex-1">
          <span className="block truncate leading-snug first-letter:uppercase">{title}</span>
          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
            {e.category}
            {e.source === 'import' && ' · Imported'}
          </span>
        </span>
        <span
          className={cx(
            'shrink-0 text-right font-medium tabular-nums',
            income ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100',
          )}
        >
          {formatExpense(e.amount, e.currency)}
        </span>
      </button>
    </li>
  )
}
