import { ChevronDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CheckCircle, Skeleton, cx } from '../../components/ui'
import { t } from '../../i18n'
import { DOT } from '../../lib/colors'
import { formatClock } from '../../lib/dates'
import type { Go } from '../../lib/hooks'
import type { Task } from '../../types'
import { useDayData, usePrayersOn } from './dayData'
import { tickTask } from './taskActions'
import { buildTimeline, pastCount, type TimelineItem } from './timeline'
import { defaultFmt, lengthWords, minToHhmm } from './time'

/**
 * One day on a single line: prayers (when faith features are on), events, classes,
 * calendar-link events, timed tasks, exams, free gaps and a "now" marker. Reusable:
 * pass any day. On the hub, `collapsePast` folds away what's already happened today.
 */
export function DayTimeline({ day, now, go, collapsePast = false }: { day: string; now: Date; go: Go; collapsePast?: boolean }) {
  const data = useDayData(day)
  const prayers = usePrayersOn(day)
  const [showPast, setShowPast] = useState(false)
  const minute = Math.floor(now.getTime() / 60_000)

  const timeline = useMemo(
    () =>
      data
        ? buildTimeline({ day, now: new Date(minute * 60_000), events: data.events, tasks: data.dueOn, exams: data.exams, prayers: prayers ?? undefined, rooms: data.rooms })
        : null,
    [data, prayers, day, minute],
  )

  if (!timeline || !data) {
    return (
      <div className="space-y-3 py-1" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-3 w-10" />
            <span className="skeleton h-2.5 w-2.5 shrink-0 rounded-full" />
            <Skeleton className={cx('h-3', i % 2 ? 'w-1/3' : 'w-1/2')} />
          </div>
        ))}
      </div>
    )
  }

  const real = timeline.items.filter((i) => i.kind !== 'free' && i.kind !== 'now')
  const tasks = new Map(data.dueOn.map((t) => [t.id, t]))
  const folded = collapsePast && timeline.isToday && !showPast ? pastCount(timeline) : 0
  const items = folded ? timeline.items.filter((i) => !i.past) : timeline.items

  const open = (it: TimelineItem) => {
    if (it.kind === 'event') go('calendar', { d: day })
    else if (it.kind === 'exam') go('school', { tab: 'exams' })
    else if (it.kind === 'prayer') go('prayer')
    else if (it.kind === 'task') go('tasks')
  }

  return (
    <div>
      {timeline.allDay.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {timeline.allDay.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => open(a)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 transition active:scale-95 dark:bg-slate-800 dark:text-slate-200"
            >
              <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', a.color ? DOT[a.color] : 'bg-slate-400')} />
              <span className="truncate">{a.title}</span>
              <span className="shrink-0 text-slate-400">{t('all day')}</span>
            </button>
          ))}
        </div>
      )}

      {real.length === 0 && timeline.allDay.length === 0 ? (
        <p className="py-2 text-sm text-slate-500 dark:text-slate-400">
          {timeline.isToday
            ? t('Nothing planned today. Events, classes and tasks with a time show up here.')
            : t('Nothing planned that day. Events, classes and tasks with a time show up here.')}
        </p>
      ) : (
        <>
          {folded > 0 && (
            <button
              type="button"
              onClick={() => setShowPast(true)}
              className="tap-target relative mb-1 ms-12 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 active:scale-95 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <ChevronDown size={13} /> {t('Earlier today ({count})', { count: folded })}
            </button>
          )}
          <ol className="relative">
            <span aria-hidden className="absolute top-3 bottom-3 start-[calc(3.5rem+4.5px)] w-px bg-slate-200 dark:bg-slate-800" />
            {items.map((it) => (
              <Row key={it.id} it={it} task={it.refId ? tasks.get(it.refId) : undefined} onOpen={() => open(it)} now={now} />
            ))}
          </ol>
        </>
      )}
    </div>
  )
}

