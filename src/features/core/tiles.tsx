import { addDays, format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarDays, Lightbulb, ListChecks, MapPin, Moon } from 'lucide-react'
import { useState } from 'react'
import { db } from '../../db'
import { eventTimeLabel } from '../../components/events'
import { useLists } from '../../components/tasks'
import { CheckCircle, cx } from '../../components/ui'
import { Tile } from '../../components/Tile'
import { DOT, asColor } from '../../lib/colors'
import { eventsOn, formatClock, formatTime, relativeDay, timeToMinutes, toKey, todayKey } from '../../lib/dates'
import { useSetting } from '../../lib/hooks'
import { DEFAULT_PRAYER, countdown, hasLocation, nextPrayer, type PrayerSettings } from '../../lib/prayer'
import { IdeaText } from '../../pages/Ideas'
import { sortTasks, toggleTask } from '../../store'
import type { CalEvent, Idea, Task } from '../../types'
import type { TileProps } from '../types'

/* The hub's own tiles: next prayer, up next, tasks, this week, ideas. */

const NO_TASKS: Task[] = []
const NO_EVENTS: CalEvent[] = []
const NO_IDEAS: Idea[] = []

export function PrayerTile({ now, go, className }: TileProps) {
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const located = hasLocation(prayer)
  const next = located ? nextPrayer(prayer, now) : null
  return (
    <Tile
      label="Next prayer"
      icon={<Moon size={14} />}
      tone="bg-violet-500"
      onOpen={() => go(located ? 'prayer' : 'settings')}
      className={className}
    >
      {next ? (
        <>
          <p className="text-2xl leading-tight font-bold">{next.name}</p>
          <p className="text-sm text-slate-500 tabular-nums dark:text-slate-400">{formatClock(next.time)}</p>
          <p className="mt-auto pt-2 text-sm font-semibold text-violet-600 tabular-nums dark:text-violet-400">
            in {countdown(next.time, now)}
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">Set your location to see prayer times, even offline.</p>
          <p className="mt-auto pt-2 text-sm font-semibold text-violet-600 dark:text-violet-400">Set location</p>
        </>
      )}
    </Tile>
  )
}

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

