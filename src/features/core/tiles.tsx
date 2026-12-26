import { addDays } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../../db'
import { eventTimeLabel } from '../../components/events'
import { Square } from '../../components/Square'
import { CheckCircle, Skeleton, cx } from '../../components/ui'
import { formatNumber, t } from '../../i18n'
import { DOT, asColor } from '../../lib/colors'
import { eventsOn, formatDate, formatTime, occursOn, relativeDay, toKey, todayKey } from '../../lib/dates'
import { countdown } from '../../lib/prayer'
import { DAY_MIN, durationMin, occurrenceOn, toMin } from '../calendar/time'
import { IdeaText } from '../../pages/Ideas'
import { sortTasks } from '../../store'
import type { CalEvent, Task } from '../../types'
import { tickTask } from '../hub/taskActions'
import { inToday, isLate } from '../tasks/logic'
import type { SquareProps } from '../types'

/* The hub's squares for Calendar, Tasks and Ideas. */

interface Upcoming {
  ev: CalEvent
  key: string
  live: boolean
}

/** What's happening now, then what's next over the coming week (up to `limit`). */
function upcoming(events: CalEvent[], now: Date, limit: number): Upcoming[] {
  const today = todayKey(now)
  const mins = now.getHours() * 60 + now.getMinutes()
  const out: Upcoming[] = []
  // Still on from last night ("10pm–1am" at half past midnight).
  const yesterday = toKey(addDays(now, -1))
  for (const e of eventsOn(events, yesterday)) {
    if (e.start && e.end && toMin(e.start) + durationMin(e) > DAY_MIN + mins) out.push({ ev: e, key: yesterday, live: true })
  }
  for (const e of eventsOn(events, today)) {
    if (!e.start) continue
    const start = toMin(e.start)
    const live = !!e.end && start <= mins && mins < start + durationMin(e)
    if (live || start > mins) out.push({ ev: e, key: today, live })
  }
  out.sort((a, b) => Number(b.live) - Number(a.live))
  for (let i = 1; i <= 7 && out.length < limit; i++) {
    const key = toKey(addDays(now, i))
    // An all-day event over several days counts on the day it starts, not the days it carries on.
    for (const e of eventsOn(events, key)) if (e.start || occursOn(e, key)) out.push({ ev: e, key, live: false })
  }
  return out.slice(0, limit)
}

function whenLabel(next: Upcoming, now: Date): string {
  if (next.live) return t('Now · until {time}', { time: formatTime(next.ev.end!) })
  if (next.key !== todayKey(now)) return `${relativeDay(next.key, now)} · ${eventTimeLabel(occurrenceOn(next.ev, next.key))}`
  const start = new Date(now)
  const [h, m] = next.ev.start!.split(':').map(Number)
  start.setHours(h, m, 0, 0)
  return start.getTime() - now.getTime() < 3 * 3600_000
    ? t('In {countdown} · {time}', { countdown: countdown(start, now), time: formatTime(next.ev.start!) })
    : t('Today · {time}', { time: formatTime(next.ev.start!) })
}

function SquareLoading() {
  return (
    <div className="space-y-2" aria-busy="true">
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-3 w-1/2" />
      <Skeleton className="h-3 w-2/3" />
    </div>
  )
}

/** Calendar: the next event (more on bigger squares), and the coming week as dots. */
export function CalendarSquare({ go, now, size = 'small' }: SquareProps) {
  const events = useLiveQuery(() => db.events.toArray(), [])
  const list = events ? upcoming(events, now, size === 'large' ? 6 : size === 'wide' ? 2 : 1) : []
  const next = list[0]
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(now, i)
    return { d, key: toKey(d), events: events ? eventsOn(events, toKey(d)) : [] }
  })
  return (
    <Square section="calendar" go={go} params={next ? { d: next.live ? todayKey(now) : next.key } : undefined} size={size}>
      {!events ? (
        <SquareLoading />
      ) : !next ? (
        <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">{t('Nothing on the calendar this week.')}</p>
      ) : (
        <ul className={cx('min-h-0', size === 'wide' && list.length > 1 ? 'grid grid-cols-2 gap-3' : 'space-y-2')}>
          {list.map((u, i) => (
            <li key={`${u.ev.id}-${u.key}`} className="min-w-0">
              <div className="flex items-start gap-1.5">
                <span className={cx('mt-[7px] h-2 w-2 shrink-0 rounded-full', DOT[asColor(u.ev.color)])} />
                <p className={cx('leading-snug font-semibold', i === 0 && size !== 'wide' ? 'line-clamp-2 text-[15px]' : 'truncate text-sm')}>{u.ev.title}</p>
              </div>
              <p className={cx('mt-0.5 truncate ps-3.5 text-xs', u.live ? 'font-semibold text-sky-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400')}>{whenLabel(u, now)}</p>
            </li>
          ))}
        </ul>
      )}
      {/* The narrowest phones have room for five days in a small tile. */}
      <div className={cx('mt-auto grid pt-2 text-center', size === 'wide' ? 'grid-cols-7' : 'grid-cols-5 min-[360px]:grid-cols-7')} aria-hidden>
        {days.map(({ d, key, events: evs }, i) => (
          <div key={key} className={cx('flex flex-col items-center', i > 4 && size !== 'wide' && 'max-[359px]:hidden')} title={formatDate(d, { weekday: 'long' })}>
            <span
              className={cx(
                'flex h-[22px] w-[22px] items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                i === 0 ? 'bg-accent-600 text-white' : 'text-slate-600 dark:text-slate-300',
              )}
            >
              {formatDate(d, { day: 'numeric' })}
            </span>
            <span className="mt-0.5 flex h-1 gap-px">
              {evs.slice(0, 2).map((ev) => (
                <span key={ev.id} className={cx('h-1 w-1 shrink-0 rounded-full', DOT[asColor(ev.color)])} />
              ))}
            </span>
          </div>
        ))}
      </div>
    </Square>
  )
}

