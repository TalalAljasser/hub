import { ArrowLeft, ChevronDown, ChevronUp, Minus, Pencil, Plus, Target, Trophy, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { QuickAddTask, TaskRow } from '../../components/tasks'
import { toast } from '../../components/Toast'
import { Button, Empty, cx } from '../../components/ui'
import { formatNumber as formatIn, t, tn } from '../../i18n'
import { DOT, asColor } from '../../lib/colors'
import { todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { sortTasks } from '../../store'
import type { Goal, Task, TaskList } from '../../types'
import { projectProgress } from '../tasks/logic'
import { ProgressBar } from '../tasks/ProgressBar'
import { useGoalData, useGoals } from './data'
import { GoalSheet } from './GoalSheet'
import { formatNumber, goalProgress, habitMetDays, habitWindow, linkedLists, readNumber, targetLabel, type GoalData } from './logic'
import { GoalRing } from './Ring'
import { moveGoal, updateGoal } from './store'

type Counts = Map<string, { done: number; total: number }>

const EMPTY_DATA: GoalData = { tasks: [], lists: [], habits: [], habitLogs: [] }

/**
 * The Goals tab in Tasks: long-term goals with their progress, and one goal's page
 * (what's linked to it) when `selected` is set.
 */
export function GoalsView({
  selected,
  onSelect,
  lists,
  counts,
  onOpenTask,
  onOpenList,
}: {
  selected: string | null
  onSelect: (id: string | null) => void
  lists: TaskList[]
  counts: Counts
  onOpenTask: (t: Task) => void
  onOpenList: (l: TaskList) => void
}) {
  const goals = useGoals()
  const data = useGoalData() ?? EMPTY_DATA
  const [sheet, setSheet] = useState<Goal | 'new' | null>(null)
  const [showAchieved, setShowAchieved] = useState(false)
  const today = todayKey()
  const goal = selected ? goals.find((g) => g.id === selected) : undefined
  const open = goals.filter((g) => !g.done)
  const achieved = goals.filter((g) => g.done)

  const sheetEl = sheet && (
    <GoalSheet goal={sheet === 'new' ? null : sheet} onClose={() => setSheet(null)} onCreated={(g) => onSelect(g.id)} onDeleted={() => onSelect(null)} />
  )

  if (goal) {
    return (
      <>
        <GoalDetail goal={goal} data={data} lists={lists} counts={counts} onBack={() => onSelect(null)} onEdit={() => setSheet(goal)} onOpenTask={onOpenTask} onOpenList={onOpenList} />
        {sheetEl}
      </>
    )
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {open.length ? tn(open.length, '{n} goal in progress', '{n} goals in progress') : t('The big things you’re working towards.')}
        </p>
        <Button size="sm" variant="primary" onClick={() => setSheet('new')}>
          <Plus size={14} /> {t('New goal')}
        </Button>
      </div>
      {open.length === 0 ? (
        <div className="card">
          <Empty icon={<Target size={40} />} title={t('No goals yet')}>
            {t('Run a half marathon, save for a car, learn a language. Measure it by tasks and projects, by habits, or by a number you update.')}
          </Empty>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {open.map((g, i) => (
            <GoalCard
              key={g.id}
              goal={g}
              data={data}
              today={today}
              onOpen={() => onSelect(g.id)}
              onMove={open.length > 1 ? (dir) => void moveGoal(open, g.id, dir) : undefined}
              first={i === 0}
              last={i === open.length - 1}
            />
          ))}
        </div>
      )}
      {achieved.length > 0 && (
        <div className="mt-5">
          <button
            type="button"
            className="flex items-center gap-1 px-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500"
            onClick={() => setShowAchieved((s) => !s)}
            aria-expanded={showAchieved}
          >
            <ChevronDown size={14} className={cx('transition', !showAchieved && '-rotate-90 rtl:rotate-90')} /> {t('Achieved ({count})', { count: achieved.length })}
          </button>
          {showAchieved && (
            <div className="mt-2 grid gap-3 md:grid-cols-2">
              {achieved.map((g) => (
                <GoalCard key={g.id} goal={g} data={data} today={today} onOpen={() => onSelect(g.id)} />
              ))}
            </div>
          )}
        </div>
      )}
      {sheetEl}
    </div>
  )
}

function GoalCard({
  goal,
  data,
  today,
  onOpen,
  onMove,
  first,
  last,
}: {
  goal: Goal
  data: GoalData
  today: string
  onOpen: () => void
  onMove?: (dir: -1 | 1) => void
  first?: boolean
  last?: boolean
}) {
  const p = goalProgress(goal, data, today)
  const color = asColor(goal.color)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onOpen()
        }
      }}
      className="card flex cursor-pointer items-center gap-3 p-4 text-start transition outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-accent-500 active:scale-[0.99] dark:hover:border-slate-700"
    >
      <GoalRing value={p.value} color={color} size={52} stroke={5}>
        {goal.done ? <Trophy size={16} className="text-amber-500" /> : formatIn(p.value, { style: 'percent', maximumFractionDigits: 0 })}
      </GoalRing>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{goal.title}</p>
        <p className="truncate text-xs text-slate-500 dark:text-slate-400">{p.label}</p>
        {goal.target && !goal.done && <p className="truncate text-xs text-slate-400 dark:text-slate-500">{targetLabel(goal.target, today)}</p>}
      </div>
      {onMove && (
        <span className="flex shrink-0 flex-col text-slate-400">
          <button
            type="button"
            aria-label={t('Move up')}
            disabled={first}
            className="relative rounded p-0.5 before:absolute before:-inset-x-3 before:-top-6 before:bottom-0 hover:text-slate-700 disabled:opacity-25 dark:hover:text-slate-200"
            onClick={(e) => {
              e.stopPropagation()
              onMove(-1)
            }}
          >
            <ChevronUp size={16} />
          </button>
          <button
            type="button"
            aria-label={t('Move down')}
            disabled={last}
            className="relative rounded p-0.5 before:absolute before:-inset-x-3 before:top-0 before:-bottom-6 hover:text-slate-700 disabled:opacity-25 dark:hover:text-slate-200"
            onClick={(e) => {
              e.stopPropagation()
              onMove(1)
            }}
          >
            <ChevronDown size={16} />
          </button>
        </span>
      )}
    </div>
  )
}

