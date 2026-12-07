import { format } from 'date-fns'
import { Archive, ArchiveRestore, Check, ChevronDown, ChevronUp, Flame, Minus, Plus, Repeat2, Trash2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Button, ColorPicker, Empty, Field, IconButton, Sheet, cx } from '../../components/ui'
import { DOT } from '../../lib/colors'
import { fromKey, todayKey } from '../../lib/dates'
import { useNow } from '../../lib/hooks'
import { COLORS, type ColorName, type Habit } from '../../types'
import { useAllHabitLogs, useHabits } from './data'
import { HABIT_PRESETS, countMap, countsFor, isMet, lastDays, presetLabel, progress, sortHabits, streak, type DayMark, type HabitPreset } from './habits'
import { FAINT, RING_TEXT } from './colors'
import { Ring } from './Ring'
import { addHabit, bumpHabit, deleteHabit, moveHabit, setHabitArchived, updateHabit, type HabitInput } from './store'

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

  return (
    <div className="space-y-4">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {active.length === 0 ? 'Small things, every day.' : `${done} of ${active.length} done today`}
        </p>
        <div className="flex items-center gap-1">
          {active.length > 1 && (
            <Button size="sm" variant="ghost" onClick={() => setReorder((r) => !r)}>
              {reorder ? 'Done' : 'Reorder'}
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={() => setEditing('new')}>
            <Plus size={15} /> Habit
          </Button>
        </div>
      </div>

      {active.length === 0 ? (
        <div className="card">
          <Empty icon={<Repeat2 size={40} />} title="No habits yet">
            Pick one to start, or add your own.
          </Empty>
          <div className="-mt-4 flex flex-wrap justify-center gap-2 px-4 pb-6">
            {HABIT_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => void addHabit(p)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <span className={cx('h-2 w-2 rounded-full', DOT[p.color])} />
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
                reorder={reorder}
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
            Archived ({archived.length})
          </summary>
          <ul className="card mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {archived.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', DOT[h.color])} />
                <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">{h.name}</span>
                <Button size="sm" variant="ghost" onClick={() => void setHabitArchived(h.id, false)}>
                  <ArchiveRestore size={14} /> Restore
                </Button>
                <IconButton
                  label={`Delete ${h.name}`}
                  className="h-8 w-8 hover:text-rose-600 dark:hover:text-rose-400"
                  onClick={() => {
                    if (confirm(`Delete “${h.name}” and all its history? This can’t be undone.`)) void deleteHabit(h.id)
                  }}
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
  const metDays = days.filter((d) => d.met).length
  return (
    <li className="flex items-center gap-3 px-3 py-3 md:px-4">
      <button
        type="button"
        onClick={() => void bumpHabit(h.id, today, 1)}
        aria-label={`Add one to ${h.name} (${count} of ${h.target})`}
        title="Add one"
        className="rounded-full transition active:scale-90"
      >
        <Ring value={progress(count, h.target)} size={48} stroke={5} color={RING_TEXT[h.color]}>
          {met ? (
            <Check size={20} strokeWidth={3} className={RING_TEXT[h.color]} />
          ) : h.target > 1 ? (
            <span className="text-sm font-semibold tabular-nums">{count}</span>
          ) : (
            <Plus size={18} className="text-slate-400 dark:text-slate-500" />
          )}
        </Ring>
      </button>

      <button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left" aria-label={`Edit ${h.name}`}>
        <span className="flex items-baseline gap-1.5">
          <span className={cx('truncate font-medium', met && 'text-slate-500 dark:text-slate-400')}>{h.name}</span>
          {h.target > 1 && (
            <span className="shrink-0 text-xs text-slate-400 tabular-nums dark:text-slate-500">
              {count}/{h.target}
              {h.unit ? ` ${h.unit}` : ''}
            </span>
          )}
        </span>
        <span className="mt-1.5 flex items-center gap-2.5">
          <span className="flex items-center gap-1" role="img" aria-label={`Last 7 days: ${metDays} of 7 done`}>
            {days.map((d) => (
              <span
                key={d.date}
                title={`${format(fromKey(d.date), 'EEE d MMM')}: ${d.count}`}
                className={cx(
                  'h-2 w-2 rounded-full',
                  d.met ? DOT[h.color] : d.count > 0 ? FAINT[h.color] : 'bg-slate-200 dark:bg-slate-700',
                  d.date === today && 'ring-1 ring-slate-400 ring-offset-1 ring-offset-white dark:ring-slate-500 dark:ring-offset-slate-900',
                )}
              />
            ))}
          </span>
          {run > 0 && (
            <span className="inline-flex items-center gap-0.5 text-xs font-medium text-orange-600 tabular-nums dark:text-orange-400">
              <Flame size={12} /> {run} day{run === 1 ? '' : 's'}
            </span>
          )}
        </span>
      </button>

      {reorder ? (
        <span className="flex shrink-0 items-center">
          <IconButton label={`Move ${h.name} up`} className="h-8 w-8" disabled={first} onClick={() => void moveHabit(h.id, -1)}>
            <ChevronUp size={18} />
          </IconButton>
          <IconButton label={`Move ${h.name} down`} className="h-8 w-8" disabled={last} onClick={() => void moveHabit(h.id, 1)}>
            <ChevronDown size={18} />
          </IconButton>
        </span>
      ) : (
        <IconButton
          label={`Take one off ${h.name}`}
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
      title={habit ? 'Edit habit' : 'New habit'}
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
              <Archive size={16} /> Archive
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} disabled={!name.trim()}>
            {habit ? 'Save' : 'Add habit'}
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
          <Group label="Quick start">
            <div className="flex flex-wrap gap-2">
              {HABIT_PRESETS.map((p) => (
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
                  <span className={cx('h-2 w-2 rounded-full', DOT[p.color])} />
                  {presetLabel(p)}
                </button>
              ))}
            </div>
          </Group>
        )}
        <Field label="Name">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Water" autoFocus={!!habit} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Group label="Each day">
            <div className="flex items-center gap-1">
              <IconButton label="One less" className="h-10 w-10 shrink-0" disabled={n <= 1} onClick={() => setTarget(String(Math.max(1, n - 1)))}>
                <Minus size={16} />
              </IconButton>
              <input
                className="field text-center tabular-nums"
                inputMode="numeric"
                value={target}
                onChange={(e) => setTarget(e.target.value.replace(/[^\d]/g, ''))}
                onBlur={() => setTarget(String(n))}
                aria-label="Daily target"
              />
              <IconButton label="One more" className="h-10 w-10 shrink-0" onClick={() => setTarget(String(n + 1))}>
                <Plus size={16} />
              </IconButton>
            </div>
            <span className="mt-1 block text-xs text-slate-400 dark:text-slate-500">
              {n === 1 ? 'One tap and it’s done.' : `Done after ${n} taps.`}
            </span>
          </Group>
          <Field label="Unit (optional)">
            <input className="field" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. glasses" />
          </Field>
        </div>
        <Group label="Colour">
          <ColorPicker value={color} onChange={setColor} />
        </Group>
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