/** Tasks: the top few, with ticks (Undo in the toast). */
export function TasksSquare({ go, now, size = 'small' }: SquareProps) {
  const today = todayKey(now)
  const tasks = useLiveQuery(() => db.tasks.where('done').equals(0).toArray(), [])
  // Ticked tasks stay visible, crossed out, for a moment before they leave.
  const [ticked, setTicked] = useState<Record<string, Task>>({})

  const open = (tasks ?? []).filter((x) => !x.parentId)
  const shown = new Map(open.map((x) => [x.id, x]))
  for (const x of Object.values(ticked)) shown.set(x.id, { ...x, done: 1 })
  const all = [...shown.values()]
  // Steps aren't tasks on their own; snoozed ones wait for their day (see features/tasks/logic.ts).
  const isDue = (x: Task) => inToday({ ...x, done: 0 }, today)
  const due = sortTasks(all.filter(isDue))
  const rest = sortTasks(all.filter((x) => !isDue(x)))
  // Three fit a small square on a phone and five on a laptop; a large one takes more.
  const [phone, wide] = size === 'large' ? [8, 10] : [3, 5]
  const top = [...due, ...rest].slice(0, wide)
  const left = (n: number) => open.length - top.slice(0, n).filter((x) => !x.done).length
  const more = left(phone)
  const moreWide = left(wide)
  const dueCount = open.filter((x) => inToday(x, today)).length

  async function tick(task: Task) {
    setTicked((m) => ({ ...m, [task.id]: task }))
    await tickTask(task)
    setTimeout(() => setTicked(({ [task.id]: _gone, ...m }) => m), 900)
  }

  return (
    <Square section="tasks" go={go} size={size} meta={dueCount > 0 ? t('{n} due', { n: dueCount }) : open.length > 0 ? t('{n} open', { n: open.length }) : undefined}>
      {!tasks ? (
        <SquareLoading />
      ) : top.length === 0 ? (
        <>
          <p className="font-semibold">{t('All clear ✨')}</p>
          <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">{t('Nothing on your list.')}</p>
        </>
      ) : (
        <ul className="-mt-1">
          {top.map((task, i) => {
            const late = isLate(task, today)
            return (
              <li key={task.id} className={cx('items-center gap-2 py-[3px]', i < phone ? 'flex' : 'hidden md:flex', task.done && 'animate-leave')}>
                <CheckCircle checked={!!task.done} onToggle={() => void tick(task)} priority={task.priority} label={t('Complete {title}', { title: task.title })} />
                <p
                  className={cx(
                    'min-w-0 flex-1 truncate text-[13px] leading-snug',
                    task.done ? 'text-slate-400 line-through dark:text-slate-500' : late && 'text-rose-600 dark:text-rose-400',
                  )}
                  title={late ? t('{title} (overdue)', { title: task.title }) : task.title}
                >
                  {task.title}
                </p>
                {size !== 'small' && task.due && (
                  <span className={cx('shrink-0 text-xs tabular-nums', late ? 'text-rose-500' : 'text-slate-400 dark:text-slate-500')}>
                    {relativeDay(task.due, now)}
                    {task.dueTime ? ` ${formatTime(task.dueTime)}` : ''}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {more > 0 && <p className="mt-auto text-xs font-medium text-accent-600 md:hidden dark:text-accent-400">{t('+{n} more', { n: more })}</p>}
      {moreWide > 0 && <p className="mt-auto hidden text-xs font-medium text-accent-600 md:block dark:text-accent-400">{t('+{n} more', { n: moreWide })}</p>}
    </Square>
  )
}

/** Ideas: pinned first, then the newest. */
export function IdeasSquare({ go, size = 'small' }: SquareProps) {
  const ideas = useLiveQuery(() => db.ideas.orderBy('createdAt').reverse().filter((i) => !i.archived).toArray(), [])
  const [phone, wide] = size === 'large' ? [6, 7] : [2, 3]
  const shown = ideas ? [...ideas.filter((i) => i.pinned), ...ideas.filter((i) => !i.pinned)].slice(0, wide) : []
  return (
    <Square section="ideas" go={go} size={size} meta={ideas && ideas.length > 0 ? formatNumber(ideas.length) : undefined}>
      {!ideas ? (
        <SquareLoading />
      ) : shown.length > 0 ? (
        <ul className="-my-1 min-h-0 divide-y divide-slate-100 overflow-hidden dark:divide-slate-800/80">
          {shown.map((idea, i) => (
            <li key={idea.id} className={cx('py-1.5', i >= phone && 'hidden md:block')}>
              <IdeaText text={idea.text} className="line-clamp-2 text-[13px] leading-snug text-slate-700 dark:text-slate-200" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">{t('No ideas yet. Jot one down above.')}</p>
      )}
    </Square>
  )
}