function GoalDetail({
  goal,
  data,
  lists,
  counts,
  onBack,
  onEdit,
  onOpenTask,
  onOpenList,
}: {
  goal: Goal
  data: GoalData
  lists: TaskList[]
  counts: Counts
  onBack: () => void
  onEdit: () => void
  onOpenTask: (t: Task) => void
  onOpenList: (l: TaskList) => void
}) {
  const today = todayKey()
  const p = goalProgress(goal, data, today)
  const color = asColor(goal.color)
  const linked = linkedLists(goal, data.lists)
  const direct = data.tasks.filter((x) => x.goalId === goal.id && !x.parentId)
  const openTasks = sortTasks(direct.filter((x) => !x.done))
  const doneTasks = direct.filter((x) => x.done).length

  async function setAchieved(done: boolean) {
    await updateGoal(goal.id, { done: done ? 1 : 0 })
    if (done) {
      haptic('success')
      toast(t('Goal achieved: {title} 🎉', { title: goal.title }), { tone: 'success', undo: () => updateGoal(goal.id, { done: 0 }) })
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Button size="sm" variant="ghost" onClick={onBack}>
          <ArrowLeft size={14} className="rtl:-scale-x-100" /> {t('All goals')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onEdit}>
          <Pencil size={14} /> {t('Edit goal')}
        </Button>
      </div>

      <section className="card flex items-center gap-4 p-4">
        <GoalRing value={p.value} color={color} size={76} stroke={7}>
          <span className="text-base">{goal.done ? <Trophy size={22} className="text-amber-500" /> : formatIn(p.value, { style: 'percent', maximumFractionDigits: 0 })}</span>
        </GoalRing>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-snug font-semibold break-words">{goal.title}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{p.label}</p>
          {goal.target && !goal.done && <p className="text-xs text-slate-400 dark:text-slate-500">{targetLabel(goal.target, today)}</p>}
        </div>
      </section>

      {goal.why && (
        <section className="card p-4">
          <h3 className="mb-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{t('Why')}</h3>
          <p className="text-sm whitespace-pre-wrap">{goal.why}</p>
        </section>
      )}

      {goal.measure === 'number' && <NumberCard goal={goal} />}

      {goal.measure === 'habit' && (
        <section className="card p-4">
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{t('Habits')}</h3>
          {data.habits.filter((h) => !h.archived && goal.habitIds?.includes(h.id)).length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('No habits linked. Tap Edit goal to pick some (add habits in Health first).')}</p>
          ) : (
            <ul className="space-y-3">
              {data.habits
                .filter((h) => !h.archived && goal.habitIds?.includes(h.id))
                .map((h) => {
                  const days = habitWindow(goal.createdAt, today)
                  const met = habitMetDays(h, data.habitLogs, today, days)
                  return (
                    <li key={h.id}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={cx('h-2 w-2 shrink-0 rounded-full', DOT[asColor(h.color)])} />
                          <span className="truncate">{h.name}</span>
                        </span>
                        <span className="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {tn(days, '{met} of the last {n} day', '{met} of the last {n} days', { met })}
                        </span>
                      </div>
                      <ProgressBar value={met / days} tone={DOT[asColor(h.color)]} className="mt-1" label={h.name} />
                    </li>
                  )
                })}
            </ul>
          )}
        </section>
      )}

      {(goal.measure === 'tasks' || linked.length > 0) && (
        <section className="card p-4">
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{t('Projects and lists')}</h3>
          {linked.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('None linked. Pick some in Edit goal, or choose this goal in a project’s settings.')}</p>
          ) : (
            <ul className="space-y-2">
              {linked.map((l) => {
                const pr = projectProgress(data.tasks, l.id)
                return (
                  <li key={l.id}>
                    <button type="button" className="w-full rounded-lg p-1.5 text-start hover:bg-slate-50 dark:hover:bg-slate-800/40" onClick={() => onOpenList(l)}>
                      <span className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={cx('h-2 w-2 shrink-0 rounded-full', DOT[asColor(l.color)])} />
                          <span className="truncate font-medium">{l.name}</span>
                        </span>
                        <span className="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">{pr.total ? t('{done} of {total}', { done: pr.done, total: pr.total }) : t('No tasks')}</span>
                      </span>
                      <ProgressBar value={pr.value} tone={DOT[asColor(l.color)]} className="mt-1" label={t('{name} progress', { name: l.name })} />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      <section className="card p-3 md:p-4">
        <h3 className="mb-2 px-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
          {doneTasks > 0 ? t('Tasks for this goal · {count} done', { count: doneTasks }) : t('Tasks for this goal')}
        </h3>
        <QuickAddTask defaults={{ goalId: goal.id }} placeholder={t('Add a task for this goal')} />
        {openTasks.length > 0 ? (
          <ul className="mt-1">
            {openTasks.map((x) => (
              <TaskRow key={x.id} task={x} lists={lists} onOpen={onOpenTask} steps={counts.get(x.id)} />
            ))}
          </ul>
        ) : (
          <p className="px-1 pt-1 text-sm text-slate-500 dark:text-slate-400">{t('No open tasks. Add one above, or pick this goal in any task’s sheet.')}</p>
        )}
      </section>

      <div className="flex justify-center pt-1">
        {goal.done ? (
          <Button variant="ghost" onClick={() => void setAchieved(false)}>
            <Undo2 size={16} /> {t('Not achieved yet')}
          </Button>
        ) : (
          <Button onClick={() => void setAchieved(true)}>
            <Trophy size={16} /> {t('Mark as achieved')}
          </Button>
        )}
      </div>
    </div>
  )
}

/** Where you are on a number goal, with a quick way to update it. */
function NumberCard({ goal }: { goal: Goal }) {
  const [text, setText] = useState('')
  const current = goal.current ?? goal.start ?? 0
  const unit = goal.unit ? ` ${goal.unit}` : ''
  const step = Math.abs((goal.goal ?? 0) - (goal.start ?? 0)) >= 10 ? 1 : 0.5
  const up = (goal.goal ?? 0) >= (goal.start ?? 0)

  async function set(value: number) {
    await updateGoal(goal.id, { current: value })
    haptic()
    setText('')
  }

  const typed = readNumber(text)
  const nums = { target: formatNumber(goal.goal ?? 0), start: formatNumber(goal.start ?? 0), unit: goal.unit ?? '' }
  const range =
    goal.goal === undefined
      ? t('Set a target in Edit goal.')
      : goal.unit
        ? up
          ? t('Up to {target} {unit}, from {start}', nums)
          : t('Down to {target} {unit}, from {start}', nums)
        : up
          ? t('Up to {target}, from {start}', nums)
          : t('Down to {target}, from {start}', nums)
  return (
    <section className="card p-4">
      <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{t('Where you are')}</h3>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={t('Take off {step}', { step })} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800" onClick={() => void set(current - step)}>
          <Minus size={18} />
        </button>
        <p className="min-w-0 flex-1 text-center">
          <span className="text-2xl font-bold tabular-nums">{formatNumber(current)}</span>
          <span className="text-sm text-slate-500 dark:text-slate-400">{unit}</span>
        </p>
        <button type="button" aria-label={t('Add {step}', { step })} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800" onClick={() => void set(current + step)}>
          <Plus size={18} />
        </button>
      </div>
      <p className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
        {range}
      </p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (typed !== null) void set(typed)
        }}
      >
        <input className="field" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('New value')} aria-label={t('New value')} />
        <Button type="submit" className="shrink-0" disabled={typed === null}>
          {t('Update')}
        </Button>
      </form>
    </section>
  )
}
