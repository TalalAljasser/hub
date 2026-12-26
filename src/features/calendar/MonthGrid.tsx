import { useMemo } from 'react'
import { cx } from '../../components/ui'
import { LOCALE, t, tn } from '../../i18n'
import { DOT, asColor } from '../../lib/colors'
import { formatTime, fromKey } from '../../lib/dates'
import type { CalEvent, Task } from '../../types'
import { SOLID } from './colors'
import { occurrences, segmentsOn } from './expand'

const longFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })
const shortDayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short' })
const narrowDayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'narrow' })
const dayNumFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric' })

/**
 * The month as a grid of days: dots on a phone, event names on a laptop. Events over several
 * days show on each. The grid follows the line, so in Arabic the week starts at the right.
 */
export function MonthGrid({
  days,
  month,
  events,
  tasks,
  selected,
  today,
  onSelect,
  onOpenDay,
}: {
  days: string[]
  /** yyyy-MM of the month shown (days outside it are dimmed) */
  month: string
  events: CalEvent[]
  tasks: Task[]
  selected: string
  today: string
  onSelect: (day: string) => void
  /** Double-click: open the day */
  onOpenDay: (day: string) => void
}) {
  const first = days[0]
  const last = days[days.length - 1]
  const byDay = useMemo(() => {
    const occ = occurrences(events, first, last)
    return new Map(days.map((d) => [d, { segs: segmentsOn(occ, d), tasks: tasks.filter((t) => t.due === d).length }]))
  }, [events, tasks, days, first, last])

  return (
    <div>
      <div className="grid grid-cols-7 text-center text-xs font-semibold tracking-wide text-slate-400 uppercase">
        {days.slice(0, 7).map((d) => (
          <div key={d} className="pb-2">
            <span className="md:hidden">{narrowDayFmt.format(fromKey(d))}</span>
            <span className="hidden md:inline">{shortDayFmt.format(fromKey(d))}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl bg-slate-200 dark:bg-slate-800">
        {days.map((k) => {
          const info = byDay.get(k)!
          const inMonth = k.startsWith(month)
          const isSel = k === selected
          const n = info.segs.length
          return (
            <button
              key={k}
              type="button"
              aria-label={[longFmt.format(fromKey(k)), n ? tn(n, '{n} event', '{n} events') : '', info.tasks ? tn(info.tasks, '{n} task', '{n} tasks') : ''].filter(Boolean).join(t(', '))}
              aria-pressed={isSel}
              onClick={() => onSelect(k)}
              onDoubleClick={() => onOpenDay(k)}
              className={cx(
                'flex min-h-14 min-w-0 flex-col items-stretch p-1 text-start transition md:min-h-24',
                inMonth ? 'bg-white dark:bg-slate-900' : 'bg-slate-50 text-slate-400 dark:bg-slate-900/50 dark:text-slate-600',
                isSel && 'ring-2 ring-accent-500 ring-inset',
              )}
            >
              <span
                className={cx(
                  'mx-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium md:mx-0',
                  k === today && 'bg-accent-600 text-white',
                )}
              >
                {dayNumFmt.format(fromKey(k))}
              </span>
              {/* Phone: dots. Laptop: names. */}
              <span className="mt-1 flex justify-center gap-0.5 md:hidden">
                {info.segs.slice(0, 3).map((s) => (
                  <span key={s.occ.key} className={cx('h-1.5 w-1.5 shrink-0 rounded-full', DOT[asColor(s.occ.ev.color)])} />
                ))}
                {info.tasks > 0 && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />}
              </span>
              <span className="mt-1 hidden min-w-0 flex-col gap-0.5 md:flex">
                {info.segs.slice(0, 3).map((s) => {
                  const ev = s.occ.ev
                  const c = asColor(ev.color)
                  return s.allDay ? (
                    <span
                      key={s.occ.key}
                      className={cx('truncate rounded px-1 text-xs leading-4 font-medium', SOLID[c], s.fromPrev && 'rounded-s-none', s.toNext && 'rounded-e-none')}
                    >
                      {ev.title}
                    </span>
                  ) : (
                    <span
                      key={s.occ.key}
                      title={!s.fromPrev && ev.start ? `${formatTime(ev.start)} ${ev.title}` : ev.title}
                      className="flex min-w-0 items-center gap-1 text-xs leading-tight text-slate-700 dark:text-slate-200"
                    >
                      <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', DOT[c])} />
                      <span className="truncate">{ev.title}</span>
                      {!s.fromPrev && ev.start && <span className="hidden shrink-0 text-slate-400 tabular-nums xl:inline">{formatTime(ev.start)}</span>}
                    </span>
                  )
                })}
                {n > 3 && <span className="text-xs text-slate-400">{t('+{count} more', { count: n - 3 })}</span>}
                {info.tasks > 0 && <span className="text-xs text-slate-400">{tn(info.tasks, '{n} task', '{n} tasks')}</span>}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
