import { addDays, format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Activity,
  CalendarDays,
  ChevronRight,
  CloudOff,
  Lightbulb,
  ListChecks,
  Lock,
  MapPin,
  Moon,
  Settings as Cog,
} from 'lucide-react'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { db } from '../db'
import { QuickAddEvent, eventTimeLabel } from '../components/events'
import { QuickAddTask, useLists } from '../components/tasks'
import { CheckCircle, Segmented, cx } from '../components/ui'
import { DOT, asColor } from '../lib/colors'
import { eventsOn, formatClock, formatTime, hijriDate, relativeDay, timeToMinutes, toKey, todayKey } from '../lib/dates'
import { useNow, useOnline, useSetting, type Route } from '../lib/hooks'
import { DEFAULT_PRAYER, countdown, hasLocation, nextPrayer, type PrayerSettings } from '../lib/prayer'
import { sortTasks, toggleTask } from '../store'
import type { CalEvent, Idea, Task } from '../types'
import { IdeaComposer, IdeaText } from './Ideas'

const NO_TASKS: Task[] = []
const NO_EVENTS: CalEvent[] = []
const NO_IDEAS: Idea[] = []

type Go = (r: Route, params?: Record<string, string>) => void

const SHORTCUTS: { route: Route; label: string; icon: typeof Cog; tone: string }[] = [
  { route: 'tasks', label: 'Tasks', icon: ListChecks, tone: 'bg-accent-500' },
  { route: 'calendar', label: 'Calendar', icon: CalendarDays, tone: 'bg-sky-500' },
  { route: 'ideas', label: 'Ideas', icon: Lightbulb, tone: 'bg-amber-500' },
  { route: 'prayer', label: 'Prayer', icon: Moon, tone: 'bg-violet-500' },
  { route: 'settings', label: 'Settings', icon: Cog, tone: 'bg-slate-500' },
]

function greeting(d: Date): string {
  const h = d.getHours()
  if (h < 5) return 'Good night'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

export function HubPage({ go, lockEnabled, onLock }: { go: Go; lockEnabled: boolean; onLock: () => void }) {
  const now = useNow(15_000)
  const today = todayKey(now)
  const online = useOnline()

  const tasks = useLiveQuery(() => db.tasks.where('done').equals(0).toArray(), []) ?? NO_TASKS
  const events = useLiveQuery(() => db.events.toArray(), []) ?? NO_EVENTS
  const ideas = useLiveQuery(() => db.ideas.orderBy('createdAt').reverse().filter((i) => !i.archived).toArray(), []) ?? NO_IDEAS

  const dueToday = tasks.filter((t) => t.due && t.due <= today).length
  const eventsToday = eventsOn(events, today).length

  return (
    <div className="pt-safe pb-safe mx-auto w-full max-w-5xl px-4 md:px-8">
      <header className="pt-4 md:pt-10">
        <div className="flex h-7 items-center justify-between">
          <p className="text-[13px] font-semibold tracking-wide text-accent-600 uppercase dark:text-accent-400">
            {format(now, 'EEEE d MMMM')}
          </p>
          <div className="-mr-2 flex items-center gap-1">
            {!online && <OfflineBadge />}
            {lockEnabled && (
              <button
                onClick={onLock}
                aria-label="Lock now"
                title="Lock now"
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <Lock size={18} />
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-[32px] leading-tight font-bold tracking-tight md:text-4xl">{greeting(now)}</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {hijriDate(now)} · {summary(eventsToday, dueToday)}
            </p>
          </div>
          <nav aria-label="Sections" className="grid grid-cols-5 gap-1 md:flex md:gap-4">
            {SHORTCUTS.map(({ route, label, icon: Icon, tone }) => (
              <button
                key={route}
                onClick={() => go(route)}
                className="group flex flex-col items-center gap-1.5 rounded-xl py-1 md:w-16"
              >
                <span
                  className={cx(
                    'flex h-[52px] w-[52px] items-center justify-center rounded-[15px] text-white shadow-sm transition group-hover:brightness-110 group-active:scale-95 md:h-12 md:w-12 md:rounded-[14px]',
                    tone,
                  )}
                >
                  <Icon size={24} strokeWidth={2} />
                </span>
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{label}</span>
              </button>
            ))}
          </nav>
        </div>
      </header>

      <Capture today={today} />

      <div className="mt-4 grid grid-cols-2 gap-3 pb-10 md:grid-cols-4 md:gap-4">
        <PrayerTile now={now} go={go} />
        <UpNextTile now={now} events={events} go={go} />
        <TasksTile tasks={tasks} today={today} go={go} className="col-span-2 md:order-1 md:row-span-2" />
        <WeekTile now={now} events={events} tasks={tasks} go={go} className="col-span-2" />
        <IdeasTile ideas={ideas} go={go} className="md:order-1 md:col-span-2" />
        <RecoveryTile go={go} className="md:order-1 md:col-span-2" />
      </div>
    </div>
  )
}

function summary(events: number, tasks: number): string {
  if (events === 0 && tasks === 0) return 'A clear day'
  const e = events === 0 ? 'no events' : `${events} event${events > 1 ? 's' : ''}`
  const t = tasks === 0 ? 'no tasks due' : `${tasks} task${tasks > 1 ? 's' : ''} due`
  return `${e[0].toUpperCase()}${e.slice(1)} and ${t} today`
}

/* ---------- Quick capture ---------- */

type Mode = 'task' | 'event' | 'idea'

function Capture({ today }: { today: string }) {
  const [mode, setModeState] = useState<Mode>(() => (localStorage.getItem('hub-capture') as Mode) || 'task')
  const setMode = (m: Mode) => {
    localStorage.setItem('hub-capture', m)
    setModeState(m)
  }
  return (
    <section className="card mt-6 px-3 pt-3 pb-1.5 md:px-4 md:pt-4 md:pb-2" aria-label="Quick add">
      <div className="mb-2.5">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'task', label: 'Task' },
            { value: 'event', label: 'Event' },
            { value: 'idea', label: 'Idea' },
          ]}
        />
      </div>
      {mode === 'task' && <QuickAddTask placeholder="Add a task: “essay due fri 5pm #school”" />}
      {mode === 'event' && <QuickAddEvent date={today} />}
      {mode === 'idea' && <IdeaComposer compact />}
    </section>
  )
}

