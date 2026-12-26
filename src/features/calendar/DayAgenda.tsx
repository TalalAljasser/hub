import { Moon } from 'lucide-react'
import { useMemo } from 'react'
import { EventRow, QuickAddEvent } from '../../components/events'
import { TaskRow } from '../../components/tasks'
import { cx } from '../../components/ui'
import { LOCALE, t } from '../../i18n'
import { formatClock, fromKey, hijriDate } from '../../lib/dates'
import { prayerTimesFor, type PrayerSettings } from '../../lib/prayer'
import type { CalEvent, Task, TaskList } from '../../types'
import { dayItems } from './expand'
import { occurrenceOn } from './time'

const longFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })

/** One day as a list: quick add, its events (unless the grid beside it shows them), tasks due and prayer times. */
export function DayAgenda({
  day,
  events,
  tasks,
  lists,
  now,
  isToday,
  prayer,
  hijri,
  showEvents,
  onOpenEvent,
  onOpenTask,
}: {
  day: string
  events: CalEvent[]
  tasks: Task[]
  lists: TaskList[]
  now: { key: string; time: string } | undefined
  isToday: boolean
  /** Prayer settings when prayer times should show. */
  prayer: PrayerSettings | null
  hijri: boolean
  showEvents: boolean
  onOpenEvent: (ev: CalEvent) => void
  onOpenTask: (t: Task) => void
}) {
  const date = fromKey(day)
  const segs = useMemo(() => dayItems(events, day), [events, day])
  const due = tasks.filter((t) => t.due === day && (showEvents || !t.dueTime))
  const prayers = prayer ? prayerTimesFor(prayer, date) : null
  return (
    <div className="card p-4">
      <h2 className="font-semibold">{Number.isNaN(date.getTime()) ? day : longFmt.format(date)}</h2>
      {hijri && <p className="text-xs text-slate-500 dark:text-slate-400">{hijriDate(date)}</p>}
      <div className="mt-3">
        <QuickAddEvent date={day} />
      </div>

      {showEvents && (
        <>
          <ul className="mt-3 space-y-2">
            {segs.map((s) => (
              // Shown with this repeat's dates; opened as the event itself.
              <EventRow key={s.occ.key} ev={occurrenceOn(s.occ.ev, s.occ.date)} seg={s} onOpen={() => onOpenEvent(s.occ.ev)} now={isToday ? now : undefined} />
            ))}
          </ul>
          {segs.length === 0 && <p className="py-3 text-center text-sm text-slate-400">{t('No events')}</p>}
        </>
      )}

      {due.length > 0 && (
        <div className="mt-4">
          <h3 className="px-2 text-xs font-semibold tracking-wide text-slate-400 uppercase">{showEvents ? t('Tasks due') : t('Tasks due (no time)')}</h3>
          <ul>
            {due.map((t) => (
              <TaskRow key={t.id} task={t} lists={lists} onOpen={onOpenTask} />
            ))}
          </ul>
        </div>
      )}

      {prayers && prayers.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-400 uppercase">
            <Moon size={12} /> {t('Prayer times')}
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
  )
}
