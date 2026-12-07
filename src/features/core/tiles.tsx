import { addDays, format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../../db'
import { eventTimeLabel } from '../../components/events'
import { Square } from '../../components/Square'
import { CheckCircle, cx } from '../../components/ui'
import { DOT, asColor } from '../../lib/colors'
import { eventsOn, formatTime, relativeDay, timeToMinutes, toKey, todayKey } from '../../lib/dates'
import { countdown } from '../../lib/prayer'
import { IdeaText } from '../../pages/Ideas'
import { sortTasks, toggleTask } from '../../store'
import type { CalEvent, Idea, Task } from '../../types'
import type { SquareProps } from '../types'

/* The hub's squares for Calendar, Tasks and Ideas. */

const NO_TASKS: Task[] = []
const NO_EVENTS: CalEvent[] = []
const NO_IDEAS: Idea[] = []

/** What's happening now, or the next event in the coming week. */
function findNext(events: CalEvent[], now: Date): { ev: CalEvent; key: string; live: boolean } | null {
  const today = todayKey(now)
  const mins = now.getHours() * 60 + now.getMinutes()
  const todays = eventsOn(events, today)
  const live = todays.find((e) => e.start && e.end && timeToMinutes(e.start) <= mins && mins < timeToMinutes(e.end))
  if (live) return { ev: live, key: today, live: true }
  const later = todays.find((e) => e.start && timeToMinutes(e.start) > mins)
  if (later) return { ev: later, key: today, live: false }
  for (let i = 1; i <= 7; i++) {
    const key = toKey(addDays(now, i))
    const first = eventsOn(events, key)[0]
    if (first) return { ev: first, key, live: false }
  }
  return null
}

function whenLabel(next: { ev: CalEvent; key: string; live: boolean }, now: Date): string {
  if (next.live) return `Now · until ${formatTime(next.ev.end!)}`
  if (next.key !== todayKey(now)) return `${relativeDay(next.key, now)} · ${eventTimeLabel(next.ev)}`
  const start = new Date(now)
  const [h, m] = next.ev.start!.split(':').map(Number)
  start.setHours(h, m, 0, 0)
  return start.getTime() - now.getTime() < 3 * 3600_000 ? `In ${countdown(start, now)} · ${formatTime(next.ev.start!)}` : `Today · ${formatTime(next.ev.start!)}`
}

/** Calendar: the next event, and the coming week as dots. */
export function CalendarSquare({ go, now }: SquareProps) {
  const events = useLiveQuery(() => db.events.toArray(), []) ?? NO_EVENTS
  const next = findNext(events, now)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(now, i)
    return { d, key: toKey(d), events: eventsOn(events, toKey(d)) }
  })
  return (
    <Square section="calendar" go={go} params={next ? { d: next.key } : undefined}>
      {next ? (
        <>
          <div className="flex items-start gap-1.5">
            <span className={cx('mt-[7px] h-2 w-2 shrink-0 rounded-full', DOT[asColor(next.ev.color)])} />
            <p className="line-clamp-2 text-[15px] leading-snug font-semibold">{next.ev.title}</p>
          </div>
          <p className={cx('mt-0.5 truncate pl-3.5 text-xs', next.live ? 'font-semibold text-sky-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400')}>
            {whenLabel(next, now)}
          </p>
        </>
      ) : (
        <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">Nothing on the calendar this week.</p>
      )}
      <div className="mt-auto grid grid-cols-7 text-center" aria-hidden>
        {days.map(({ d, key, events: evs }, i) => (
          <div key={key} className="flex flex-col items-center" title={format(d, 'EEEE')}>
            <span
              className={cx(
                'flex h-[22px] w-[22px] items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                i === 0 ? 'bg-accent-600 text-white' : 'text-slate-600 dark:text-slate-300',
              )}
            >
              {format(d, 'd')}
            </span>
            <span className="mt-0.5 flex h-1 gap-px">
              {evs.slice(0, 2).map((ev) => (
                <span key={ev.id} className={cx('h-1 w-1 rounded-full', DOT[asColor(ev.color)])} />
              ))}
            </span>
          </div>
        ))}
      </div>
    </Square>
  )
}

