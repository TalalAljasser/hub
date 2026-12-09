import {
  AlarmClock,
  BellRing,
  CalendarDays,
  Check,
  Clock,
  Feather,
  Flag,
  Hash,
  ListChecks,
  NotebookText,
  PartyPopper,
  Plus,
  Repeat as RepeatIcon,
  Target,
  Trash2,
  Zap,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { asColor, DOT } from '../lib/colors'
import { formatTime, relativeDay, todayKey } from '../lib/dates'
import { haptic } from '../lib/haptics'
import { parseTask } from '../lib/parse'
import { addTaskFromText, deleteTask, isOverdue, reopenTask, saveTask } from '../store'
import { PRIORITY_LABELS, REPEAT_LABELS, type Priority, type Repeat, type Task, type TaskList } from '../types'
import { dayWords, finishTask, snoozeWithUndo } from '../features/tasks/actions'
import { isSnoozed, laterDay, REMIND_OPTIONS, remindLabel, snoozeNote, snoozePatch } from '../features/tasks/logic'
import { SnoozeOptions, SnoozeSheet } from '../features/tasks/SnoozeMenu'
import { StepsEditor } from '../features/tasks/Steps'
import { useLongPress } from '../features/tasks/useLongPress'
import { GoalSelect } from '../features/goals/GoalSelect'
import { SwipeRow } from './SwipeRow'
import { Button, CheckCircle, Chip, Field, Segmented, Sheet, cx } from './ui'

const PRIORITY_TEXT: Record<Priority, string> = {
  0: '',
  1: 'text-sky-600 dark:text-sky-400',
  2: 'text-amber-600 dark:text-amber-400',
  3: 'text-rose-600 dark:text-rose-400',
}

export function useLists(): TaskList[] {
  return useLiveQuery(() => db.lists.orderBy('name').toArray(), []) ?? []
}

/** Text box with natural-language parsing and a live preview. */
export function QuickAddTask({
  defaults,
  placeholder = 'Add a task, e.g. “call the dentist fri 5pm #personal !high”',
  autoFocus,
}: {
  defaults?: { due?: string; listId?: string; goalId?: string }
  placeholder?: string
  autoFocus?: boolean
}) {
  const [text, setText] = useState('')
  const [flash, setFlash] = useState('')
  const preview = useMemo(() => (text.trim() ? parseTask(text) : null), [text])

  async function submit() {
    const value = text
    if (!value.trim()) return
    setText('') // clear right away so fast typing starts a fresh task
    const t = await addTaskFromText(value, defaults)
    if (t) {
      haptic()
      setFlash(t.due ? `Added for ${relativeDay(t.due)}` : 'Added')
      setTimeout(() => setFlash(''), 1600)
    }
  }

  const due = preview?.due ?? (preview ? defaults?.due : undefined)
  return (
    <div>
      <form
        className="relative"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Plus size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
        <input
          className="field pl-9"
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          enterKeyHint="done"
          aria-label="New task"
        />
      </form>
      <div className="mt-1.5 flex min-h-6 flex-wrap items-center gap-1.5 px-1 text-xs">
        {preview && (
          <>
            {due && (
              <Chip className="bg-accent-50 text-accent-800 dark:bg-accent-500/15 dark:text-accent-200">
                <CalendarDays size={12} /> {relativeDay(due)}
                {preview.dueTime && ` · ${formatTime(preview.dueTime)}`}
              </Chip>
            )}
            {preview.repeat && (
              <Chip className="bg-violet-50 text-violet-800 dark:bg-violet-500/15 dark:text-violet-200">
                <RepeatIcon size={12} /> {REPEAT_LABELS[preview.repeat]}
              </Chip>
            )}
            {preview.remindBefore && (
              <Chip className="bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                <BellRing size={12} /> {remindLabel(preview.remindBefore)}
              </Chip>
            )}
            {preview.priority > 0 && (
              <Chip className="bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200">
                <Flag size={12} /> {PRIORITY_LABELS[preview.priority]}
              </Chip>
            )}
            {preview.energy && (
              <Chip className="bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">
                {preview.energy === 'low' ? <Feather size={12} /> : <Zap size={12} />} {preview.energy === 'low' ? 'Easy' : 'Hard'}
              </Chip>
            )}
            {preview.listName && (
              <Chip className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Hash size={12} /> {preview.listName}
              </Chip>
            )}
          </>
        )}
        {!preview && flash && <span className="text-accent-700 dark:text-accent-400">✓ {flash}</span>}
      </div>
    </div>
  )
}

/**
 * One task. Tap to open; tick to finish (with Undo). Swipe right to finish, left to snooze
 * a day; press and hold (or right-click, or the clock on a laptop) for more snooze times.
 * `steps` shows progress like "2/5"; without it the row looks its steps up itself.
 */
export function TaskRow({
  task,
  lists,
  onOpen,
  steps,
}: {
  task: Task
  lists: TaskList[]
  onOpen: (t: Task) => void
  steps?: { done: number; total: number }
}) {
  const [snoozing, setSnoozing] = useState(false)
  const own = useLiveQuery(
    async () => {
      if (steps) return null
      const all = await db.tasks.where('parentId').equals(task.id).toArray()
      return all.length ? { done: all.filter((s) => s.done).length, total: all.length } : null
    },
    [task.id, !!steps],
  )
  const progress = steps ?? own ?? undefined
  const list = lists.find((l) => l.id === task.listId)
  const today = todayKey()
  const overdue = isOverdue(task, today)
  // An ordinary task's date already moved to its snooze day; say "until" only when it didn't.
  const snoozed = isSnoozed(task, today) && (!task.due || task.snoozedUntil! > task.due)
  const press = useLongPress(() => !task.done && setSnoozing(true))

  async function tick() {
    if (task.done) {
      haptic()
      await reopenTask(task)
    } else {
      await finishTask(task)
    }
  }

  return (
    <li className="list-none">
      <SwipeRow
        className="rounded-xl bg-white dark:bg-slate-900"
        right={task.done ? undefined : { label: 'Done', icon: <Check size={18} />, tone: 'bg-emerald-500', onAction: () => void finishTask(task) }}
        left={task.done ? undefined : { label: 'Snooze', icon: <AlarmClock size={18} />, tone: 'bg-amber-500', onAction: () => void snoozeWithUndo(task, laterDay(task, today)) }}
      >
        <div
          role="button"
          tabIndex={0}
          className="group flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2.5 transition outline-none select-none [-webkit-touch-callout:none] hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-accent-500/40 dark:hover:bg-slate-800/40"
          {...press.handlers}
          onClick={() => {
            if (press.consumed()) return
            onOpen(task)
          }}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && e.key === 'Enter') onOpen(task)
          }}
        >
          <CheckCircle checked={!!task.done} onToggle={() => void tick()} priority={task.priority} label={`Complete ${task.title}`} />
          <div className="min-w-0 flex-1">
            <p className={cx('leading-snug break-words', task.done && 'text-slate-400 line-through dark:text-slate-500')}>{task.title}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              {task.status === 'doing' && !task.done && <span className="rounded bg-accent-50 px-1 font-medium text-accent-700 dark:bg-accent-500/15 dark:text-accent-300">Doing</span>}
              {task.due && (
                <span
                  className={cx(
                    'inline-flex items-center gap-1',
                    overdue && 'font-medium text-rose-600 dark:text-rose-400',
                    task.due === today && !task.done && 'font-medium text-accent-700 dark:text-accent-400',
                  )}
                >
                  <CalendarDays size={12} />
                  {relativeDay(task.due)}
                  {task.dueTime && ` · ${formatTime(task.dueTime)}`}
                </span>
              )}
              {snoozed && !task.done && (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <AlarmClock size={12} /> Until {dayWords(task.snoozedUntil!)}
                </span>
              )}
              {progress && (
                <span className={cx('inline-flex items-center gap-1 tabular-nums', progress.done === progress.total && 'text-emerald-600 dark:text-emerald-400')}>
                  <ListChecks size={12} /> {progress.done}/{progress.total}
                </span>
              )}
              {task.repeat && (
                <span className="inline-flex items-center gap-1" title={REPEAT_LABELS[task.repeat]}>
                  <RepeatIcon size={12} />
                </span>
              )}
              {task.remindBefore && task.due && !task.done ? (
                <span className="inline-flex items-center" title={`Reminder ${remindLabel(task.remindBefore)}`}>
                  <BellRing size={12} />
                </span>
              ) : null}
              {task.priority > 0 && (
                <span className={cx('inline-flex items-center gap-0.5', PRIORITY_TEXT[task.priority])}>
                  <Flag size={12} />
                </span>
              )}
              {task.energy && (
                <span className="inline-flex items-center" title={task.energy === 'low' ? 'Easy' : 'Takes energy'}>
                  {task.energy === 'low' ? <Feather size={12} /> : <Zap size={12} />}
                </span>
              )}
              {task.goalId && <Target size={12} aria-label="Counts towards a goal" />}
              {task.notes && <NotebookText size={12} />}
              {list && (
                <span className="inline-flex items-center gap-1">
                  <span className={cx('h-2 w-2 rounded-full', DOT[asColor(list.color)])} />
                  {list.name}
                </span>
              )}
            </div>
          </div>
          {!task.done && (
            <button
              type="button"
              aria-label={`Snooze ${task.title}`}
              title="Snooze"
              className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-700 focus:opacity-100 md:inline-flex dark:hover:bg-slate-800 dark:hover:text-slate-200"
              onClick={(e) => {
                e.stopPropagation()
                setSnoozing(true)
              }}
            >
              <AlarmClock size={15} />
            </button>
          )}
        </div>
      </SwipeRow>
      {snoozing && <SnoozeSheet task={task} onClose={() => setSnoozing(false)} />}
    </li>
  )
}

