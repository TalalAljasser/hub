import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarPlus, ChevronLeft, ChevronRight, Moon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { db, newId } from '../db'
import { EventEditor, EventRow, QuickAddEvent } from '../components/events'
import { TaskEditor, TaskRow, useLists } from '../components/tasks'
import { Button, IconButton, PageHeader, cx } from '../components/ui'
import { DOT, asColor } from '../lib/colors'
import { dayKeyOf, eventsOn, formatClock, fromKey, hijriDate, toKey, todayKey } from '../lib/dates'
import { useNow, useSetting } from '../lib/hooks'
import { DEFAULT_PRAYER, prayerTimesFor, type PrayerSettings } from '../lib/prayer'
import type { CalEvent, Task } from '../types'

const WEEK_STARTS_ON = 0 // Sunday
const NO_EVENTS: CalEvent[] = []
const NO_TASKS: Task[] = []

export function CalendarPage({ initialDay }: { initialDay?: string | null }) {
  const now = useNow()
  const today = todayKey(now)
  // A bad ?d= (e.g. 2026-02-30) would make the month grid throw; fall back to today.
  const start = initialDay && dayKeyOf(initialDay) === initialDay ? initialDay : today
  const [month, setMonth] = useState(() => startOfMonth(fromKey(start)))
  const [selected, setSelected] = useState(start)
  const [editingEvent, setEditingEvent] = useState<CalEvent | null>(null)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const events = useLiveQuery(() => db.events.toArray(), []) ?? NO_EVENTS
  const tasks = useLiveQuery(() => db.tasks.where('done').equals(0).toArray(), []) ?? NO_TASKS
  const lists = useLists()

  const days = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(startOfMonth(month), { weekStartsOn: WEEK_STARTS_ON }),
        end: endOfWeek(endOfMonth(month), { weekStartsOn: WEEK_STARTS_ON }),
      }),
    [month],
  )

  const byDay = useMemo(() => {
    const m = new Map<string, { events: CalEvent[]; tasks: number }>()
    for (const d of days) {
      const k = toKey(d)
      m.set(k, { events: eventsOn(events, k), tasks: tasks.filter((t) => t.due === k).length })
    }
    return m
  }, [days, events, tasks])

  const selDate = fromKey(selected)
  const selEvents = eventsOn(events, selected)
  const selTasks = tasks.filter((t) => t.due === selected)
  const prayers = prayerTimesFor(prayer, selDate)

  function newEvent() {
    setEditingEvent({ id: newId(), title: '', date: selected, start: '09:00', end: '10:00', color: 'teal', createdAt: 0, updatedAt: 0 })
  }

  return (
    <div>
      <PageHeader
        title="Calendar"
        subtitle={hijriDate(now)}
        action={
          <Button variant="primary" size="sm" onClick={newEvent}>
            <CalendarPlus size={15} /> New event
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        {/* Month grid */}
        <div className="card p-3 md:p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">{format(month, 'MMMM yyyy')}</h2>
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setMonth(startOfMonth(now))
                  setSelected(today)
                }}
              >
                Today
              </Button>
              <IconButton label="Previous month" onClick={() => setMonth((m) => addMonths(m, -1))}>
                <ChevronLeft size={18} />
              </IconButton>
              <IconButton label="Next month" onClick={() => setMonth((m) => addMonths(m, 1))}>
                <ChevronRight size={18} />
              </IconButton>
            </div>
          </div>

          <div className="grid grid-cols-7 text-center text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
            {days.slice(0, 7).map((d) => (
              <div key={d.toISOString()} className="pb-2">
                {format(d, 'EEEEE')}
                <span className="hidden md:inline">{format(d, 'EEE').slice(1)}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl bg-slate-200 dark:bg-slate-800">
            {days.map((d) => {
              const k = toKey(d)
              const info = byDay.get(k)!
              const inMonth = isSameMonth(d, month)
              const isSel = k === selected
              return (
                <button
                  key={k}
                  aria-label={`${format(d, 'EEEE, MMMM d')}${info.events.length ? `, ${info.events.length} event${info.events.length > 1 ? 's' : ''}` : ''}${info.tasks ? `, ${info.tasks} task${info.tasks > 1 ? 's' : ''}` : ''}`}
                  aria-pressed={isSel}
                  onClick={() => setSelected(k)}
                  className={cx(
                    'flex min-h-14 flex-col items-stretch p-1 text-left transition md:min-h-24',
                    inMonth ? 'bg-white dark:bg-slate-900' : 'bg-slate-50 text-slate-400 dark:bg-slate-900/50 dark:text-slate-600',
                    isSel && 'ring-2 ring-accent-500 ring-inset',
                  )}
                >
                  <span
                    className={cx(
                      'mx-auto flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium md:mx-0',
                      k === today && 'bg-accent-600 text-white',
                    )}
                  >
                    {format(d, 'd')}
                  </span>
                  {/* Phone: dots. Laptop: titles. */}
                  <span className="mt-1 flex justify-center gap-0.5 md:hidden">
                    {info.events.slice(0, 3).map((e) => (
                      <span key={e.id} className={cx('h-1.5 w-1.5 rounded-full', DOT[asColor(e.color)])} />
                    ))}
                    {info.tasks > 0 && <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />}
                  </span>
                  <span className="mt-1 hidden flex-col gap-0.5 md:flex">
                    {info.events.slice(0, 3).map((e) => (
                      <span key={e.id} className="flex items-center gap-1 truncate text-[11px] leading-tight text-slate-600 dark:text-slate-300">
                        <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', DOT[asColor(e.color)])} />
                        <span className="truncate">{e.title}</span>
                      </span>
                    ))}
                    {info.events.length > 3 && <span className="text-[10px] text-slate-400">+{info.events.length - 3} more</span>}
                    {info.tasks > 0 && (
                      <span className="text-[10px] text-slate-400">
                        {info.tasks} task{info.tasks > 1 ? 's' : ''}
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Selected day */}
        <div className="card p-4">
          <h2 className="font-semibold">{format(selDate, 'EEEE, MMMM d')}</h2>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">{hijriDate(selDate)}</p>
          <QuickAddEvent date={selected} />

          <ul className="mt-3 space-y-2">
            {selEvents.map((ev) => (
              <EventRow key={ev.id} ev={ev} onOpen={setEditingEvent} now={selected === today ? { key: today, time: format(now, 'HH:mm') } : undefined} />
            ))}
          </ul>
          {selEvents.length === 0 && <p className="py-3 text-center text-sm text-slate-400">No events</p>}

          {selTasks.length > 0 && (
            <div className="mt-4">
              <h3 className="px-2 text-xs font-semibold tracking-wide text-slate-400 uppercase">Tasks due</h3>
              <ul>
                {selTasks.map((t) => (
                  <TaskRow key={t.id} task={t} lists={lists} onOpen={setEditingTask} />
                ))}
              </ul>
            </div>
          )}

          {prayers && (
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-400 uppercase">
                <Moon size={12} /> Prayer times
              </h3>
              <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                {prayers.map((p) => (
                  <div key={p.key} className={cx('rounded-lg bg-slate-50 px-1 py-1.5 dark:bg-slate-800/60', !p.isPrayer && 'opacity-60')}>
                    <div className="font-medium text-slate-500 dark:text-slate-400">{p.name}</div>
                    <div className="font-semibold tabular-nums">{formatClock(p.time)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <EventEditor event={editingEvent} onClose={() => setEditingEvent(null)} />
      <TaskEditor task={editingTask} onClose={() => setEditingTask(null)} />
    </div>
  )
}
