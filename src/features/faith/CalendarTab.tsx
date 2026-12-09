import { format } from 'date-fns'
import { Bell, CalendarDays, Check, Sun } from 'lucide-react'
import { useMemo } from 'react'
import { Card, Chip, Field, cx } from '../../components/ui'
import { fromKey, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useNow } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { countdownDays, hijriLabel, hijriOf, sunnahFasts, upcomingIslamicDates, type IslamicDate } from './calendar'
import { DEFAULT_FAITH_REMINDERS, FAITH_REMINDERS_KEY, type FaithReminderPrefs } from './faithReminders'
import { ReminderNote, ToggleLine } from './ReminderNote'
import { removeFast, setFast, useFasts } from './store'

const day = (key: string) => format(fromKey(key), 'EEE d MMM yyyy')

/** Islamic dates coming up and sunnah fasts, with countdowns and optional reminders. */
export function CalendarTab() {
  const now = useNow(60_000)
  const today = todayKey(now)
  // Worked out once a day: it walks a year of dates.
  const dates = useMemo(() => upcomingIslamicDates(fromKey(today)), [today])
  const fasts = useMemo(() => sunnahFasts(fromKey(today), 21), [today])
  const h = hijriOf(now)

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card overflow-hidden md:col-span-2">
        <div className="bg-gradient-to-br from-violet-500 to-violet-700 px-5 py-5 text-white">
          <p className="text-xs font-semibold tracking-wide text-white/75 uppercase">Today</p>
          <p className="mt-1 text-2xl font-bold">{h ? hijriLabel(h) : 'Hijri calendar not available'}</p>
          <p className="text-sm text-white/80">{format(now, 'EEEE d MMMM yyyy')}</p>
          <p className="mt-3 text-xs text-white/70">Umm al-Qura calendar. Moon sighting where you live can move a date by a day.</p>
        </div>
      </section>

      <Card title="Coming up" icon={<CalendarDays size={16} className="text-violet-500" />} className="md:col-span-2">
        {dates.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">This device can’t work out Hijri dates.</p>
        ) : (
          <ul className="-mx-1 divide-y divide-slate-100 dark:divide-slate-800">
            {dates.map((d) => (
              <DateRow key={`${d.id}-${d.date}`} d={d} today={today} now={now} />
            ))}
          </ul>
        )}
      </Card>

      <FastsCard fasts={fasts} today={today} now={now} />
      <RemindersCard />
    </div>
  )
}

function DateRow({ d, today, now }: { d: IslamicDate; today: string; now: Date }) {
  const ongoing = d.date <= today && (d.end ?? d.date) >= today
  const nth = ongoing && d.end ? Math.round((fromKey(today).getTime() - fromKey(d.date).getTime()) / 86_400_000) + 1 : 0
  return (
    <li className="flex items-start gap-3 px-1 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{d.name}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {day(d.date)}
          {d.end && ` – ${format(fromKey(d.end), 'd MMM')}`} · {hijriLabel(d.hijri)}
        </p>
        <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">{d.note}</p>
      </div>
      <Chip
        className={cx(
          'shrink-0',
          ongoing ? 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
        )}
      >
        {ongoing ? (nth ? `Day ${nth}` : 'Today') : countdownDays(d.date, now)}
      </Chip>
    </li>
  )
}

function FastsCard({ fasts, today, now }: { fasts: ReturnType<typeof sunnahFasts>; today: string; now: Date }) {
  const logged = useFasts()
  const fasted = new Set(logged.map((f) => f.date))
  return (
    <Card title="Sunnah fasts" icon={<Sun size={16} className="text-amber-500" />}>
      {fasts.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">None in the next three weeks (Ramadan, or the days after Eid).</p>
      ) : (
        <ul className="-mx-1 space-y-0.5">
          {fasts.slice(0, 8).map((f) => {
            const isToday = f.date === today
            const done = fasted.has(f.date)
            return (
              <li key={f.date} className={cx('flex items-center gap-3 rounded-lg px-2 py-1.5', isToday && 'bg-amber-50 dark:bg-amber-500/10')}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{f.label}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {format(fromKey(f.date), 'EEE d MMM')} · {countdownDays(f.date, now)}
                  </p>
                </div>
                {isToday && (
                  <button
                    type="button"
                    onClick={() => {
                      haptic(done ? 'light' : 'success')
                      void (done ? removeFast(f.date) : setFast(f.date, 'voluntary'))
                    }}
                    aria-pressed={done}
                    className={cx(
                      'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition',
                      done ? 'bg-emerald-500 text-white' : 'bg-white text-amber-800 ring-1 ring-amber-200 dark:bg-slate-900 dark:text-amber-300 dark:ring-amber-500/30',
                    )}
                  >
                    <Check size={13} /> {done ? 'Fasting' : 'I’m fasting'}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Mondays and Thursdays, and the white days (13th–15th) of each Hijri month.</p>
    </Card>
  )
}

function RemindersCard() {
  const [prefs, update] = usePref<FaithReminderPrefs>(FAITH_REMINDERS_KEY, DEFAULT_FAITH_REMINDERS)
  return (
    <Card title="Reminders" icon={<Bell size={16} className="text-rose-500" />}>
      <div className="space-y-3">
        <ToggleLine title="Sunnah fasts" desc="The evening before each one" checked={prefs.fasts} onChange={(v) => void update({ fasts: v })} />
        <ToggleLine title="Islamic dates" desc="The evening before Ramadan, Eid and the rest" checked={prefs.dates} onChange={(v) => void update({ dates: v })} />
        <Field label="Evening reminders at">
          <input
            type="time"
            className="field"
            value={prefs.evening}
            disabled={!prefs.fasts && !prefs.dates}
            onChange={(e) => e.target.value && void update({ evening: e.target.value })}
          />
        </Field>
        <ReminderNote />
      </div>
    </Card>
  )
}