/** Tasks: the top few, with ticks. */
export function TasksSquare({ go, now }: SquareProps) {
  const today = todayKey(now)
  const tasks = useLiveQuery(() => db.tasks.where('done').equals(0).toArray(), []) ?? NO_TASKS
  // Ticked tasks stay visible, crossed out, for a moment before they leave.
  const [ticked, setTicked] = useState<Record<string, Task>>({})

  const shown = new Map(tasks.map((t) => [t.id, t]))
  for (const t of Object.values(ticked)) shown.set(t.id, { ...t, done: 1 })
  const all = [...shown.values()]
  const due = sortTasks(all.filter((t) => t.due && t.due <= today))
  const rest = sortTasks(all.filter((t) => !t.due || t.due > today))
  // Three fit on a phone; the wider squares on a laptop take five.
  const top = [...due, ...rest].slice(0, 5)
  const open = (n: number) => tasks.length - top.slice(0, n).filter((t) => !t.done).length
  const more = open(3)
  const moreWide = open(5)
  const dueCount = tasks.filter((t) => t.due && t.due <= today).length

  async function tick(t: Task) {
    setTicked((m) => ({ ...m, [t.id]: t }))
    await toggleTask(t)
    setTimeout(() => setTicked(({ [t.id]: _gone, ...m }) => m), 900)
  }

  return (
    <Square section="tasks" go={go} meta={dueCount > 0 ? `${dueCount} due` : tasks.length > 0 ? `${tasks.length} open` : undefined}>
      {top.length === 0 ? (
        <>
          <p className="font-semibold">All clear ✨</p>
          <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">Nothing on your list.</p>
        </>
      ) : (
        <ul className="-mt-1">
          {top.map((t, i) => {
            const late = !t.done && !!t.due && t.due < today
            return (
              <li key={t.id} className={cx('items-center gap-2 py-[3px]', i < 3 ? 'flex' : 'hidden md:flex')}>
                <CheckCircle checked={!!t.done} onToggle={() => void tick(t)} priority={t.priority} label={`Complete ${t.title}`} />
                <p
                  className={cx(
                    'min-w-0 flex-1 truncate text-[13px] leading-snug',
                    t.done ? 'text-slate-400 line-through dark:text-slate-500' : late && 'text-rose-600 dark:text-rose-400',
                  )}
                  title={late ? `${t.title} (overdue)` : t.title}
                >
                  {t.title}
                </p>
              </li>
            )
          })}
        </ul>
      )}
      {more > 0 && <p className="mt-auto text-xs font-medium text-accent-600 md:hidden dark:text-accent-400">+{more} more</p>}
      {moreWide > 0 && <p className="mt-auto hidden text-xs font-medium text-accent-600 md:block dark:text-accent-400">+{moreWide} more</p>}
    </Square>
  )
}

/** Ideas: pinned first, then the newest. */
export function IdeasSquare({ go }: SquareProps) {
  const ideas = useLiveQuery(() => db.ideas.orderBy('createdAt').reverse().filter((i) => !i.archived).toArray(), []) ?? NO_IDEAS
  const shown = [...ideas.filter((i) => i.pinned), ...ideas.filter((i) => !i.pinned)].slice(0, 3)
  return (
    <Square section="ideas" go={go} meta={ideas.length > 0 ? ideas.length : undefined}>
      {shown.length > 0 ? (
        <ul className="-my-1 divide-y divide-slate-100 dark:divide-slate-800/80">
          {shown.map((idea, i) => (
            <li key={idea.id} className={cx('py-1.5', i === 2 && 'hidden md:block')}>
              <IdeaText text={idea.text} className="line-clamp-2 text-[13px] leading-snug text-slate-700 dark:text-slate-200" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">No ideas yet. Jot one down above.</p>
      )}
    </Square>
  )
}
