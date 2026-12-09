import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, CheckCircle, ColorPicker, Field, Segmented, Sheet, cx } from '../../components/ui'
import { db } from '../../db'
import { DOT, asColor } from '../../lib/colors'
import { haptic } from '../../lib/haptics'
import type { ColorName, Goal, Habit, TaskList } from '../../types'
import { readNumber } from './logic'
import { createGoal, deleteGoal, saveGoal, setGoalLists, type GoalInput } from './store'

const NO_HABITS: Habit[] = []
const NO_LISTS: TaskList[] = []

type Measure = Goal['measure']

const MEASURES: { value: Measure; label: string }[] = [
  { value: 'tasks', label: 'Tasks' },
  { value: 'habit', label: 'Habits' },
  { value: 'number', label: 'A number' },
]

const HINT: Record<Measure, string> = {
  tasks: 'Progress is how many of its tasks are done: pick projects or lists here, or link single tasks from their own sheet.',
  habit: 'Progress is how often you keep the habits, over the last 30 days.',
  number: 'Progress is how far you are from where you started to your target, e.g. km run, money saved, kg.',
}

/** New goal, or edit one. */
export function GoalSheet({ goal, onClose, onCreated, onDeleted }: { goal: Goal | null; onClose: () => void; onCreated?: (g: Goal) => void; onDeleted?: () => void }) {
  const habits = useLiveQuery(() => db.habits.toArray(), []) ?? NO_HABITS
  const lists = useLiveQuery(() => db.lists.orderBy('name').toArray(), []) ?? NO_LISTS
  const [title, setTitle] = useState(goal?.title ?? '')
  const [why, setWhy] = useState(goal?.why ?? '')
  const [target, setTarget] = useState(goal?.target ?? '')
  const [color, setColor] = useState<ColorName>(asColor(goal?.color ?? 'violet'))
  const [measure, setMeasure] = useState<Measure>(goal?.measure ?? 'tasks')
  const [habitIds, setHabitIds] = useState<string[]>(goal?.habitIds ?? [])
  // Linked projects/lists are read once, when the sheet opens.
  const [listIds, setListIds] = useState<string[] | null>(null)
  const linked = listIds ?? (goal ? lists.filter((l) => l.goalId === goal.id || goal.listIds?.includes(l.id)).map((l) => l.id) : [])
  const [start, setStart] = useState(goal?.start !== undefined ? String(goal.start) : '')
  const [current, setCurrent] = useState(goal?.current !== undefined ? String(goal.current) : '')
  const [goalNum, setGoalNum] = useState(goal?.goal !== undefined ? String(goal.goal) : '')
  const [unit, setUnit] = useState(goal?.unit ?? '')
  const [error, setError] = useState('')

  const shownHabits = habits.filter((h) => !h.archived || habitIds.includes(h.id)).sort((a, b) => a.order - b.order)
  const shownLists = lists.filter((l) => !l.archived || linked.includes(l.id))

  async function save() {
    if (!title.trim()) return
    let numbers: Partial<Goal> = {}
    if (measure === 'number') {
      const g = readNumber(goalNum)
      if (g === null) {
        setError('Add the number you’re aiming for.')
        return
      }
      const s = readNumber(start)
      const c = readNumber(current)
      numbers = { goal: g, start: s ?? undefined, current: c ?? s ?? undefined, unit: unit.trim() || undefined }
    }
    const input: GoalInput = {
      title: title.trim(),
      why: why.trim() || undefined,
      target: target || undefined,
      color,
      measure,
      habitIds: measure === 'habit' ? habitIds : goal?.habitIds,
      listIds: goal?.listIds,
      ...(measure === 'number' ? numbers : { start: goal?.start, current: goal?.current, goal: goal?.goal, unit: goal?.unit }),
    }
    let saved: Goal
    if (goal) {
      saved = { ...goal, ...input }
      for (const k of Object.keys(saved) as (keyof Goal)[]) if (saved[k] === undefined) delete saved[k]
      await saveGoal(saved)
    } else {
      saved = await createGoal(Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as GoalInput)
    }
    if (listIds !== null) await setGoalLists(saved.id, listIds)
    haptic('success')
    if (!goal) onCreated?.(saved)
    onClose()
  }

  const toggle = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])

  return (
    <Sheet
      open
      onClose={onClose}
      title={goal ? 'Edit goal' : 'New goal'}
      footer={
        <>
          {goal ? (
            <Button
              variant="danger"
              onClick={async () => {
                await deleteGoal(goal)
                onDeleted?.()
                onClose()
              }}
            >
              <Trash2 size={16} /> Delete
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={() => void save()} disabled={!title.trim()}>
            {goal ? 'Save' : 'Create'}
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
        <Field label="Goal">
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={!goal} placeholder="e.g. Run a half marathon" />
        </Field>
        <Field label="Why it matters">
          <textarea className="field min-h-16" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="What it’ll mean when you get there" />
        </Field>
        <Field label="Target date">
          <input type="date" className="field" value={target} onChange={(e) => setTarget(e.target.value)} />
        </Field>
        <Field label="Colour">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
        <Field label="Measure it by" hint={HINT[measure]}>
          <Segmented value={measure} onChange={setMeasure} options={MEASURES} />
        </Field>

        {measure === 'tasks' && (
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Projects and lists</span>
            {shownLists.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No lists yet. Make a project in Tasks → Projects, then link it here.</p>
            ) : (
              <ul className="space-y-1">
                {shownLists.map((l) => (
                  <li key={l.id} className="flex items-center gap-2.5 py-1">
                    <CheckCircle checked={linked.includes(l.id)} label={l.name} onToggle={() => setListIds(toggle(linked, l.id))} />
                    <span className={cx('h-2 w-2 rounded-full', DOT[asColor(l.color)])} />
                    <span className="text-sm">{l.name}</span>
                    {l.kind === 'project' && <span className="text-xs text-slate-400">Project</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {measure === 'habit' && (
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Habits</span>
            {shownHabits.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No habits yet. Add them in Health → Habits, then link them here.</p>
            ) : (
              <ul className="space-y-1">
                {shownHabits.map((h) => (
                  <li key={h.id} className="flex items-center gap-2.5 py-1">
                    <CheckCircle checked={habitIds.includes(h.id)} label={h.name} onToggle={() => setHabitIds((ids) => toggle(ids, h.id))} />
                    <span className={cx('h-2 w-2 rounded-full', DOT[asColor(h.color)])} />
                    <span className="text-sm">{h.name}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {measure === 'number' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Target">
              <input className="field" inputMode="decimal" value={goalNum} onChange={(e) => {
                  setGoalNum(e.target.value)
                  setError('')
                }} placeholder="e.g. 21" />
            </Field>
            <Field label="Unit">
              <input className="field" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. km" />
            </Field>
            <Field label="Starting from">
              <input className="field" inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} placeholder="0" />
            </Field>
            <Field label="Where you are now">
              <input className="field" inputMode="decimal" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Same as start" />
            </Field>
          </div>
        )}
        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
