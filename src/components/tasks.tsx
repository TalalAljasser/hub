import { CalendarDays, Clock, Flag, Hash, NotebookText, Plus, Repeat as RepeatIcon, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { asColor, DOT } from '../lib/colors'
import { formatTime, relativeDay, todayKey } from '../lib/dates'
import { parseTask } from '../lib/parse'
import { addTaskFromText, deleteTask, isOverdue, saveTask, toggleTask } from '../store'
import { PRIORITY_LABELS, REPEAT_LABELS, type Priority, type Repeat, type Task, type TaskList } from '../types'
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
  placeholder = 'Add a task, e.g. “essay due fri 5pm #school !high”',
  autoFocus,
}: {
  defaults?: { due?: string; listId?: string }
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
            {preview.priority > 0 && (
              <Chip className="bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200">
                <Flag size={12} /> {PRIORITY_LABELS[preview.priority]}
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

export function TaskRow({ task, lists, onOpen }: { task: Task; lists: TaskList[]; onOpen: (t: Task) => void }) {
  const [rolled, setRolled] = useState<string | null>(null)
  const list = lists.find((l) => l.id === task.listId)
  const today = todayKey()
  const overdue = isOverdue(task, today)

  async function tick() {
    const next = await toggleTask(task)
    if (next) {
      setRolled(next)
      setTimeout(() => setRolled(null), 1800)
    }
  }

  return (
    <li
      className="group flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2.5 transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
      onClick={() => onOpen(task)}
    >
      <CheckCircle checked={!!task.done || !!rolled} onToggle={tick} priority={task.priority} label={`Complete ${task.title}`} />
      <div className="min-w-0 flex-1">
        <p className={cx('leading-snug break-words', task.done && 'text-slate-400 line-through dark:text-slate-500')}>
          {task.title}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
          {rolled ? (
            <span className="text-accent-700 dark:text-accent-400">✓ Next: {relativeDay(rolled)}</span>
          ) : (
            task.due && (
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
            )
          )}
          {task.repeat && (
            <span className="inline-flex items-center gap-1" title={REPEAT_LABELS[task.repeat]}>
              <RepeatIcon size={12} />
            </span>
          )}
          {task.priority > 0 && (
            <span className={cx('inline-flex items-center gap-0.5', PRIORITY_TEXT[task.priority])}>
              <Flag size={12} />
            </span>
          )}
          {task.notes && <NotebookText size={12} />}
          {list && (
            <span className="inline-flex items-center gap-1">
              <span className={cx('h-2 w-2 rounded-full', DOT[asColor(list.color)])} />
              {list.name}
            </span>
          )}
        </div>
      </div>
    </li>
  )
}

export function TaskEditor({ task, onClose }: { task: Task | null; onClose: () => void }) {
  return task ? <TaskEditorInner key={task.id} task={task} onClose={onClose} /> : null
}

function TaskEditorInner({ task, onClose }: { task: Task; onClose: () => void }) {
  const lists = useLists()
  const [draft, setDraft] = useState<Task>(task)
  const set = <K extends keyof Task>(k: K, v: Task[K]) => setDraft((d) => ({ ...d, [k]: v }))

  async function save() {
    if (!draft.title.trim()) return
    const clean: Task = { ...draft, title: draft.title.trim() }
    if (!clean.due) {
      delete clean.due
      delete clean.dueTime
    }
    if (!clean.dueTime) delete clean.dueTime
    if (!clean.notes?.trim()) delete clean.notes
    if (!clean.listId) delete clean.listId
    if (!clean.repeat) delete clean.repeat
    await saveTask(clean)
    onClose()
  }

  async function remove() {
    if (confirm(`Delete “${task.title}”?`)) {
      await deleteTask(task.id)
      onClose()
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Edit task"
      footer={
        <>
          <Button variant="danger" onClick={remove}>
            <Trash2 size={16} /> Delete
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save} disabled={!draft.title.trim()}>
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
        <input
          className="field text-base font-medium"
          value={draft.title}
          onChange={(e) => set('title', e.target.value)}
          aria-label="Title"
        />
        <Field label="Notes">
          <textarea
            className="field min-h-20"
            value={draft.notes ?? ''}
            onChange={(e) => set('notes', e.target.value)}
            placeholder="Details, links…"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <input type="date" className="field" value={draft.due ?? ''} onChange={(e) => set('due', e.target.value || undefined)} />
          </Field>
          <Field label="Time">
            <input
              type="time"
              className="field"
              value={draft.dueTime ?? ''}
              disabled={!draft.due}
              onChange={(e) => set('dueTime', e.target.value || undefined)}
            />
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
                set('due', todayKey(d))
              }}
            >
              {label}
            </Button>
          ))}
          {draft.due && (
            <Button size="sm" variant="ghost" onClick={() => setDraft((d) => ({ ...d, due: undefined, dueTime: undefined }))}>
              No date
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="List">
            <select className="field" value={draft.listId ?? ''} onChange={(e) => set('listId', e.target.value || undefined)}>
              <option value="">No list</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Repeat">
            <select
              className="field"
              value={draft.repeat ?? ''}
              onChange={(e) => {
                const r = (e.target.value || undefined) as Repeat | undefined
                setDraft((d) => ({ ...d, repeat: r, due: r && !d.due ? todayKey() : d.due }))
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
        <Field label="Priority">
          <Segmented
            value={String(draft.priority) as '0' | '1' | '2' | '3'}
            onChange={(v) => set('priority', Number(v) as Priority)}
            options={([0, 1, 2, 3] as Priority[]).map((p) => ({ value: String(p) as '0', label: PRIORITY_LABELS[p] }))}
          />
        </Field>
        {draft.dueTime && (
          <p className="flex items-center gap-1.5 text-xs text-slate-400">
            <Clock size={12} /> With reminders on (Settings → Reminders), you get a notification at this time.
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
