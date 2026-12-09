import { Pencil, PiggyBank, Settings2, ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Card, Field, Sheet, Skeleton, cx } from '../../components/ui'
import type { MoneyPrefs } from '../../lib/prefs'
import type { Expense } from '../../types'
import { budgetStatus, monthOf, summarize, type BudgetStatus } from './calc'
import { parseAmount } from './csv'
import { formatMoney, round } from './format'
import { useMonthExpenses, useSafeToSpend } from './hooks'
import { forecastLine } from './safe'
import { Approx } from './second'
import { TONE_TEXT } from './tones'
import { Bar, CategoryIcon, MonthSwitcher } from './ui'

const NONE: Expense[] = []

/** "SAR 1,660 left · 24 days to go · about SAR 69 per day" */
function statusLine(s: BudgetStatus, cur: string): string {
  if (s.left < 0) return `Over by ${formatMoney(-s.left, cur)}`
  const parts = [`${formatMoney(s.left, cur)} left`]
  if (s.daysLeft > 0) {
    parts.push(`${s.daysLeft} ${s.daysLeft === 1 ? 'day' : 'days'} to go`)
    if (s.perDay > 0) parts.push(`about ${formatMoney(s.perDay, cur, { whole: s.perDay >= 100 })} per day`)
  }
  return parts.join(' · ')
}

export function BudgetTab({
  prefs,
  update,
  month,
  setMonth,
  now,
  onSettings,
}: {
  prefs: MoneyPrefs
  update: (patch: Partial<MoneyPrefs>) => Promise<void>
  month: string
  setMonth: (m: string) => void
  now: Date
  onSettings: () => void
}) {
  const cur = prefs.currency
  const expenses = useMonthExpenses(month) ?? NONE
  const summary = useMemo(() => summarize(expenses, cur), [expenses, cur])
  const [editing, setEditing] = useState(false)

  const overall = prefs.budgets[''] ?? 0
  const spentBy = new Map(summary.byCategory.map((c) => [c.category, c.amount]))
  const budgeted = prefs.categories.filter((c) => (prefs.budgets[c] ?? 0) > 0)
  // Budgets for categories that were since removed still count if they have spending.
  const orphaned = Object.keys(prefs.budgets).filter((k) => k && !prefs.categories.includes(k) && (prefs.budgets[k] ?? 0) > 0)
  const rows = [...budgeted, ...orphaned]
  const unbudgeted = summary.byCategory.filter((c) => !rows.includes(c.category))

  return (
    <div className="space-y-4">
      <MonthSwitcher month={month} current={monthOf(now)} onChange={setMonth} />

      {overall > 0 ? (
        <OverallCard
          status={budgetStatus(summary.spent, overall, month, now)}
          cur={cur}
          onEdit={() => setEditing(true)}
          now={month === monthOf(now) ? now : undefined}
        />
      ) : (
        <SetOverall cur={cur} onSet={(v) => update({ budgets: { ...prefs.budgets, '': v } })} />
      )}

      <Card
        title="By category"
        action={
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            <Pencil size={13} /> Edit budgets
          </Button>
        }
      >
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Optional: give categories like Food or Shopping their own monthly limit.
          </p>
        ) : (
          <ul className="space-y-3.5">
            {rows.map((c) => {
              const s = budgetStatus(spentBy.get(c) ?? 0, prefs.budgets[c], month, now)
              return (
                <li key={c}>
                  <div className="flex items-center gap-2.5">
                    <CategoryIcon category={c} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{c}</span>
                    <span className="shrink-0 text-sm tabular-nums">
                      {formatMoney(s.spent, cur)} <span className="text-slate-400 dark:text-slate-500">/ {formatMoney(s.budget, cur)}</span>
                    </span>
                  </div>
                  <Bar ratio={s.ratio} tone={s.tone} label={`${c}: ${Math.round(s.ratio * 100)}% of budget`} className="mt-1.5" />
                  <p className={cx('mt-1 text-xs', s.tone === 'good' ? 'text-slate-500 dark:text-slate-400' : TONE_TEXT[s.tone])}>
                    {s.left < 0 ? `Over by ${formatMoney(-s.left, cur)}` : `${formatMoney(s.left, cur)} left`}
                    {s.tone === 'warn' && ' · nearly there'}
                  </p>
                </li>
              )
            })}
          </ul>
        )}
        {unbudgeted.length > 0 && (
          <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="font-medium">No budget:</span>{' '}
            {unbudgeted.map((c) => `${c.category} ${formatMoney(c.amount, cur)}`).join(' · ')}
          </p>
        )}
      </Card>

      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-xs text-slate-400 dark:text-slate-500">Budgets repeat every month, in {cur}.</p>
        <Button variant="ghost" size="sm" onClick={onSettings}>
          <Settings2 size={14} /> Currency and categories
        </Button>
      </div>

      {editing && <BudgetSheet prefs={prefs} update={update} onClose={() => setEditing(false)} />}
    </div>
  )
}

