import { format } from 'date-fns'
import { Bell, Plus, Repeat, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { removeWithUndo } from '../../components/Toast'
import { newId } from '../../db'
import { Button, Card, Chip, Empty, Field, Segmented, Sheet, Toggle, cx } from '../../components/ui'
import { fromKey, todayKey } from '../../lib/dates'
import type { Go } from '../../lib/hooks'
import type { MoneyPrefs } from '../../lib/prefs'
import type { Cycle, Subscription } from '../../types'
import {
  CYCLE_LABELS,
  CYCLE_UNIT,
  advanceRenewal,
  daysUntil,
  inDays,
  monthlyCost,
  renewDayOf,
  sortSubscriptions,
  subscriptionTotals,
  yearlyCost,
  type SubscriptionRow,
} from './calc'
import { parseAmount } from './csv'
import { currencyOptions, formatMoney, round } from './format'
import { useSubscriptions } from './hooks'
import { Approx } from './second'
import { saveSubscription } from './store'

/** Worldwide services first, then regional ones. */
const SUGGESTIONS = [
  'Netflix', 'Spotify', 'Apple Music', 'Apple TV+', 'iCloud+', 'Apple One', 'YouTube Premium', 'Disney+', 'Amazon Prime',
  'Max', 'Hulu', 'Paramount+', 'Google One', 'Microsoft 365', 'Adobe Creative Cloud', 'Dropbox', 'ChatGPT Plus',
  'Claude Pro', 'Duolingo', 'Xbox Game Pass', 'PlayStation Plus', 'Nintendo Switch Online', 'Gym', 'Mobile plan',
  'Internet', 'Shahid VIP', 'OSN+',
]

const REMIND: { value: number; label: string }[] = [
  { value: 0, label: 'On the day' },
  { value: 1, label: '1 day before' },
  { value: 2, label: '2 days before' },
  { value: 3, label: '3 days before' },
  { value: 7, label: 'A week before' },
]

export function SubscriptionsTab({ prefs, now, go }: { prefs: MoneyPrefs; now: Date; go: Go }) {
  const cur = prefs.currency
  const today = todayKey(now)
  const subs = useSubscriptions()
  const [editing, setEditing] = useState<Subscription | null>(null)
  const sorted = useMemo(() => sortSubscriptions(subs ?? []), [subs])
  const totals = useMemo(() => subscriptionTotals(subs ?? [], cur), [subs, cur])

  function add() {
    setEditing({
      id: newId(),
      name: '',
      amount: 0,
      currency: cur,
      cycle: 'monthly',
      next: today,
      remindDays: 1,
      active: 1,
      createdAt: 0,
      updatedAt: 0,
    })
  }

  return (
    <div className="space-y-4">
      <section className="card p-4" aria-label="Subscriptions total">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Every month</p>
            <p className="text-3xl leading-tight font-bold tracking-tight tabular-nums">{formatMoney(totals.monthly, cur)}</p>
            <Approx amount={totals.monthly} currency={cur} />
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 tabular-nums dark:text-slate-200">{formatMoney(totals.yearly, cur, { whole: true })}</span> a
              year · {totals.count} active
              {totals.otherCount > 0 && <span> · + {totals.otherCount} in other currencies</span>}
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={add}>
            <Plus size={15} /> Add
          </Button>
        </div>
      </section>

      <Card title="Renewals">
        {subs === undefined ? (
          <div className="h-24" />
        ) : sorted.length === 0 ? (
          <Empty icon={<Repeat size={36} />} title="No subscriptions yet">
            Add Netflix, your phone plan, the gym… and see what they really cost each month.
          </Empty>
        ) : (
          <ul className="-mx-2">
            {sorted.map((s) => {
              const days = daysUntil(s.next, today)
              const soon = s.active && days <= Math.max(3, s.remindDays)
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setEditing(s)}
                    className={cx(
                      'flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/40',
                      !s.active && 'opacity-60',
                    )}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-sm font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      {s.name.trim().charAt(0).toUpperCase() || '?'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate leading-snug font-medium">{s.name}</span>
                      <span className="block truncate text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {formatMoney(s.amount, s.currency)} / {CYCLE_UNIT[s.cycle]}
                        {s.cycle !== 'monthly' && ` · ${formatMoney(monthlyCost(s), s.currency)} a month`}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      {s.active ? (
                        <>
                          <span
                            className={cx(
                              'block text-sm font-medium',
                              soon ? 'text-amber-700 dark:text-amber-400' : 'text-slate-700 dark:text-slate-200',
                            )}
                          >
                            {days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : inDays(days)}
                          </span>
                          <span className="block text-xs text-slate-400 dark:text-slate-500">{format(fromKey(s.next), 'EEE d MMM')}</span>
                        </>
                      ) : (
                        <Chip className="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">Paused</Chip>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <p className="flex items-start gap-2 px-1 text-xs text-slate-400 dark:text-slate-500">
        <Bell size={13} className="mt-0.5 shrink-0" />
        <span>
          Hub reminds you before each renewal. Renewal dates move on by themselves once they pass.{' '}
          <button type="button" onClick={() => go('settings', { focus: 'reminders' })} className="font-medium text-accent-600 dark:text-accent-400">
            Reminder settings
          </button>
        </span>
      </p>

      <SubscriptionEditor sub={editing} today={today} onClose={() => setEditing(null)} />
    </div>
  )
}

function SubscriptionEditor({ sub, today, onClose }: { sub: Subscription | null; today: string; onClose: () => void }) {
  return sub ? <Editor key={sub.id} sub={sub} today={today} onClose={onClose} /> : null
}

function Editor({ sub, today, onClose }: { sub: SubscriptionRow; today: string; onClose: () => void }) {
  const isNew = !sub.createdAt
  const [draft, setDraft] = useState(sub)
  const [amountText, setAmountText] = useState(sub.amount ? String(sub.amount) : '')
  const set = <K extends keyof Subscription>(k: K, v: Subscription[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const amount = Math.abs(parseAmount(amountText))
  const valid = !!draft.name.trim() && Number.isFinite(amount) && amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(draft.next)
  // The day of the month it renews on: from a newly picked date, else as saved (a 31st stays the 31st after February).
  const renewDay = isNew || draft.next !== sub.next ? renewDayOf({ next: draft.next }) : renewDayOf(sub)
  const next = valid ? advanceRenewal(draft.next, draft.cycle, today, renewDay) : draft.next

  async function save() {
    if (!valid) return
    const row: SubscriptionRow = { ...draft, amount: round(amount), next, renewDay }
    if (row.renewDay === undefined) delete row.renewDay
    await saveSubscription(row)
    onClose()
  }

  async function remove() {
    onClose()
    await removeWithUndo('subscriptions', sub.id, `Deleted “${sub.name}”`)
  }

  const remindOptions = REMIND.some((r) => r.value === draft.remindDays)
    ? REMIND
    : [...REMIND, { value: draft.remindDays, label: `${draft.remindDays} days before` }]

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? 'New subscription' : 'Edit subscription'}
      footer={
        <>
          {isNew ? (
            <span />
          ) : (
            <Button variant="danger" onClick={remove}>
              <Trash2 size={16} /> Delete
            </Button>
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save} disabled={!valid}>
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
        <Field label="Name">
          <input
            className="field"
            value={draft.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="e.g. Netflix"
            list="hub-sub-suggestions"
            autoFocus={isNew}
          />
          <datalist id="hub-sub-suggestions">
            {SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label="Amount">
            <input
              className="field tabular-nums"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              inputMode="decimal"
              placeholder="0.00"
            />
          </Field>
          <Field label="Currency">
            <select className="field" value={draft.currency} onChange={(e) => set('currency', e.target.value)}>
              {currencyOptions(draft.currency).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Every">
          <Segmented
            value={draft.cycle}
            onChange={(c: Cycle) => set('cycle', c)}
            options={(Object.keys(CYCLE_LABELS) as Cycle[]).map((c) => ({ value: c, label: CYCLE_LABELS[c] }))}
          />
        </Field>
        {Number.isFinite(amount) && amount > 0 && (
          <p className="-mt-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {formatMoney(monthlyCost({ amount, cycle: draft.cycle }), draft.currency)} a month ·{' '}
            {formatMoney(yearlyCost({ amount, cycle: draft.cycle }), draft.currency)} a year
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Next renewal" hint={next !== draft.next ? `Moves on to ${format(fromKey(next), 'd MMM yyyy')}` : undefined}>
            <input type="date" className="field" value={draft.next} onChange={(e) => set('next', e.target.value)} />
          </Field>
          <Field label="Remind me">
            <select className="field" value={draft.remindDays} onChange={(e) => set('remindDays', Number(e.target.value))}>
              {remindOptions.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Active</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Paused ones don’t count in totals or remind you.</p>
          </div>
          <Toggle checked={!!draft.active} onChange={(v) => set('active', v ? 1 : 0)} label="Active" />
        </div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
