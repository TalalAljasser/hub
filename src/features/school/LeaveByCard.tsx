import { useLiveQuery } from 'dexie-react-hooks'
import { Footprints, Navigation } from 'lucide-react'
import { Card, Toggle, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { t, tn } from '../../i18n'
import { tx } from '../../i18n/react'
import { db } from '../../db'
import { formatClock, formatTime, toKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useProfile } from '../../lib/profile'
import type { CalEvent, Course, Exam } from '../../types'
import { HintCard } from '../help/Hint'
import { useHint } from '../help/useHelp'
import { directionsUrl, isAppleDevice, isPlace, leaveByOn, untilLabel } from './leave'
import { TRAVEL_CHOICES, useSchoolPrefs } from './prefs'

const NO_EVENTS: CalEvent[] = []

/**
 * Today's "leave by" times for anything with a place: classes, exams and other events.
 * With courses but no rooms or places anywhere yet, a tip saying how to get them.
 */
export function LeaveByCard({ courses, exams, now }: { courses: Course[]; exams: Exam[]; now: Date }) {
  const events = useLiveQuery(() => db.events.toArray(), [])
  const [prefs, setPrefs] = useSchoolPrefs()
  const [profile] = useProfile()
  const [tip, closeTip] = useHint('leave-by')
  const today = toKey(now)
  const nowMs = now.getTime()
  const items = leaveByOn(today, { events: events ?? NO_EVENTS, exams, courses }, prefs.travelMinutes).filter((it) => it.startAt > nowMs)
  if (!items.length) {
    const noPlaces =
      !!events &&
      courses.some((c) => !c.archived) &&
      !courses.some((c) => isPlace(c.room)) &&
      !exams.some((x) => isPlace(x.room)) &&
      !events.some((e) => isPlace(e.location))
    if (!tip || !noPlaces) return null
    return (
      <HintCard icon={<Footprints size={16} strokeWidth={2.25} />} tone="bg-accent-600" title={t('Leave by')} onClose={closeTip}>
        {t('Add a room to a course, class or exam and {app} tells you when to leave, with directions.', { app: APP_NAME })}
      </HintCard>
    )
  }
  const apple = isAppleDevice(navigator.userAgent)

  return (
    <Card
      title={t('Leave by')}
      icon={<Footprints size={16} className="text-accent-500" />}
      action={
        <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          {t('Alerts')}
          <Toggle
            label={t('Leave-by alerts')}
            checked={prefs.leaveBy}
            onChange={(v) => {
              haptic()
              void setPrefs({ leaveBy: v })
            }}
          />
        </label>
      }
    >
      <ul className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
        {items.map((it) => {
          const late = it.leaveAt <= nowMs
          return (
            <li key={`${it.kind}:${it.id}`} className="flex items-center gap-3 py-2.5">
              <div className="w-20 shrink-0">
                <p className={cx('text-lg leading-tight font-bold tabular-nums', late && 'text-rose-600 dark:text-rose-400')}>{formatClock(new Date(it.leaveAt))}</p>
                <p className={cx('text-xs', late ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>
                  {late ? t('Leave now') : untilLabel(it.leaveAt, nowMs)}
                </p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{it.title}</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {formatTime(it.start)} · {it.location} · {tn(it.travel, '{n} min away', '{n} min away')}
                </p>
              </div>
              <a
                href={directionsUrl(it.location, { apple, city: profile.city })}
                target="_blank"
                rel="noreferrer"
                onClick={() => haptic()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Navigation size={13} /> {t('Directions')}
              </a>
            </li>
          )
        })}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        {tx('Usually {time} to get anywhere.', {
          time: (
            <select
              aria-label={t('Usual travel time')}
              className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
              value={prefs.travelMinutes}
              onChange={(e) => void setPrefs({ travelMinutes: Number(e.target.value) })}
            >
              {(TRAVEL_CHOICES.includes(prefs.travelMinutes) ? TRAVEL_CHOICES : [...TRAVEL_CHOICES, prefs.travelMinutes].sort((a, b) => a - b)).map((m) => (
                <option key={m} value={m}>
                  {t('{m} min', { m })}
                </option>
              ))}
            </select>
          ),
        })}
        <span className="w-full text-slate-400 dark:text-slate-500">{t('A course can have its own travel time (edit the course).')}</span>
      </div>
    </Card>
  )
}
