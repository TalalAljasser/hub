import { Archive, ArchiveRestore, Check, ChevronDown, ChevronUp, Flame, Minus, Plus, Repeat2, Trash2 } from 'lucide-react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { Button, ColorPicker, Empty, Field, IconButton, Sheet, cx } from '../../components/ui'
import { formatDateFns, formatNumber, t, tn } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { DOT } from '../../lib/colors'
import { fromKey, todayKey } from '../../lib/dates'
import { useNow } from '../../lib/hooks'
import { COLORS, type ColorName, type Habit } from '../../types'
import { useAllHabitLogs, useHabits } from './data'
import { HABIT_PRESETS, countMap, countsFor, isMet, lastDays, localPreset, presetLabel, progress, sortHabits, streak, type DayMark, type HabitPreset } from './habits'
import { FAINT, RING_TEXT } from './colors'
import { Ring } from './Ring'
import { addHabit, bumpHabit, moveHabit, removeHabit, setHabitArchived, updateHabit, type HabitInput } from './store'

export function HabitsView() {
  const now = useNow(60_000)
  const today = todayKey(now)
  const habits = useHabits()
  const logs = useAllHabitLogs()
  const counts = useMemo(() => countMap(logs), [logs])
  const [editing, setEditing] = useState<Habit | 'new' | null>(null)
  const [reorder, setReorder] = useState(false)

  const active = sortHabits(habits)
  const archived = habits.filter((h) => h.archived).sort((a, b) => a.name.localeCompare(b.name))
  const done = active.filter((h) => isMet(countsFor(counts, h.id)(today), h.target)).length
  const presets = HABIT_PRESETS.map(localPreset)
  // With one habit left there's no Done button, so reordering ends by itself.
  const reordering = reorder && active.length > 1

  return (
    <div className="space-y-4">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {active.length === 0 ? t('Small things, every day.') : t('{done} of {total} done today', { done, total: active.length })}
        </p>
        <div className="flex items-center gap-1">
          {active.length > 1 && (
            <Button size="sm" variant="ghost" onClick={() => setReorder((r) => !r)}>
              {reorder ? t('Done') : t('Reorder')}
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={() => setEditing('new')}>
            <Plus size={15} /> {t('Habit')}
          </Button>
        </div>
      </div>

      {active.length === 0 ? (
        <div className="card">
          <Empty icon={<Repeat2 size={40} />} title={t('No habits yet')}>
            {t('Pick one to start, or add your own.')}
          </Empty>
          <div className="-mt-4 flex flex-wrap justify-center gap-2 px-4 pb-6">
            {presets.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => void addHabit(p)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <span className={cx('h-2 w-2 shrink-0 rounded-full', DOT[p.color])} />
                {presetLabel(p)}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <ul className="card divide-y divide-slate-100 dark:divide-slate-800">
          {active.map((h, i) => {
            const countOn = countsFor(counts, h.id)
            return (
              <HabitRow
                key={h.id}
                habit={h}
                count={countOn(today)}
                streak={streak(countOn, h.target, today)}
                days={lastDays(countOn, h.target, today)}
                today={today}
                reorder={reordering}
                first={i === 0}
                last={i === active.length - 1}
                onEdit={() => setEditing(h)}
              />
            )
          })}
        </ul>
      )}

      {archived.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer px-1 text-xs font-semibold tracking-wide text-slate-400 uppercase select-none dark:text-slate-500">
            {t('Archived ({count})', { count: archived.length })}
          </summary>
          <ul className="card mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {archived.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', DOT[h.color])} />
                <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">{h.name}</span>
                <Button size="sm" variant="ghost" onClick={() => void setHabitArchived(h.id, false)}>
                  <ArchiveRestore size={14} /> {t('Restore')}
                </Button>
                <IconButton
                  label={t('Delete {name}', { name: h.name })}
                  className="h-8 w-8 hover:text-rose-600 dark:hover:text-rose-400"
                  onClick={() => void removeHabit(h)}
                >
                  <Trash2 size={15} />
                </IconButton>
              </li>
            ))}
          </ul>
        </details>
      )}

      {editing && <HabitSheet key={editing === 'new' ? 'new' : editing.id} habit={editing === 'new' ? null : editing} count={active.length} onClose={() => setEditing(null)} />}
    </div>
  )
}