export function TaskEditor({ task, onClose }: { task: Task | null; onClose: () => void }) {
  return task ? <TaskEditorInner key={task.id} task={task} onClose={onClose} /> : null
}

type Energy = '' | 'low' | 'high'

function TaskEditorInner({ task, onClose }: { task: Task; onClose: () => void }) {
  const lists = useLists()
  const [draft, setDraft] = useState<Task>(task)
  const [allDone, setAllDone] = useState(false)
  const set = <K extends keyof Task>(k: K, v: Task[K]) => setDraft((d) => ({ ...d, [k]: v }))
  // Changing the date by hand ends a snooze, and a monthly repeat takes its day from the new date.
  const setDue = (due: string | undefined) => setDraft((d) => ({ ...d, due, dueTime: due ? d.dueTime : undefined, snoozedUntil: undefined, repeatDay: undefined }))
  const today = todayKey()
  const shownLists = lists.filter((l) => !l.archived || l.id === draft.listId)
  const plain = shownLists.filter((l) => l.kind !== 'project')
  const projects = shownLists.filter((l) => l.kind === 'project')

  function cleaned(): Task {
    const clean: Task = { ...draft, title: draft.title.trim() }
    if (!clean.due) {
      delete clean.due
      delete clean.dueTime
    }
    for (const k of ['dueTime', 'listId', 'repeat', 'remindBefore', 'energy', 'goalId', 'snoozedUntil'] as const) if (!clean[k]) delete clean[k]
    if (!clean.notes?.trim()) delete clean.notes
    if (!clean.repeat) delete clean.repeatDay
    return clean
  }

  async function save() {
    if (!draft.title.trim()) return
    await saveTask(cleaned())
    onClose()
  }

  async function finish() {
    if (draft.title.trim()) await saveTask(cleaned())
    await finishTask({ ...task, ...cleaned() })
    onClose()
  }

  async function remove() {
    await deleteTask(task.id)
    onClose()
  }

  const remindOptions = draft.remindBefore && !REMIND_OPTIONS.some((o) => o.value === draft.remindBefore) ? [...REMIND_OPTIONS, { value: draft.remindBefore, label: remindLabel(draft.remindBefore) }] : REMIND_OPTIONS

  return (
    <Sheet
      open
      onClose={onClose}
      title="Edit task"
      footer={
        <>
          <Button variant="danger" onClick={() => void remove()}>
            <Trash2 size={16} /> Delete
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={!draft.title.trim()}>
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
        <input className="field text-base font-medium" value={draft.title} onChange={(e) => set('title', e.target.value)} aria-label="Title" />

        {!task.parentId && (
          <div>
            <StepsEditor parent={task} onAllDone={() => !task.done && setAllDone(true)} />
            {allDone && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-emerald-50 p-2.5 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-100">
                <PartyPopper size={16} className="shrink-0" />
                <span className="min-w-0 flex-1">All steps done. Finish the task too?</span>
                <Button size="sm" variant="ghost" onClick={() => setAllDone(false)}>
                  Not yet
                </Button>
                <Button size="sm" variant="primary" onClick={() => void finish()}>
                  <Check size={14} /> Finish
                </Button>
              </div>
            )}
          </div>
        )}

        <Field label="Notes">
          <textarea className="field min-h-20" value={draft.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder="Details, links…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <input type="date" className="field" value={draft.due ?? ''} onChange={(e) => setDue(e.target.value || undefined)} />
          </Field>
          <Field label="Time">
            <input type="time" className="field" value={draft.dueTime ?? ''} disabled={!draft.due} onChange={(e) => set('dueTime', e.target.value || undefined)} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            ['Today', 0],
            ['Tomorrow', 1],
            ['Next week', 7],
          ].map(([label, days]) => (
            <Button
              key={label}
              size="sm"
              onClick={() => {
                const d = new Date()
                d.setDate(d.getDate() + (days as number))
                setDue(todayKey(d))
              }}
            >
              {label}
            </Button>
          ))}
          {draft.due && (
            <Button size="sm" variant="ghost" onClick={() => setDue(undefined)}>
              No date
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="List">
            <select className="field" value={draft.listId ?? ''} onChange={(e) => set('listId', e.target.value || undefined)}>
              <option value="">No list</option>
              {plain.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
              {projects.length > 0 && (
                <optgroup label="Projects">
                  {projects.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </Field>
          <Field label="Repeat">
            <select
              className="field"
              value={draft.repeat ?? ''}
              onChange={(e) => {
                const r = (e.target.value || undefined) as Repeat | undefined
                setDraft((d) => ({ ...d, repeat: r, due: r && !d.due ? todayKey() : d.due, repeatDay: undefined }))
              }}
            >
              <option value="">Never</option>
              {(Object.keys(REPEAT_LABELS) as Repeat[]).map((r) => (
                <option key={r} value={r}>
                  {REPEAT_LABELS[r]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Early reminder">
            <select
              className="field"
              value={draft.remindBefore ?? ''}
              disabled={!draft.due}
              onChange={(e) => set('remindBefore', e.target.value ? Number(e.target.value) : undefined)}
            >
              <option value="">{draft.due ? 'None' : 'Set a date first'}</option>
              {remindOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <GoalSelect value={draft.goalId} onChange={(id) => set('goalId', id)} />
        </div>
        <Field label="Priority">
          <Segmented
            value={String(draft.priority) as '0' | '1' | '2' | '3'}
            onChange={(v) => set('priority', Number(v) as Priority)}
            options={([0, 1, 2, 3] as Priority[]).map((p) => ({ value: String(p) as '0', label: PRIORITY_LABELS[p] }))}
          />
        </Field>
        <Field label="Energy">
          <Segmented<Energy>
            value={draft.energy ?? ''}
            onChange={(v) => set('energy', v || undefined)}
            options={[
              { value: '', label: 'Any' },
              {
                value: 'low',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Feather size={13} /> Easy
                  </span>
                ),
              },
              {
                value: 'high',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Zap size={13} /> Hard
                  </span>
                ),
              },
            ]}
          />
        </Field>
        {!task.done && (
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Snooze</span>
            <SnoozeOptions
              task={draft}
              onPick={(day) => {
                haptic()
                setDraft((d) => ({ ...d, ...snoozePatch(d, day) }))
              }}
              onUnsnooze={() => set('snoozedUntil', undefined)}
            />
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              {draft.snoozedUntil && isSnoozed(draft, today) ? `Snoozed until ${dayWords(draft.snoozedUntil)}. Save to keep it.` : snoozeNote(draft)}
            </p>
          </div>
        )}
        {(draft.dueTime || draft.remindBefore) && (
          <p className="flex items-center gap-1.5 text-xs text-slate-400">
            <Clock size={12} /> With reminders on (Settings → Notifications), you get a notification{draft.dueTime ? ' at this time' : ''}
            {draft.remindBefore && draft.due ? `${draft.dueTime ? ' and ' : ' '}${remindLabel(draft.remindBefore)}${draft.dueTime ? '' : ' (at your morning time)'}` : ''}.
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
