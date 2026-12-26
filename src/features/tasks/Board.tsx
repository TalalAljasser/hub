import { ArrowLeft, ArrowRight, CalendarDays, Check, ListChecks, RotateCcw } from 'lucide-react'
import { useState, type DragEvent, type MouseEvent, type ReactNode } from 'react'
import { cx } from '../../components/ui'
import { formatNumber, msg, t } from '../../i18n'
import { DOT, asColor } from '../../lib/colors'
import { formatTime, relativeDay, todayKey } from '../../lib/dates'
import { sortTasks } from '../../store'
import type { Task, TaskList } from '../../types'
import { moveWithFeedback } from './actions'
import { columnOf, isLate, type Column } from './logic'

type Counts = Map<string, { done: number; total: number }>

const COLUMNS: { id: Column; title: string; empty: string }[] = [
  { id: 'todo', title: msg('To do'), empty: msg('Nothing waiting.') },
  { id: 'doing', title: msg('Doing'), empty: msg('Move a task here when you start it.') },
  { id: 'done', title: msg('Done today'), empty: msg('Finished tasks land here.') },
]

/** Can this device drag with a mouse or trackpad? (Phones move cards with buttons instead.) */
const canDrag = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches

/**
 * To do / Doing / Done today. Drag cards between columns with a mouse; on a phone, each
 * card has buttons to move it. Done ticks the task off (with Undo).
 */
export function Board({ tasks, lists, counts, onOpen }: { tasks: Task[]; lists: TaskList[]; counts: Counts; onOpen: (t: Task) => void }) {
  const [scope, setScope] = useState('')
  const [over, setOver] = useState<Column | null>(null)
  const today = todayKey()
  const shown = tasks.filter((x) => !scope || x.listId === scope)
  const col = (c: Column) => {
    const ts = shown.filter((x) => columnOf(x, today) === c)
    return c === 'done' ? ts.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)) : sortTasks(ts)
  }
  const byId = new Map(tasks.map((x) => [x.id, x]))
  const active = lists.filter((l) => !l.archived)

  function drop(e: DragEvent, c: Column) {
    e.preventDefault()
    setOver(null)
    const task = byId.get(e.dataTransfer.getData('text/plain'))
    if (task && columnOf(task, today) !== c) void moveWithFeedback(task, c)
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="hidden text-sm text-slate-500 sm:block dark:text-slate-400">{canDrag ? t('Drag cards between columns.') : t('Use the buttons on a card to move it.')}</p>
        <select className="field w-auto max-w-[60%] py-1.5 text-sm" value={scope} onChange={(e) => setScope(e.target.value)} aria-label={t('Which tasks')}>
          <option value="">{t('All tasks')}</option>
          {active.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>
      <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
        {COLUMNS.map(({ id, title, empty }) => {
          const items = col(id)
          return (
            <section
              key={id}
              className={cx(
                'flex w-[82%] shrink-0 snap-start flex-col rounded-2xl border bg-slate-100/70 p-2 transition md:w-auto dark:bg-slate-900/60',
                over === id ? 'border-accent-500 ring-2 ring-accent-500/30' : 'border-transparent',
              )}
              aria-label={t(title)}
              onDragOver={(e) => {
                if (!canDrag) return
                e.preventDefault()
                if (over !== id) setOver(id)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
              }}
              onDrop={(e) => drop(e, id)}
            >
              <h3 className="flex items-center justify-between px-1.5 pt-0.5 pb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                {t(title)}
                <span className="tabular-nums">{formatNumber(items.length)}</span>
              </h3>
              <ul className="flex min-h-24 flex-1 flex-col gap-2">
                {items.length === 0 && <li className="px-1.5 py-3 text-xs text-slate-400 dark:text-slate-500">{t(empty)}</li>}
                {items.map((x) => (
                  <Card key={x.id} task={x} column={id} list={lists.find((l) => l.id === x.listId)} steps={counts.get(x.id)} onOpen={onOpen} />
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function Card({ task, column, list, steps, onOpen }: { task: Task; column: Column; list?: TaskList; steps?: { done: number; total: number }; onOpen: (t: Task) => void }) {
  const today = todayKey()
  const late = isLate(task, today)
  const move = (c: Column) => (e: MouseEvent) => {
    e.stopPropagation()
    void moveWithFeedback(task, c)
  }
  return (
    <li
      draggable={canDrag}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', task.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onClick={() => onOpen(task)}
      className={cx(
        'cursor-pointer rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-sm transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700',
        canDrag && 'active:cursor-grabbing',
      )}
    >
      {/* A button so keyboards and screen readers can open the card; its click reaches the card's.
          The mouse goes through it: some browsers won't drag a card by a button. */}
      <button type="button" className={cx('pointer-events-none block w-full text-start text-sm leading-snug break-words', task.done && 'text-slate-400 line-through dark:text-slate-500')}>
        {task.title}
      </button>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
        {task.due && !task.done && (
          <span className={cx('inline-flex items-center gap-1', late && 'font-medium text-rose-600 dark:text-rose-400')}>
            <CalendarDays size={12} /> {relativeDay(task.due)}
            {task.dueTime && ` · ${formatTime(task.dueTime)}`}
          </span>
        )}
        {steps && (
          <span className="inline-flex items-center gap-1 tabular-nums">
            <ListChecks size={12} /> {formatNumber(steps.done)}/{formatNumber(steps.total)}
          </span>
        )}
        {list && (
          <span className="inline-flex min-w-0 items-center gap-1">
            <span className={cx('h-2 w-2 shrink-0 rounded-full', DOT[asColor(list.color)])} />
            <span className="truncate">{list.name}</span>
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {column === 'todo' && <MoveButton onClick={move('doing')} icon={<ArrowRight size={13} className="rtl:-scale-x-100" />} label={t('Start')} />}
        {column === 'doing' && (
          <>
            <MoveButton onClick={move('todo')} icon={<ArrowLeft size={13} className="rtl:-scale-x-100" />} label={t('To do')} />
            <MoveButton onClick={move('done')} icon={<Check size={13} />} label={t('Done')} strong />
          </>
        )}
        {column === 'done' && <MoveButton onClick={move('doing')} icon={<RotateCcw size={13} />} label={t('Reopen')} />}
        {column === 'todo' && <MoveButton onClick={move('done')} icon={<Check size={13} />} label={t('Done')} />}
      </div>
    </li>
  )
}

function MoveButton({ onClick, icon, label, strong }: { onClick: (e: MouseEvent) => void; icon: ReactNode; label: string; strong?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'tap-target relative inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition',
        strong
          ? 'bg-accent-600 text-white hover:bg-accent-700'
          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
      )}
    >
      {icon}
      {label}
    </button>
  )
}
