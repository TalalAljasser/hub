import { addYears } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, FileClock, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { db } from '../../db'
import { removeWithUndo } from '../../components/Toast'
import { Button, Card, Empty, Field, PageHeader, Sheet, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { formatDateFns, t, tn } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { Go } from '../../lib/hooks'
import type { Expiry, ExpiryKind, Subscription } from '../../types'
import { CYCLE_SHORT, EXPIRY_KINDS, EXPIRY_KIND_ORDER, formatMoney } from './kinds'
import { daysBetween, expiryStatus, expiryWords, nextRenewal, whenWords, type ExpiryStatus } from './logic'
import { saveExpiry } from './store'
import { TabSkeleton } from '../help/Loading'

const NO_SUBS: Subscription[] = []

const STATUS_TEXT: Record<ExpiryStatus, string> = {
  expired: 'font-semibold text-rose-600 dark:text-rose-400',
  soon: 'font-medium text-amber-600 dark:text-amber-400',
  ok: 'text-slate-400 dark:text-slate-500',
}

const STATUS_ICON: Record<ExpiryStatus, string> = {
  expired: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300',
  soon: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  ok: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
}

const REMIND_OPTIONS = [0, 7, 14, 30, 60, 90, 180]

function remindLabel(n: number): string {
  if (n === 0) return t('On the day')
  if (n % 30 === 0 && n >= 60) return tn(n / 30, '{n} month before', '{n} months before')
  return tn(n, '{n} day before', '{n} days before')
}

const fullDate = (key: string) => formatDateFns(fromKey(key), 'd MMM yyyy')

export function RenewalsTab({ today, go }: { today: string; go: Go }) {
  const expiries = useLiveQuery(() => db.expiries.orderBy('date').toArray(), [])
  const subs = useLiveQuery(() => db.subscriptions.toArray(), []) ?? NO_SUBS
  const [editing, setEditing] = useState<Expiry | 'new' | null>(null)

  const rows = useMemo(
    () =>
      (expiries ?? []).map((e) => {
        const days = daysBetween(today, e.date)
        return { e, days, status: expiryStatus(days, e.remindDays) }
      }),
    [expiries, today],
  )
  const renewals = useMemo(
    () =>
      subs
        .filter((s) => s.active && s.next)
        .map((s) => {
          const date = nextRenewal(s.next, s.cycle, today, (s as { renewDay?: number }).renewDay)
          return { s, date, days: daysBetween(today, date) }
        })
        .sort((a, b) => a.date.localeCompare(b.date) || a.s.name.localeCompare(b.s.name)),
    [subs, today],
  )

  if (!expiries) return <TabSkeleton />
  const expired = rows.filter((r) => r.status === 'expired').length
  const soon = rows.filter((r) => r.status === 'soon').length
  const summary =
    rows.length === 0
      ? t('IDs, passport, licence, insurance and more')
      : expired + soon === 0
        ? t('Everything’s up to date ✓')
        : [expired && tn(expired, '{n} expired', '{n} expired'), soon && tn(soon, '{n} due soon', '{n} due soon')].filter(Boolean).join(' · ')

  return (
    <div className="space-y-4">
      <PageHeader
        subtitle={summary}
        action={
          <Button variant="primary" size="sm" onClick={() => setEditing('new')}>
            <Plus size={15} /> {t('Add')}
          </Button>
        }
      />

      {rows.length === 0 ? (
        <div className="card">
          <Empty icon={<FileClock size={40} />} title={t('Nothing tracked yet')}>
            {t('Add your ID, passport, driving licence or car insurance, and {app} will remind you before they run out.', { app: APP_NAME })}
          </Empty>
        </div>
      ) : (
        <section className="card p-2 md:p-3">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map(({ e, days, status }) => {
              const info = EXPIRY_KINDS[e.kind] ?? EXPIRY_KINDS.other
              const kindLabel = t(info.label)
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => setEditing(e)}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-start transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', STATUS_ICON[status])}>
                      <info.icon size={19} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{e.name}</span>
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {fullDate(e.date)}
                        {e.name !== info.label && e.name !== kindLabel && ` · ${kindLabel}`}
                      </span>
                    </span>
                    <span className={cx('shrink-0 text-end text-sm', STATUS_TEXT[status])}>{expiryWords(days)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <Card
        title={t('Subscriptions')}
        icon={<RefreshCw size={15} className="text-slate-400" />}
        action={
          <Button size="sm" variant="ghost" onClick={() => go('money', { tab: 'subscriptions' })}>
            {t('Manage in Money')} <ArrowRight size={14} className="rtl:-scale-x-100" />
          </Button>
        }
      >
        {renewals.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('No active subscriptions. Add them in Money to see renewals here.')}</p>
        ) : (
          <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
            {renewals.map(({ s, date, days }) => (
              <li key={s.id} className="flex items-center gap-3 px-2 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{s.name}</span>
                  <span className="block text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {formatMoney(s.amount, s.currency)}
                    {CYCLE_SHORT[s.cycle] ? t(CYCLE_SHORT[s.cycle]) : ''}
                  </span>
                </span>
                <span className="shrink-0 text-end">
                  <span className={cx('block text-sm', days <= 3 ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-slate-600 dark:text-slate-300')}>
                    {whenWords(days)}
                  </span>
                  <span className="block text-xs text-slate-400 dark:text-slate-500">{formatDateFns(fromKey(date), 'EEE d MMM')}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {editing && <ExpirySheet expiry={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

/* ---------- Add / edit ---------- */

function ExpirySheet({ expiry, onClose }: { expiry: Expiry | null; onClose: () => void }) {
  const [kind, setKind] = useState<ExpiryKind>(expiry?.kind ?? 'id')
  const [name, setName] = useState(expiry?.name ?? t(EXPIRY_KINDS.id.label))
  const [date, setDate] = useState(expiry?.date ?? '')
  const [remindDays, setRemindDays] = useState(expiry?.remindDays ?? 30)
  const [notes, setNotes] = useState(expiry?.notes ?? '')
  const options = REMIND_OPTIONS.includes(remindDays) ? REMIND_OPTIONS : [...REMIND_OPTIONS, remindDays].sort((a, b) => a - b)
  const canSave = !!name.trim() && /^\d{4}-\d{2}-\d{2}$/.test(date)

  function pickKind(k: ExpiryKind) {
    // Keep a name the user typed; otherwise follow the kind.
    if (!name.trim() || name === t(EXPIRY_KINDS[kind].label)) setName(t(EXPIRY_KINDS[k].label))
    setKind(k)
  }

  function pushYears(n: number) {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(date) ? fromKey(date) : new Date()
    setDate(toKey(addYears(base, n)))
  }

  async function save() {
    if (!canSave) return
    await saveExpiry(expiry?.id ?? null, { name, kind, date, remindDays, notes })
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={expiry ? t('Edit') : t('Add something that expires')}
      footer={
        <>
          {expiry ? (
            <Button
              variant="danger"
              onClick={async () => {
                await removeWithUndo('expiries', expiry.id, t('Deleted “{name}”', { name: expiry.name }))
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={() => void save()} disabled={!canSave}>
            {expiry ? t('Save') : t('Add')}
          </Button>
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
        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Kind')}</span>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={t('Kind')}>
            {EXPIRY_KIND_ORDER.map((k) => {
              const info = EXPIRY_KINDS[k]
              const on = kind === k
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => pickKind(k)}
                  className={cx(
                    'flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-center text-xs font-medium transition',
                    on
                      ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-400 dark:bg-accent-500/15 dark:text-accent-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800',
                  )}
                >
                  <info.icon size={18} />
                  {t(info.label)}
                </button>
              )
            })}
          </div>
        </div>

        <Field label={t('Name')}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Passport')} />
        </Field>

        <div>
          <Field label={t('Expires on')}>
            <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-400 dark:text-slate-500">{date ? (expiry ? t('Renewed? Add:') : t('Add:')) : t('From today:')}</span>
            {[1, 5, 10].map((n) => (
              <Button key={n} size="sm" onClick={() => pushYears(n)}>
                {tn(n, '+{n} year', '+{n} years')}
              </Button>
            ))}
          </div>
        </div>

        <Field label={t('Remind me')} hint={t('You’ll also get a reminder on the day it expires.')}>
          <select className="field" value={remindDays} onChange={(e) => setRemindDays(Number(e.target.value))}>
            {options.map((n) => (
              <option key={n} value={n}>
                {remindLabel(n)}
              </option>
            ))}
          </select>
        </Field>

        <Field label={t('Notes')}>
          <textarea
            className="field min-h-20 resize-y"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('Where to renew, documents needed…')}
          />
        </Field>
      </form>
    </Sheet>
  )
}
