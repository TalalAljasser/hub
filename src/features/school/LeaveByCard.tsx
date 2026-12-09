import { useLiveQuery } from 'dexie-react-hooks'
import { Footprints, Navigation } from 'lucide-react'
import { Card, Toggle, cx } from '../../components/ui'
import { db } from '../../db'
import { formatClock, formatTime, toKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useProfile } from '../../lib/profile'
import type { CalEvent, Course, Exam } from '../../types'
import { directionsUrl, isAppleDevice, leaveByOn, untilLabel } from './leave'
import { TRAVEL_CHOICES, useSchoolPrefs } from './prefs'

const NO_EVENTS: CalEvent[] = []

/** Today's "leave by" times for anything with a place: classes, exams and other events. */
export function LeaveByCard({ courses, exams, now }: { courses: Course[]; exams: Exam[]; now: Date }) {
  const events = useLiveQuery(() => db.events.toArray(), []) ?? NO_EVENTS
  const [prefs, setPrefs] = useSchoolPrefs()
  const [profile] = useProfile()
  const today = toKey(now)
  const nowMs = now.getTime()
  const items = leaveByOn(today, { events, exams, courses }, prefs.travelMinutes).filter((it) => it.startAt > nowMs)
  if (!items.length) return null
  const apple = isAppleDevice(navigator.userAgent)

  return (
    <Card
      title="Leave by"
      icon={<Footprints size={16} className="text-accent-500" />}
      action={
        <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          Alerts
          <Toggle
            label="Leave-by alerts"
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
                  {late ? 'Leave now' : untilLabel(it.leaveAt, nowMs)}
                </p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{it.title}</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {formatTime(it.start)} · {it.location} · {it.travel} min away
                </p>
              </div>
              <a
                href={directionsUrl(it.location, { apple, city: profile.city })}
                target="_blank"
                rel="noreferrer"
                onClick={() => haptic()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Navigation size={13} /> Directions
              </a>
            </li>
          )
        })}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>Usually</span>
        <select
          aria-label="Usual travel time"
          className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
          value={prefs.travelMinutes}
          onChange={(e) => void setPrefs({ travelMinutes: Number(e.target.value) })}
        >
          {(TRAVEL_CHOICES.includes(prefs.travelMinutes) ? TRAVEL_CHOICES : [...TRAVEL_CHOICES, prefs.travelMinutes].sort((a, b) => a - b)).map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </select>
        <span>to get anywhere.</span>
        <span className="w-full text-slate-400 dark:text-slate-500">A course can have its own travel time (edit the course).</span>
      </div>
    </Card>
  )
}
