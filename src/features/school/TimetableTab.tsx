import { addDays, startOfWeek } from 'date-fns'
import { ChevronDown, GraduationCap, MapPin, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Card, Empty, cx } from '../../components/ui'
import { eventTimeLabel } from '../../components/events'
import { formatDateFns, t, tn } from '../../i18n'
import { DOT, SOFT, asColor } from '../../lib/colors'
import { eventsOn, formatDate, formatTime, fromKey, relativeDay, toKey, weekStart as firstDayOfWeek } from '../../lib/dates'
import type { CalEvent, ColorName, Course } from '../../types'
import { isOver, nowAndNext, sessionSummary, type ClassSlot } from './schedule'

type SlotStatus = 'now' | 'next' | 'over' | undefined

/** The coloured bar on a class's leading edge (the left, or the right in Arabic). */
const BAR_START: Record<ColorName, string> = {
  teal: 'border-s-teal-500',
  sky: 'border-s-sky-500',
  violet: 'border-s-violet-500',
  rose: 'border-s-rose-500',
  amber: 'border-s-amber-500',
  lime: 'border-s-lime-500',
  slate: 'border-s-slate-400',
}

export function TimetableTab({
  courses,
  classEvents,
  now,
  onEditCourse,
}: {
  courses: Course[]
  classEvents: CalEvent[]
  now: Date
  onEditCourse: (c: Course | 'new') => void
}) {
  const [showArchived, setShowArchived] = useState(false)
  const active = courses.filter((c) => !c.archived)
  const archived = courses.filter((c) => c.archived)
  const byId = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses])
  const today = toKey(now)

  if (courses.length === 0) {
    return (
      <div className="card">
        <Empty icon={<GraduationCap size={40} />} title={t('Add your courses')}>
          {t('Add each course with its class times. Your classes then show up here, in your calendar and in your reminders.')}
        </Empty>
        <div className="-mt-4 flex justify-center pb-8">
          <Button variant="primary" onClick={() => onEditCourse('new')}>
            <Plus size={16} /> {t('Add course')}
          </Button>
        </div>
      </div>
    )
  }

  const { current, next } = nowAndNext(classEvents, now)
  const statusOf = (ev: CalEvent, key: string): SlotStatus => {
    if (current && current.ev.id === ev.id && current.key === key) return 'now'
    if (next && next.ev.id === ev.id && next.key === key) return 'next'
    return isOver(ev, key, now) ? 'over' : undefined
  }
  const timed = (key: string) => eventsOn(classEvents, key).filter((e) => e.start)

  // Phone: the next seven days, from today, skipping days without classes.
  const coming = Array.from({ length: 7 }, (_, i) => toKey(addDays(now, i)))
    .map((key) => ({ key, events: timed(key) }))
    .filter((d) => d.events.length > 0)

  // Laptop: this week, Sunday to Saturday.
  const weekStart = startOfWeek(now, { weekStartsOn: firstDayOfWeek() })
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i)
    const key = toKey(d)
    return { d, key, events: timed(key) }
  })

  const open = (ev: CalEvent) => {
    const c = ev.courseId ? byId.get(ev.courseId) : undefined
    if (c) onEditCourse(c)
  }

  return (
    <div className="space-y-4">
      <Card title={t('This week')} action={current || next ? <UpNext slot={current ?? next!} live={!!current} byId={byId} now={now} /> : undefined}>
        {classEvents.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('No class times yet. Open a course below to add when it meets.')}
          </p>
        ) : (
          <>
            {/* Phone: days as sections */}
            <div className="md:hidden">
              {coming.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">{t('No classes in the next 7 days.')}</p>
              ) : (
                <div className="space-y-4">
                  {coming.map(({ key, events }) => (
                    <section key={key}>
                      <h3
                        className={cx(
                          'mb-1.5 px-1 text-xs font-semibold tracking-wide uppercase',
                          key === today ? 'text-accent-600 dark:text-accent-400' : 'text-slate-400 dark:text-slate-500',
                        )}
                      >
                        {relativeDay(key, now)}
                        {key !== today && <span className="ms-1.5 font-medium normal-case">{formatDate(fromKey(key), { day: 'numeric', month: 'short' })}</span>}
                      </h3>
                      <ul className="space-y-1.5">
                        {events.map((ev) => (
                          <ClassRow key={ev.id} ev={ev} course={ev.courseId ? byId.get(ev.courseId) : undefined} status={statusOf(ev, key)} onOpen={open} />
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>

            {/* Laptop: a week grid */}
            <div className="hidden grid-cols-7 gap-1.5 md:grid">
              {week.map(({ d, key, events }) => (
                <div key={key} className={cx('min-w-0 rounded-xl p-1.5', key === today ? 'bg-accent-50/70 dark:bg-accent-500/10' : 'bg-slate-50 dark:bg-slate-800/40')}>
                  <div className="mb-1.5 flex items-baseline justify-between px-0.5">
                    <span
                      className={cx(
                        'text-xs font-semibold tracking-wide uppercase',
                        key === today ? 'text-accent-700 dark:text-accent-300' : 'text-slate-400 dark:text-slate-500',
                      )}
                    >
                      {formatDateFns(d, 'EEE')}
                    </span>
                    <span
                      className={cx(
                        'flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums',
                        key === today ? 'bg-accent-600 text-white' : 'text-slate-500 dark:text-slate-400',
                      )}
                    >
                      {formatDateFns(d, 'd')}
                    </span>
                  </div>
                  <ul className="space-y-1">
                    {events.map((ev) => (
                      <ClassCell key={ev.id} ev={ev} course={ev.courseId ? byId.get(ev.courseId) : undefined} status={statusOf(ev, key)} onOpen={open} />
                    ))}
                  </ul>
                  {events.length === 0 && <p className="py-3 text-center text-xs text-slate-300 dark:text-slate-600">—</p>}
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      <Card
        title={t('Courses')}
        action={
          <Button size="sm" variant="primary" onClick={() => onEditCourse('new')}>
            <Plus size={14} /> {t('Add course')}
          </Button>
        }
      >
        {active.length === 0 ? (
          <p className="py-3 text-center text-sm text-slate-500 dark:text-slate-400">{t('No current courses. Add one for this term.')}</p>
        ) : (
          <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
            {active.map((c) => (
              <CourseRow key={c.id} course={c} events={classEvents.filter((e) => e.courseId === c.id)} onOpen={() => onEditCourse(c)} />
            ))}
          </ul>
        )}
        {archived.length > 0 && (
          <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              aria-expanded={showArchived}
              className="flex w-full items-center gap-1 px-0 py-1 text-xs font-semibold tracking-wide text-slate-400 uppercase hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
            >
              <ChevronDown size={14} className={cx('transition', !showArchived && '-rotate-90 rtl:rotate-90')} />
              {t('Archived ({count})', { count: archived.length })}
            </button>
            {showArchived && (
              <ul className="-mx-2 opacity-70">
                {archived.map((c) => (
                  <CourseRow key={c.id} course={c} events={[]} onOpen={() => onEditCourse(c)} />
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>
    </div>
  )
}

function UpNext({ slot, live, byId, now }: { slot: ClassSlot; live: boolean; byId: Map<string, Course>; now: Date }) {
  const name = (slot.ev.courseId && byId.get(slot.ev.courseId)?.name) || slot.ev.title
  const when = live
    ? t('until {time}', { time: formatTime(slot.ev.end!) })
    : `${slot.key === toKey(now) ? '' : `${relativeDay(slot.key, now)} `}${formatTime(slot.ev.start!)}`
  return (
    <span className="min-w-0 truncate text-xs text-slate-500 dark:text-slate-400">
      <span className={cx('font-semibold', live ? 'text-accent-600 dark:text-accent-400' : 'text-slate-600 dark:text-slate-300')}>
        {live ? t('Now') : t('Next')}:
      </span>{' '}
      {name} · {when}
    </span>
  )
}

function Badge({ status }: { status: SlotStatus }) {
  if (status !== 'now' && status !== 'next') return null
  return (
    <span
      className={cx(
        'rounded px-1 text-xs font-bold tracking-wide uppercase',
        status === 'now' ? 'bg-accent-600 text-white' : 'bg-white/80 text-slate-700 dark:bg-black/25 dark:text-slate-100',
      )}
    >
      {status === 'now' ? t('Now') : t('Next')}
    </span>
  )
}

function ClassRow({ ev, course, status, onOpen }: { ev: CalEvent; course?: Course; status: SlotStatus; onOpen: (ev: CalEvent) => void }) {
  const c = asColor(course?.color ?? ev.color)
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(ev)}
        className={cx(
          'flex w-full items-start gap-3 rounded-lg border-s-4 px-3 py-2 text-start transition hover:brightness-[0.97]',
          SOFT[c],
          BAR_START[c],
          status === 'over' && 'opacity-50',
          status === 'now' && 'ring-2 ring-accent-500',
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2">
            <span className="truncate font-medium">{course?.name ?? ev.title}</span>
            <Badge status={status} />
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs opacity-80">
            {eventTimeLabel(ev)}
            {course?.code && <span>{course.code}</span>}
            {ev.location && (
              <span className="inline-flex items-center gap-0.5 truncate">
                <MapPin size={11} /> {ev.location}
              </span>
            )}
          </p>
        </div>
      </button>
    </li>
  )
}

function ClassCell({ ev, course, status, onOpen }: { ev: CalEvent; course?: Course; status: SlotStatus; onOpen: (ev: CalEvent) => void }) {
  const c = asColor(course?.color ?? ev.color)
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(ev)}
        title={`${course?.name ?? ev.title} · ${eventTimeLabel(ev)}${ev.location ? ` · ${ev.location}` : ''}`}
        className={cx(
          'block w-full rounded-md border-s-[3px] px-1.5 py-1 text-start transition hover:brightness-[0.97]',
          SOFT[c],
          BAR_START[c],
          status === 'over' && 'opacity-50',
          status === 'now' && 'ring-2 ring-accent-500',
          status === 'next' && 'ring-1 ring-slate-400 dark:ring-slate-500',
        )}
      >
        <span className="flex items-center justify-between gap-1 text-xs font-medium tabular-nums opacity-80">
          {formatTime(ev.start!)}
          <Badge status={status} />
        </span>
        <span className="line-clamp-2 text-xs leading-snug font-semibold">{course?.name ?? ev.title}</span>
        {ev.location && <span className="block truncate text-xs opacity-75">{ev.location}</span>}
      </button>
    </li>
  )
}

function CourseRow({ course, events, onOpen }: { course: Course; events: CalEvent[]; onOpen: () => void }) {
  const when = sessionSummary(events)
  const details = [course.credits ? tn(course.credits, '{n} credit', '{n} credits') : '', course.room, course.teacher].filter(Boolean)
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-start transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
        <span className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', DOT[asColor(course.color)])} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="truncate font-medium">{course.name}</span>
            {course.code && <span className="shrink-0 text-xs text-slate-400 dark:text-slate-500">{course.code}</span>}
          </span>
          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
            {course.archived ? t('Archived') : when || t('No class times yet')}
          </span>
          {details.length > 0 && <span className="block truncate text-xs text-slate-400 dark:text-slate-500">{details.join(' · ')}</span>}
        </span>
      </button>
    </li>
  )
}