function HabitRow({
  habit: h,
  count,
  streak: run,
  days,
  today,
  reorder,
  first,
  last,
  onEdit,
}: {
  habit: Habit
  count: number
  streak: number
  days: DayMark[]
  today: string
  reorder: boolean
  first: boolean
  last: boolean
  onEdit: () => void
}) {
  const met = isMet(count, h.target)
  // The row's label replaces what's in it, so the week and streak are read as its description.
  const summaryId = useId()
  const metDays = days.filter((d) => d.met).length
  return (
    <li className="flex items-center gap-3 px-3 py-3 md:px-4">
      <button
        type="button"
        onClick={() => void bumpHabit(h.id, today, 1)}
        aria-label={t('Add one to {name} ({count} of {target})', { name: h.name, count, target: h.target })}
        title={t('Add one')}
        className="rounded-full transition active:scale-90"
      >
        <Ring value={progress(count, h.target)} size={48} stroke={5} color={RING_TEXT[h.color]}>
          {met ? (
            <Check size={20} strokeWidth={3} className={RING_TEXT[h.color]} />
          ) : h.target > 1 ? (
            <span className="text-sm font-semibold tabular-nums">{formatNumber(count)}</span>
          ) : (
            <Plus size={18} className="text-slate-400 dark:text-slate-500" />
          )}
        </Ring>
      </button>

      <button type="button" onClick={onEdit} className="min-w-0 flex-1 text-start" aria-label={t('Edit {name}', { name: h.name })} aria-describedby={summaryId}>
        <span className="flex items-baseline gap-1.5">
          <span className={cx('truncate font-medium', met && 'text-slate-500 dark:text-slate-400')}>{h.name}</span>
          {h.target > 1 && (
            <span className="shrink-0 text-xs text-slate-400 tabular-nums dark:text-slate-500">
              {formatNumber(count)}/{formatNumber(h.target)}
              {h.unit ? ` ${h.unit}` : ''}
            </span>
          )}
        </span>
        <span id={summaryId} className="mt-1.5 flex items-center gap-2.5">
          <span className="flex items-center gap-1" role="img" aria-label={t('Last {days} days: {done} of {days} done', { days: 7, done: metDays })}>
            {days.map((d) => (
              <span
                key={d.date}
                title={`${formatDateFns(fromKey(d.date), 'EEE d MMM')}: ${formatNumber(d.count)}`}
                className={cx(
                  'h-2 w-2 shrink-0 rounded-full',
                  d.met ? DOT[h.color] : d.count > 0 ? FAINT[h.color] : 'bg-slate-200 dark:bg-slate-700',
                  d.date === today && 'ring-1 ring-slate-400 ring-offset-1 ring-offset-white dark:ring-slate-500 dark:ring-offset-slate-900',
                )}
              />
            ))}
          </span>
          {run > 0 && (
            <span className="inline-flex items-center gap-0.5 text-xs font-medium text-orange-600 tabular-nums dark:text-orange-400">
              <Flame size={12} /> {tn(run, '{n} day', '{n} days')}
            </span>
          )}
        </span>
      </button>

      {reorder ? (
        <span className="flex shrink-0 items-center">
          <IconButton label={t('Move {name} up', { name: h.name })} className="h-8 w-8" disabled={first} onClick={() => void moveHabit(h.id, -1)}>
            <ChevronUp size={18} />
          </IconButton>
          <IconButton label={t('Move {name} down', { name: h.name })} className="h-8 w-8" disabled={last} onClick={() => void moveHabit(h.id, 1)}>
            <ChevronDown size={18} />
          </IconButton>
        </span>
      ) : (
        <IconButton
          label={t('Take one off {name}', { name: h.name })}
          className={cx('h-8 w-8 shrink-0', count === 0 && 'invisible')}
          onClick={() => void bumpHabit(h.id, today, -1)}
        >
          <Minus size={16} />
        </IconButton>
      )}
    </li>
  )
}

function HabitSheet({ habit, count, onClose }: { habit: Habit | null; count: number; onClose: () => void }) {
  const [name, setName] = useState(habit?.name ?? '')
  const [target, setTarget] = useState(String(habit?.target ?? 1))
  const [unit, setUnit] = useState(habit?.unit ?? '')
  const [color, setColor] = useState<ColorName>(habit?.color ?? COLORS[count % COLORS.length])
  const presets = HABIT_PRESETS.map(localPreset)

  const n = Math.max(1, Math.round(Number(target)) || 1)
  const input: HabitInput = { name, color, target: n, unit }

  async function save() {
    if (!name.trim()) return
    if (habit) await updateHabit(habit.id, input)
    else await addHabit(input)
    onClose()
  }

  function applyPreset(p: HabitPreset) {
    setName(p.name)
    setTarget(String(p.target))
    setUnit(p.unit ?? '')
    setColor(p.color)
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={habit ? t('Edit habit') : t('New habit')}
      footer={
        <>
          {habit ? (
            <Button
              variant="ghost"
              onClick={async () => {
                await setHabitArchived(habit.id, true)
                onClose()
              }}
            >
              <Archive size={16} /> {t('Archive')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} disabled={!name.trim()}>
            {habit ? t('Save') : t('Add habit')}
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
        {!habit && (
          <Group label={t('Quick start')}>
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={cx(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition',
                    name === p.name
                      ? 'border-accent-600 bg-accent-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
                  )}
                >
                  <span className={cx('h-2 w-2 shrink-0 rounded-full', DOT[p.color])} />
                  {presetLabel(p)}
                </button>
              ))}
            </div>
          </Group>
        )}
        <Field label={t('Name')}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Water')} autoFocus={!!habit} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Group label={t('Each day')}>
            <div className="flex items-center gap-1">
              <IconButton label={t('One less')} className="h-10 w-10 shrink-0" disabled={n <= 1} onClick={() => setTarget(String(Math.max(1, n - 1)))}>
                <Minus size={16} />
              </IconButton>
              <input
                className="field text-center tabular-nums"
                inputMode="numeric"
                value={target}
                onChange={(e) => setTarget(normalizeDigits(e.target.value).replace(/[^\d]/g, ''))}
                onBlur={() => setTarget(String(n))}
                aria-label={t('Daily target')}
              />
              <IconButton label={t('One more')} className="h-10 w-10 shrink-0" onClick={() => setTarget(String(n + 1))}>
                <Plus size={16} />
              </IconButton>
            </div>
            <span className="mt-1 block text-xs text-slate-400 dark:text-slate-500">
              {n === 1 ? t('One tap and it’s done.') : tn(n, 'Done after {n} tap.', 'Done after {n} taps.')}
            </span>
          </Group>
          <Field label={t('Unit (optional)')}>
            <input className="field" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={t('e.g. glasses')} />
          </Field>
        </div>
        <Group label={t('Colour')}>
          <ColorPicker value={color} onChange={setColor} />
        </Group>
        {/* Save is in the sheet's footer: without a submit button here, Enter does nothing. */}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden />
      </form>
    </Sheet>
  )
}

/** Like <Field>, but a plain group: a <label> around buttons would pass taps on its text to the first button. */
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
      {children}
    </div>
  )
}
