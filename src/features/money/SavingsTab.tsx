import { Archive, ArchiveRestore, ChevronDown, Minus, PiggyBank, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { SwipeRow } from '../../components/SwipeRow'
import { removeWithUndo, toast } from '../../components/Toast'
import { Button, ColorPicker, Empty, Field, Segmented, Sheet, cx } from '../../components/ui'
import { newId } from '../../db'
import { formatDateFns, formatNumber, t } from '../../i18n'
import { DOT } from '../../lib/colors'
import { fromKey, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { MoneyPrefs } from '../../lib/prefs'
import type { SavingsGoal } from '../../types'
import { parseAmount } from './csv'
import { currencyOptions, formatMoney, round } from './format'
import { useRates } from './fx'
import { planGoal, progress, sortGoals, totalSaved, type GoalPlan } from './savings'
import { depositTo, saveGoal, setArchived, useSavingsGoals } from './savingsStore'
import { Approx } from './second'

const percent = (ratio: number) => formatNumber(ratio, { style: 'percent', maximumFractionDigits: 0 })

export function SavingsTab({ prefs, now }: { prefs: MoneyPrefs; now: Date }) {
  const cur = prefs.currency
  const today = todayKey(now)
  const goals = useSavingsGoals()
  const rates = useRates(cur)
  const [editing, setEditing] = useState<SavingsGoal | null>(null)
  const [moving, setMoving] = useState<SavingsGoal | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const open = useMemo(() => sortGoals(goals ?? []), [goals])
  const archived = (goals ?? []).filter((g) => g.archived)
  const total = useMemo(() => totalSaved(goals ?? [], cur, rates), [goals, cur, rates])

  function add() {
    haptic()
    setEditing({ id: newId(), name: '', target: 0, saved: 0, currency: cur, color: 'teal', archived: 0, createdAt: 0, updatedAt: 0 })
  }

  return (
    <div className="space-y-4">
      <section className="card p-4" aria-label={t('Savings total')}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('Saved towards goals')}</p>
            <p className="text-3xl leading-tight font-bold tracking-tight tabular-nums">{formatMoney(total.total, cur)}</p>
            <Approx amount={total.total} currency={cur} />
            {total.leftOut > 0 && <p className="text-xs text-slate-400 dark:text-slate-500">{t('+ {count} in other currencies', { count: total.leftOut })}</p>}
          </div>
          <Button variant="primary" size="sm" onClick={add}>
            <Plus size={15} /> {t('New goal')}
          </Button>
        </div>
      </section>

      {goals === undefined ? (
        <div className="h-24" />
      ) : open.length === 0 ? (
        <section className="card">
          <Empty icon={<PiggyBank size={36} />} title={t('No savings goals yet')}>
            {t('Add one, like a new laptop or a trip, and Hub works out how much to put away each week.')}
          </Empty>
        </section>
      ) : (
        <ul className="space-y-3">
          {open.map((g) => (
            <li key={g.id}>
              <SwipeRow
                className="rounded-2xl"
                right={{ label: t('Add money'), icon: <Plus size={16} />, tone: 'bg-emerald-500', onAction: () => setMoving(g) }}
                left={{ label: t('Delete'), icon: <Trash2 size={16} />, tone: 'bg-rose-500', onAction: () => void removeWithUndo('savingsGoals', g.id, t('Deleted “{name}”', { name: g.name })) }}
              >
                <GoalCard goal={g} today={today} onOpen={() => setEditing(g)} onMove={() => setMoving(g)} />
              </SwipeRow>
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            aria-expanded={showArchived}
            className="flex items-center gap-1 px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
          >
            {t('Archived ({count})', { count: archived.length })} <ChevronDown size={13} className={cx('transition', showArchived && 'rotate-180')} />
          </button>
          {showArchived && (
            <ul className="card mt-2 divide-y divide-slate-100 px-3 dark:divide-slate-800">
              {archived.map((g) => (
                <li key={g.id} className="flex items-center gap-3 py-2">
                  <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', DOT[g.color])} />
                  <span className="min-w-0 flex-1 truncate text-sm">{g.name}</span>
                  <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">{formatMoney(g.saved, g.currency)}</span>
                  <Button size="sm" variant="ghost" onClick={() => void setArchived(g.id, false)}>
                    <ArchiveRestore size={14} /> {t('Restore')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {open.length > 0 && <p className="px-1 text-xs text-slate-400 dark:text-slate-500">{t('Swipe a goal right to add money, left to delete it.')}</p>}

      {editing && <GoalEditor goal={editing} onClose={() => setEditing(null)} />}
      {moving && <MoveSheet goal={moving} today={today} onClose={() => setMoving(null)} />}
    </div>
  )
}

function planText(p: GoalPlan, g: SavingsGoal): string {
  switch (p.status) {
    case 'done':
      return t('Goal reached. Well done!')
    case 'no-deadline':
      return t('{amount} to go', { amount: formatMoney(p.left, g.currency) })
    case 'passed':
      return t('The deadline has passed: {amount} to go', { amount: formatMoney(p.left, g.currency) })
    case 'on-track': {
      const by = formatDateFns(fromKey(g.deadline!), 'd MMM yyyy')
      return p.weeks === 1
        ? t('Save {amount} this week to make it by {date}', { amount: formatMoney(p.left, g.currency), date: by })
        : t('Save {amount} a week to make it by {date}', { amount: formatMoney(p.perWeek!, g.currency), date: by })
    }
  }
}

function GoalCard({ goal: g, today, onOpen, onMove }: { goal: SavingsGoal; today: string; onOpen: () => void; onMove: () => void }) {
  const p = planGoal(g, today)
  const ratio = progress(g)
  return (
    <div className="card p-4">
      <div className="flex items-start gap-3">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-start" aria-label={t('Edit {name}', { name: g.name })}>
          <span className="flex items-center gap-2">
            <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', DOT[g.color])} />
            <span className="truncate font-semibold">{g.name}</span>
          </span>
          <span className="mt-1 block text-sm tabular-nums">
            <span className="font-semibold">{formatMoney(g.saved, g.currency)}</span>{' '}
            <span className="text-slate-400 dark:text-slate-500">{t('of {amount}', { amount: formatMoney(g.target, g.currency) })}</span>{' '}
            <Approx amount={g.saved} currency={g.currency} />
          </span>
        </button>
        <Button size="sm" variant="subtle" onClick={onMove} aria-label={t('Add money to {name}', { name: g.name })}>
          <Plus size={14} /> {t('Add')}
        </Button>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, ratio) * 100)} aria-label={t('{name}: {percent} saved', { name: g.name, percent: percent(Math.min(1, ratio)) })}>
        <div className={cx('h-full rounded-full transition-[width]', DOT[g.color])} style={{ width: `${Math.min(100, ratio * 100)}%`, minWidth: ratio > 0 ? 4 : 0 }} />
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-3 text-xs">
        <span className={cx(p.status === 'done' ? 'font-medium text-emerald-700 dark:text-emerald-400' : p.status === 'passed' ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400')}>
          {planText(p, g)}
        </span>
        <span className="shrink-0 font-semibold text-slate-500 tabular-nums dark:text-slate-400">{percent(Math.min(1, ratio))}</span>
      </div>
    </div>
  )
}

function GoalEditor({ goal, onClose }: { goal: SavingsGoal; onClose: () => void }) {
  const isNew = !goal.createdAt
  const [draft, setDraft] = useState(goal)
  const [targetText, setTargetText] = useState(goal.target ? String(goal.target) : '')
  const [savedText, setSavedText] = useState(goal.saved ? String(goal.saved) : '')
  const target = Math.abs(parseAmount(targetText))
  const saved = savedText.trim() ? Math.abs(parseAmount(savedText)) : 0
  const valid = !!draft.name.trim() && Number.isFinite(target) && target > 0 && Number.isFinite(saved)

  async function save() {
    if (!valid) return
    haptic('success')
    await saveGoal({ ...draft, target: round(target), saved: round(saved) })
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? t('New savings goal') : t('Edit goal')}
      footer={
        <>
          {isNew ? (
            <span />
          ) : (
            <div className="flex gap-1">
              <Button
                variant="danger"
                aria-label={t('Delete')}
                onClick={() => {
                  onClose()
                  void removeWithUndo('savingsGoals', goal.id, t('Deleted “{name}”', { name: goal.name }))
                }}
              >
                <Trash2 size={16} /> <span className="hidden sm:inline">{t('Delete')}</span>
              </Button>
              <Button
                variant="ghost"
                aria-label={t('Archive')}
                onClick={() => {
                  onClose()
                  void setArchived(goal.id, true).then(() => toast(t('Archived “{name}”', { name: goal.name }), { undo: () => setArchived(goal.id, false) }))
                }}
              >
                <Archive size={16} /> <span className="hidden sm:inline">{t('Archive')}</span>
              </Button>
            </div>
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={!valid}>
              {t('Save')}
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
        <Field label={t('What for?')}>
          <input className="field" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={t('e.g. New laptop')} autoFocus={isNew} maxLength={60} />
        </Field>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label={t('Target')}>
            <input className="field tabular-nums" value={targetText} onChange={(e) => setTargetText(e.target.value)} inputMode="decimal" placeholder="0.00" />
          </Field>
          <Field label={t('Currency')}>
            <select className="field" value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })}>
              {currencyOptions(draft.currency).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Saved so far')}>
            <input className="field tabular-nums" value={savedText} onChange={(e) => setSavedText(e.target.value)} inputMode="decimal" placeholder="0" />
          </Field>
          <Field label={t('By (optional)')}>
            <input type="date" className="field" value={draft.deadline ?? ''} onChange={(e) => setDraft({ ...draft, deadline: e.target.value || undefined })} />
          </Field>
        </div>
        <Field label={t('Colour')}>
          <ColorPicker value={draft.color} onChange={(color) => setDraft({ ...draft, color })} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}

function MoveSheet({ goal, today, onClose }: { goal: SavingsGoal; today: string; onClose: () => void }) {
  const [kind, setKind] = useState<'in' | 'out'>('in')
  const [text, setText] = useState('')
  const [date, setDate] = useState(today)
  const value = Math.abs(parseAmount(text))
  const valid = Number.isFinite(value) && value > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && (kind === 'in' || goal.saved > 0)
  const recent = [...(goal.deposits ?? [])].reverse().slice(0, 5)

  async function save() {
    if (!valid) return
    await depositTo(goal.id, round(kind === 'in' ? value : -value), date)
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={goal.name}
      footer={
        <>
          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {t('{saved} of {target}', { saved: formatMoney(goal.saved, goal.currency), target: formatMoney(goal.target, goal.currency) })}
          </span>
          <Button variant="primary" onClick={() => void save()} disabled={!valid}>
            {kind === 'in' ? <Plus size={16} /> : <Minus size={16} />} {kind === 'in' ? t('Add') : t('Take out')}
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
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'in', label: t('Put in') },
            { value: 'out', label: t('Take out') },
          ]}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Amount ({code})', { code: goal.currency })}>
            <input className="field text-base font-semibold tabular-nums" value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" placeholder="0.00" autoFocus />
          </Field>
          <Field label={t('Date')}>
            <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {recent.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t('Recently')}</p>
            <ul className="space-y-0.5 text-sm">
              {recent.map((d, i) => (
                <li key={`${d.date}-${i}`} className="flex justify-between gap-3 tabular-nums">
                  <span className="text-slate-500 dark:text-slate-400">{formatDateFns(fromKey(d.date), 'd MMM yyyy')}</span>
                  <span className={d.amount < 0 ? 'text-slate-600 dark:text-slate-300' : 'text-emerald-700 dark:text-emerald-400'}>
                    {formatMoney(d.amount, goal.currency, { plus: true })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
