import { format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Activity, CalendarDays, ChevronRight, Lightbulb, ListChecks, MapPin, Moon } from 'lucide-react'
import { useState } from 'react'
import { db } from '../db'
import { EventEditor, EventRow } from '../components/events'
import { QuickAddTask, TaskEditor, TaskRow, useLists } from '../components/tasks'
import { Button, Card, cx } from '../components/ui'
import { eventsOn, formatClock, hijriDate, todayKey } from '../lib/dates'
import { useNow, useSetting, type Route } from '../lib/hooks'
import { DEFAULT_PRAYER, countdown, hasLocation, nextPrayer, prayerTimesFor, type PrayerSettings } from '../lib/prayer'
import { sortTasks } from '../store'
import type { CalEvent, Task } from '../types'
import { IdeaComposer, IdeaText } from './Ideas'

function greeting(d: Date): string {
  const h = d.getHours()
  if (h < 5) return 'Good night'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

export function TodayPage({ go }: { go: (r: Route) => void }) {
  const now = useNow(15_000)
  const today = todayKey(now)
  const lists = useLists()
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [editingEvent, setEditingEvent] = useState<CalEvent | null>(null)

  const tasks = useLiveQuery(() => db.tasks.where('done').equals(0).toArray(), []) ?? []
  const events = useLiveQuery(() => db.events.toArray(), []) ?? []
  const ideas = useLiveQuery(() => db.ideas.orderBy('createdAt').reverse().filter((i) => !i.archived).limit(3).toArray(), []) ?? []

  const dueNow = sortTasks(tasks.filter((t) => t.due && t.due <= today))
  const overdue = dueNow.filter((t) => t.due! < today).length
  const todaysEvents = eventsOn(events, today)
  const upcomingCount = tasks.filter((t) => t.due && t.due > today).length

  return (
    <div>
      <div className="mb-5">
        <p className="text-sm font-medium text-teal-700 dark:text-teal-400">
          {format(now, 'EEEE, MMMM d')} · {hijriDate(now)}
        </p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight md:text-3xl">{greeting(now)} 👋</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {summary(todaysEvents.length, dueNow.length, overdue)}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          <PrayerCard now={now} go={go} />

          <Card
            title="Schedule"
            icon={<CalendarDays size={16} className="text-sky-500" />}
            action={
              <button onClick={() => go('calendar')} className="flex items-center text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
                Calendar <ChevronRight size={14} />
              </button>
            }
          >
            {todaysEvents.length === 0 ? (
              <p className="py-2 text-sm text-slate-400">Nothing on the calendar today.</p>
            ) : (
              <ul className="space-y-2">
                {todaysEvents.map((ev) => (
                  <EventRow key={ev.id} ev={ev} onOpen={setEditingEvent} now={{ key: today, time: format(now, 'HH:mm') }} />
                ))}
              </ul>
            )}
          </Card>

          <Card
            title="Tasks"
            icon={<ListChecks size={16} className="text-teal-500" />}
            action={
              <button onClick={() => go('tasks')} className="flex items-center text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
                {upcomingCount > 0 ? `${upcomingCount} upcoming` : 'All tasks'} <ChevronRight size={14} />
              </button>
            }
          >
            <QuickAddTask defaults={{ due: today }} placeholder="Add a task for today…" />
            {dueNow.length === 0 ? (
              <p className="py-2 text-sm text-slate-400">All clear for today ✨</p>
            ) : (
              <ul>
                {dueNow.map((t) => (
                  <TaskRow key={t.id} task={t} lists={lists} onOpen={setEditingTask} />
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <WhoopCard />
          <Card
            title="Ideas"
            icon={<Lightbulb size={16} className="text-amber-500" />}
            action={
              <button onClick={() => go('ideas')} className="flex items-center text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
                All <ChevronRight size={14} />
              </button>
            }
          >
            <IdeaComposer compact />
            {ideas.length > 0 && (
              <ul className="mt-3 space-y-2">
                {ideas.map((i) => (
                  <li key={i.id} className="rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/50">
                    <IdeaText text={i.text} className="line-clamp-3" />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <TaskEditor task={editingTask} onClose={() => setEditingTask(null)} />
      <EventEditor event={editingEvent} onClose={() => setEditingEvent(null)} />
    </div>
  )
}

function summary(events: number, tasks: number, overdue: number): string {
  const parts: string[] = []
  parts.push(events === 0 ? 'No events' : `${events} event${events > 1 ? 's' : ''}`)
  parts.push(tasks === 0 ? 'no tasks due' : `${tasks} task${tasks > 1 ? 's' : ''} due`)
  let s = parts.join(' and ') + ' today'
  if (overdue > 0) s += ` (${overdue} overdue)`
  return s + '.'
}

function PrayerCard({ now, go }: { now: Date; go: (r: Route) => void }) {
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)

  if (!hasLocation(prayer)) {
    return (
      <Card title="Prayer times" icon={<Moon size={16} className="text-violet-500" />}>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Set your location once and prayer times are worked out on your device, even offline.
        </p>
        <Button className="mt-3" size="sm" variant="primary" onClick={() => go('settings')}>
          <MapPin size={14} /> Set location
        </Button>
      </Card>
    )
  }

  const times = prayerTimesFor(prayer, now)!
  const next = nextPrayer(prayer, now)

  return (
    <section className="card overflow-hidden">
      <div className="bg-gradient-to-br from-teal-600 to-teal-800 px-4 py-4 text-white">
        <div className="flex items-start justify-between">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-teal-100 uppercase">
              <Moon size={13} /> Next prayer
            </p>
            <p className="mt-1 text-2xl font-bold">
              {next?.name} <span className="font-semibold text-teal-100">{next && formatClock(next.time)}</span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-teal-100">in</p>
            <p className="text-xl font-semibold tabular-nums">{next && countdown(next.time, now)}</p>
          </div>
        </div>
        {prayer.place && (
          <p className="mt-1 flex items-center gap-1 text-xs text-teal-100">
            <MapPin size={11} /> {prayer.place}
          </p>
        )}
      </div>
      <div className="grid grid-cols-6 divide-x divide-slate-100 text-center dark:divide-slate-800">
        {times.map((p) => {
          const isNext = next && p.key === next.key && p.time.getDate() === next.time.getDate()
          const past = p.time < now && !isNext
          return (
            <div key={p.key} className={cx('px-0.5 py-2.5', isNext && 'bg-teal-50 dark:bg-teal-500/10')}>
              <div className={cx('text-[11px] font-medium', isNext ? 'text-teal-700 dark:text-teal-300' : 'text-slate-500 dark:text-slate-400')}>
                {p.name}
              </div>
              <div
                className={cx(
                  'text-xs font-semibold tabular-nums md:text-sm',
                  past && 'text-slate-400 dark:text-slate-500',
                  !p.isPrayer && 'font-normal',
                )}
              >
                {formatClock(p.time).replace(/\s?[AP]M$/i, '')}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function WhoopCard() {
  return (
    <Card title="Recovery" icon={<Activity size={16} className="text-rose-500" />}>
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-[6px] border-slate-200 text-sm font-semibold text-slate-400 dark:border-slate-700">
          –%
        </div>
        <div className="text-sm">
          <p className="font-medium">Whoop isn’t connected yet</p>
          <p className="text-slate-500 dark:text-slate-400">Recovery, sleep and strain will show here once Whoop is linked (next version).</p>
        </div>
      </div>
    </Card>
  )
}