/* ---------- Tiles ---------- */

function Tile({
  label,
  icon,
  tone,
  meta,
  onOpen,
  className,
  children,
}: {
  label: string
  icon: ReactNode
  tone: string
  meta?: ReactNode
  onOpen: () => void
  className?: string
  children: ReactNode
}) {
  // A div, not a button, so tiles can hold their own buttons (like task ticks).
  const onKey = (e: KeyboardEvent) => {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      onOpen()
    }
  }
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open ${label}`}
      onClick={onOpen}
      onKeyDown={onKey}
      className={cx(
        'card group flex min-h-36 cursor-pointer flex-col p-4 text-left transition outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-accent-500 active:scale-[0.99] dark:hover:border-slate-700',
        className,
      )}
    >
      <div className="mb-3 flex items-center gap-2">
        <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] text-white', tone)}>{icon}</span>
        <span className="truncate text-[13px] font-semibold text-slate-600 dark:text-slate-300">{label}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
          {meta}
          <ChevronRight size={15} className="transition group-hover:translate-x-0.5" />
        </span>
      </div>
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  )
}

function PrayerTile({ now, go }: { now: Date; go: Go }) {
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const located = hasLocation(prayer)
  const next = located ? nextPrayer(prayer, now) : null
  return (
    <Tile
      label="Next prayer"
      icon={<Moon size={14} />}
      tone="bg-violet-500"
      onOpen={() => go(located ? 'prayer' : 'settings')}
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

function UpNextTile({ now, events, go }: { now: Date; events: CalEvent[]; go: Go }) {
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

function TasksTile({ tasks, today, go, className }: { tasks: Task[]; today: string; go: Go; className?: string }) {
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

function WeekTile({ now, events, tasks, go, className }: { now: Date; events: CalEvent[]; tasks: Task[]; go: Go; className?: string }) {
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

function IdeasTile({ ideas, go, className }: { ideas: Idea[]; go: Go; className?: string }) {
  const pick = ideas.find((i) => i.pinned) ?? ideas[0]
  return (
    <Tile
      label="Ideas"
      icon={<Lightbulb size={14} />}
      tone="bg-amber-500"
      meta={ideas.length > 0 ? ideas.length : undefined}
      onOpen={() => go('ideas')}
      className={className}
    >
      {pick ? (
        <IdeaText text={pick.text} className="line-clamp-4 text-sm leading-relaxed text-slate-700 dark:text-slate-200" />
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">No ideas yet. Jot one down above.</p>
      )}
    </Tile>
  )
}

function RecoveryTile({ go, className }: { go: Go; className?: string }) {
  return (
    <Tile label="Recovery" icon={<Activity size={14} />} tone="bg-rose-500" onOpen={() => go('settings')} className={className}>
      <div className="flex flex-1 items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[5px] border-slate-200 text-xs font-semibold text-slate-400 dark:border-slate-700">
          –
        </div>
        <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">Whoop links up in the next version.</p>
      </div>
    </Tile>
  )
}

function OfflineBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
      title="You’re offline. Everything still works and is saved on this device."
    >
      <CloudOff size={12} /> Offline
    </span>
  )
}