function Row({ it, task, onOpen, now }: { it: TimelineItem; task?: Task; onOpen: () => void; now: Date }) {
  const time = defaultFmt(minToHhmm(it.start))
  if (it.kind === 'now') {
    return (
      <li className="relative flex items-center gap-3 py-1" aria-label={t('Now, {time}', { time: formatClock(now) })}>
        <span className="w-14 shrink-0 text-end text-xs whitespace-nowrap font-semibold text-accent-600 tabular-nums dark:text-accent-400">{t('Now')}</span>
        <span className="relative z-10 flex h-2.5 w-2.5 shrink-0 items-center justify-center">
          <span className="absolute h-2.5 w-2.5 animate-ping rounded-full bg-accent-500/40 motion-reduce:animate-none" />
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent-500 ring-4 ring-white dark:ring-slate-900" />
        </span>
        <span className="h-px flex-1 bg-accent-500/40" />
      </li>
    )
  }
  if (it.kind === 'free') {
    const len = (it.end ?? it.start) - it.start
    return (
      <li className="relative flex items-center gap-3 py-1">
        <span className="w-14 shrink-0 text-end text-xs whitespace-nowrap text-slate-400 tabular-nums dark:text-slate-500">{it.live ? '' : time}</span>
        <span className="relative z-10 h-2.5 w-2.5 shrink-0 rounded-full border-2 border-dashed border-emerald-400 bg-white dark:bg-slate-900" />
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-emerald-700 dark:text-emerald-400">
          {it.title} · {lengthWords(len)}
          {it.live && it.end !== undefined && <span className="font-normal text-slate-500 dark:text-slate-400"> · {t('until {time}', { time: defaultFmt(minToHhmm(it.end)) })}</span>}
        </span>
      </li>
    )
  }

  const sub =
    it.kind === 'event'
      ? [it.live ? t('Now · until {time}', { time: defaultFmt(minToHhmm(it.until ?? it.end!)) }) : it.end !== undefined ? t('until {time}', { time: defaultFmt(minToHhmm(it.until ?? it.end)) }) : '', it.place].filter(Boolean).join(' · ')
      : it.kind === 'exam'
        ? it.place
        : ''
  return (
    <li className={cx('animate-enter relative flex items-start gap-3 py-1.5', it.past && 'opacity-55')}>
      <span className={cx('w-14 shrink-0 pt-px text-end text-xs whitespace-nowrap tabular-nums', it.live ? 'font-semibold text-accent-600 dark:text-accent-400' : 'text-slate-500 dark:text-slate-400')}>{time}</span>
      <span
        className={cx(
          'relative z-10 mt-[5px] h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-white dark:ring-slate-900',
          it.kind === 'prayer' ? 'border-2 border-violet-500 bg-white dark:bg-slate-900' : it.kind === 'task' ? 'bg-slate-300 dark:bg-slate-600' : it.color ? DOT[it.color] : 'bg-slate-400',
        )}
      />
      {it.kind === 'task' && task ? (
        <span className="flex min-w-0 flex-1 items-start gap-2">
          <CheckCircle checked={!!task.done} onToggle={() => void tickTask(task)} priority={task.priority} label={task.done ? t('Reopen {title}', { title: task.title }) : t('Complete {title}', { title: task.title })} />
          <button type="button" onClick={onOpen} className="-my-1.5 min-w-0 flex-1 py-1.5 text-start">
            <span className={cx('block truncate text-sm leading-snug', task.done && 'text-slate-400 line-through dark:text-slate-500')}>{it.title}</span>
          </button>
        </span>
      ) : (
        <button type="button" onClick={onOpen} className="-my-1.5 min-w-0 flex-1 rounded-md py-1.5 text-start transition active:opacity-70">
          <span className={cx('block truncate text-sm leading-snug', it.kind === 'prayer' ? 'font-medium text-violet-700 dark:text-violet-300' : 'font-medium', it.live && 'font-semibold')}>
            {it.title}
          </span>
          {sub && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{sub}</span>}
        </button>
      )}
    </li>
  )
}