/** This month only: today's safe-to-spend and where the month is heading, in one line each. */
function SafeLine({ now, cur }: { now: Date; cur: string }) {
  const data = useSafeToSpend(now)
  if (!data) {
    return (
      <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800" aria-hidden>
        <Skeleton className="h-3.5 w-2/3" />
        <Skeleton className="h-2.5 w-1/2" />
      </div>
    )
  }
  // Shown only under a monthly budget, so this is just in case the two disagree for a moment.
  if (data.safe.budget <= 0) return null
  const s = data.safe
  const f = forecastLine(s, cur, now)
  return (
    <div className="mt-3 space-y-0.5 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">
      <p className="flex items-center gap-1.5">
        <ShieldCheck size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span className="text-slate-600 dark:text-slate-300">Safe to spend today</span>
        <span className={cx('font-semibold tabular-nums', s.today < 0 && TONE_TEXT.over)}>{formatMoney(Math.max(0, s.today), cur)}</span>
        {s.upcomingTotal > 0 && <span className="truncate text-xs text-slate-400 dark:text-slate-500">· after {formatMoney(s.upcomingTotal, cur, { whole: true })} of bills to come</span>}
      </p>
      <p className={cx('text-xs', f.tone === 'plain' || f.tone === 'good' ? 'text-slate-500 dark:text-slate-400' : TONE_TEXT[f.tone])}>{f.text}</p>
    </div>
  )
}

function OverallCard({ status: s, cur, onEdit, now }: { status: BudgetStatus; cur: string; onEdit: () => void; now?: Date }) {
  const pct = Math.round(s.ratio * 100)
  return (
    <section className="card p-4" aria-label="Monthly budget">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Monthly budget</p>
          <p className="text-2xl leading-tight font-bold tracking-tight tabular-nums">
            {formatMoney(s.spent, cur)}{' '}
            <span className="text-base font-medium text-slate-400 dark:text-slate-500">of {formatMoney(s.budget, cur)}</span>
          </p>
          <Approx amount={s.spent} currency={cur} />
        </div>
        <Button size="sm" variant="ghost" onClick={onEdit} aria-label="Edit budgets">
          <Pencil size={13} /> Edit
        </Button>
      </div>
      <Bar ratio={s.ratio} tone={s.tone} label={`${pct}% of monthly budget`} className="mt-3 h-2.5" />
      <div className="mt-2 flex items-start justify-between gap-3 text-sm">
        <p className={cx(s.tone === 'good' ? 'text-slate-600 dark:text-slate-300' : TONE_TEXT[s.tone], 'font-medium')}>{statusLine(s, cur)}</p>
        <span className={cx('shrink-0 text-xs font-semibold tabular-nums', TONE_TEXT[s.tone])}>{pct}%</span>
      </div>
      {now && <SafeLine now={now} cur={cur} />}
    </section>
  )
}

function SetOverall({ cur, onSet }: { cur: string; onSet: (v: number) => Promise<void> }) {
  const [text, setText] = useState('')
  const v = Math.abs(parseAmount(text))
  const ok = Number.isFinite(v) && v > 0
  return (
    <section className="card p-4" aria-label="Monthly budget">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          <PiggyBank size={18} />
        </span>
        <div>
          <p className="font-medium">Set a monthly budget</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">See what’s left this month and what’s safe to spend each day, bills included. It shows on your hub too.</p>
        </div>
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (ok) void onSet(round(v)).then(() => setText(''))
        }}
      >
        <input
          className="field tabular-nums"
          value={text}
          onChange={(e) => setText(e.target.value)}
          inputMode="decimal"
          placeholder={`Amount in ${cur}`}
          aria-label={`Monthly budget in ${cur}`}
        />
        <Button type="submit" variant="primary" disabled={!ok}>
          Set
        </Button>
      </form>
    </section>
  )
}

function BudgetSheet({
  prefs,
  update,
  onClose,
}: {
  prefs: MoneyPrefs
  update: (patch: Partial<MoneyPrefs>) => Promise<void>
  onClose: () => void
}) {
  const keys = ['', ...prefs.categories]
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(keys.map((k) => [k, prefs.budgets[k] ? String(prefs.budgets[k]) : ''])),
  )

  async function save() {
    const budgets: Record<string, number> = {}
    // Keep budgets of categories not shown here (e.g. removed ones) untouched.
    for (const [k, v] of Object.entries(prefs.budgets)) if (!keys.includes(k)) budgets[k] = v
    for (const k of keys) {
      const n = Math.abs(parseAmount(draft[k] ?? ''))
      if (Number.isFinite(n) && n > 0) budgets[k] = round(n)
    }
    await update({ budgets })
    onClose()
  }

  const catTotal = prefs.categories.reduce((n, c) => {
    const v = Math.abs(parseAmount(draft[c] ?? ''))
    return Number.isFinite(v) ? n + v : n
  }, 0)

  return (
    <Sheet
      open
      onClose={onClose}
      title="Budgets"
      footer={
        <>
          <span />
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save}>
              Save
            </Button>
          </div>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Field label={`Whole month (${prefs.currency})`} hint="Leave empty for no budget.">
          <input
            className="field text-base font-semibold tabular-nums"
            value={draft[''] ?? ''}
            onChange={(e) => setDraft((d) => ({ ...d, '': e.target.value }))}
            inputMode="decimal"
            placeholder="No budget"
          />
        </Field>
        <div>
          <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">Per category (optional)</p>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {prefs.categories.map((c) => (
              <li key={c} className="flex items-center gap-3 py-1.5">
                <CategoryIcon category={c} size="sm" />
                <label htmlFor={`budget-${c}`} className="min-w-0 flex-1 truncate text-sm">
                  {c}
                </label>
                <input
                  id={`budget-${c}`}
                  className="field w-32 py-1.5 text-right tabular-nums"
                  value={draft[c] ?? ''}
                  onChange={(e) => setDraft((d) => ({ ...d, [c]: e.target.value }))}
                  inputMode="decimal"
                  placeholder="—"
                />
              </li>
            ))}
          </ul>
          {catTotal > 0 && (
            <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
              Category budgets add up to {formatMoney(catTotal, prefs.currency)}.
            </p>
          )}
        </div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