export function UpNextTile({ now, go, className }: TileProps) {
  const events = useLiveQuery(() => db.events.toArray(), []) ?? NO_EVENTS
  const next = findNext(events, now)
  const today = todayKey(now)
  let when = ''
  if (next) {
    if (next.live) when = `Until ${formatTime(next.ev.end!)}`
    else if (next.key === today) {
      const start = new Date(now)
      const [h, m] = next.ev.start!.split(':').map(Number)
      start.setHours(h, m, 0, 0)
      const soon = start.getTime() - now.getTime() < 3 * 3600_000
      when = soon ? `${formatTime(next.ev.start!)} · in ${countdown(start, now)}` : `Today · ${formatTime(next.ev.start!)}`
    } else when = `${relativeDay(next.key, now)} · ${eventTimeLabel(next.ev)}`
  }
  return (
    <Tile
      label={next?.live ? 'Happening now' : 'Up next'}
      icon={<CalendarDays size={14} />}
      tone="bg-sky-500"
      onOpen={() => go('calendar', next ? { d: next.key } : undefined)}
      className={className}
    >
      {next ? (
        <>
          <div className="flex items-start gap-2">
            <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', DOT[asColor(next.ev.color)])} />
            <p className="line-clamp-2 leading-snug font-semibold">{next.ev.title}</p>
          </div>
          <p className={cx('mt-auto pt-2 text-sm', next.live ? 'font-semibold text-sky-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400')}>
            {when}
          </p>
          {next.ev.location && (
            <p className="flex items-center gap-1 truncate text-xs text-slate-400 dark:text-slate-500">
              <MapPin size={11} className="shrink-0" /> {next.ev.location}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">Nothing on the calendar this week.</p>
          <p className="mt-auto pt-2 text-sm font-semibold text-sky-600 dark:text-sky-400">Open calendar</p>
        </>
      )}
    </Tile>
  )
}

export function TasksTile({ now, go, className }: TileProps) {
  const today = todayKey(now)
  const tasks = useLiveQuery(() => db.tasks.where('done').equals(0).toArray(), []) ?? NO_TASKS
  const lists = useLists()
  // Ticked tasks stay visible, crossed out, for a moment before they leave.
  const [ticked, setTicked] = useState<Record<string, Task>>({})

  const shown = new Map(tasks.map((t) => [t.id, t]))
  for (const t of Object.values(ticked)) shown.set(t.id, { ...t, done: 1 })
  const all = [...shown.values()]
  const due = sortTasks(all.filter((t) => t.due && t.due <= today))
  const rest = sortTasks(all.filter((t) => !t.due || t.due > today))
  const top = [...due, ...rest].slice(0, 3)
  const more = tasks.length - top.filter((t) => !t.done).length
  const dueCount = tasks.filter((t) => t.due && t.due <= today).length

  async function tick(t: Task) {
    setTicked((m) => ({ ...m, [t.id]: t }))
    await toggleTask(t)
    setTimeout(() => setTicked(({ [t.id]: _gone, ...m }) => m), 900)
  }

  return (
    <Tile
      label="Tasks"
      icon={<ListChecks size={14} />}
      tone="bg-accent-500"
      meta={dueCount > 0 ? `${dueCount} due` : tasks.length > 0 ? `${tasks.length} open` : undefined}
      onOpen={() => go('tasks')}
      className={className}
    >
      {top.length === 0 ? (
        <div className="flex flex-1 flex-col items-start justify-center">
          <p className="font-medium">All clear ✨</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">Nothing on your list. Add a task above.</p>
        </div>
      ) : (
        <ul className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
          {top.map((t) => {
            const overdue = !t.done && !!t.due && t.due < today
            const list = lists.find((l) => l.id === t.listId)
            return (
              <li key={t.id} className="flex items-start gap-3 py-2.5">
                <CheckCircle checked={!!t.done} onToggle={() => void tick(t)} priority={t.priority} label={`Complete ${t.title}`} />
                <p className={cx('min-w-0 flex-1 truncate leading-snug', t.done && 'text-slate-400 line-through dark:text-slate-500')}>
                  {t.title}
                </p>
                <span
                  className={cx(
                    'flex shrink-0 items-center gap-1.5 pt-0.5 text-xs',
                    overdue ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-slate-400 dark:text-slate-500',
                  )}
                >
                  {list && <span className={cx('h-1.5 w-1.5 rounded-full', DOT[asColor(list.color)])} />}
                  {t.due ? relativeDay(t.due) : ''}
                  {t.due && t.dueTime ? ` ${formatTime(t.dueTime)}` : ''}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {more > 0 && <p className="mt-auto pt-2 text-xs font-medium text-accent-600 dark:text-accent-400">+{more} more</p>}
    </Tile>
  )
}

export function WeekTile({ now, go, className }: TileProps) {
  const events = useLiveQuery(() => db.events.toArray(), []) ?? NO_EVENTS
  const tasks = useLiveQuery(() => db.tasks.where('done').equals(0).toArray(), []) ?? NO_TASKS
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(now, i)
    const key = toKey(d)
    return { d, key, events: eventsOn(events, key), tasks: tasks.filter((t) => t.due === key).length }
  })
  const evCount = days.reduce((n, x) => n + x.events.length, 0)
  const taskCount = days.reduce((n, x) => n + x.tasks, 0)
  return (
    <Tile
      label="This week"
      icon={<CalendarDays size={14} />}
      tone="bg-sky-500"
      meta={evCount + taskCount > 0 ? `${evCount} event${evCount === 1 ? '' : 's'} · ${taskCount} task${taskCount === 1 ? '' : 's'}` : undefined}
      onOpen={() => go('calendar')}
      className={cx('min-h-0', className)}
    >
      <div className="-mx-1 grid grid-cols-7">
        {days.map(({ d, key, events: evs, tasks: n }, i) => (
          <button
            key={key}
            onClick={(e) => {
              e.stopPropagation()
              go('calendar', { d: key })
            }}
            aria-label={`${format(d, 'EEEE d MMMM')}: ${evs.length} events, ${n} tasks`}
            className="flex flex-col items-center rounded-xl py-1.5 transition hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <span className={cx('text-[11px] font-semibold uppercase', i === 0 ? 'text-accent-600 dark:text-accent-400' : 'text-slate-400 dark:text-slate-500')}>
              {format(d, 'EEE').slice(0, 2)}
            </span>
            <span
              className={cx(
                'mt-1 flex h-8 w-8 items-center justify-center rounded-full text-[15px] font-semibold tabular-nums',
                i === 0 && 'bg-accent-600 text-white',
              )}
            >
              {format(d, 'd')}
            </span>
            <span className="mt-1.5 flex h-1.5 items-center gap-0.5">
              {evs.slice(0, 3).map((ev) => (
                <span key={ev.id} className={cx('h-1.5 w-1.5 rounded-full', DOT[asColor(ev.color)])} />
              ))}
              {n > 0 && <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />}
            </span>
          </button>
        ))}
      </div>
    </Tile>
  )
}

export function IdeasTile({ go, className }: TileProps) {
  const ideas = useLiveQuery(() => db.ideas.orderBy('createdAt').reverse().filter((i) => !i.archived).toArray(), []) ?? NO_IDEAS
  // Pinned first, then the newest.
  const shown = [...ideas.filter((i) => i.pinned), ...ideas.filter((i) => !i.pinned)].slice(0, 3)
  return (
    <Tile
      label="Ideas"
      icon={<Lightbulb size={14} />}
      tone="bg-amber-500"
      meta={ideas.length > 0 ? ideas.length : undefined}
      onOpen={() => go('ideas')}
      className={className}
    >
      {shown.length > 0 ? (
        <ul className="-my-1 divide-y divide-slate-100 dark:divide-slate-800/80">
          {shown.map((idea) => (
            <li key={idea.id} className="py-2">
              <IdeaText text={idea.text} className="line-clamp-2 text-sm leading-snug text-slate-700 dark:text-slate-200" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">No ideas yet. Jot one down above.</p>
      )}
    </Tile>
  )
}

