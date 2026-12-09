import { BedDouble, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Card, Field, Segmented, Toggle, cx } from '../../components/ui'
import { formatClock, formatTime } from '../../lib/dates'
import { useNow, useSetting, type Go } from '../../lib/hooks'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from '../../lib/prayer'
import { DEFAULT_REMINDER_PREFS, usePref, type ReminderPrefs } from '../../lib/prefs'
import { useProfile } from '../../lib/profile'
import { useWhoop } from '../../lib/whoop'
import { haptic } from '../../lib/haptics'
import { windDownTime } from './recovery'
import { DEFAULT_SLEEP_PREFS, SLEEP_PREFS_ID, currentNight, hoursLabel, sleepNeed, wakeLabel, windDownMode, type SleepPrefs } from './sleep'

const LEADS = [
  { value: '0', label: 'At bedtime' },
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
  { value: '60', label: '1 hour' },
]

type Mode = 'off' | 'fixed' | 'smart'

const MODES: { value: Mode; label: string }[] = [
  { value: 'smart', label: 'Smart' },
  { value: 'fixed', label: 'Set time' },
  { value: 'off', label: 'Off' },
]

function useSleepPrefs() {
  return usePref<SleepPrefs>(SLEEP_PREFS_ID, DEFAULT_SLEEP_PREFS)
}

/** Tonight's bedtime: your sleep need before Fajr (or your wake time), and the wind-down reminder. */
export function SleepCard({ go, bedEarlier = 0 }: { go: Go; bedEarlier?: number }) {
  const now = useNow(60_000)
  const [profile] = useProfile()
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const [reminders, setReminders] = usePref<ReminderPrefs>('reminders', DEFAULT_REMINDER_PREFS)
  const [sleep, setSleep] = useSleepPrefs()
  const { data: whoop } = useWhoop(profile.whoop)
  const [adjust, setAdjust] = useState(false)

  const need = sleepNeed(sleep, profile.whoop ? whoop.sleep?.needHours : undefined)
  const fajr = profile.faith === 'islam'
  const plan = currentNight(now, { needHours: need.hours, lead: reminders.bedtimeLead, fajr, prayer, wakeTime: sleep.wake })
  const mode = windDownMode(reminders.bedtime, sleep.smart)
  const past = now >= plan.bedtime
  const earlier = bedEarlier > 0 && !past ? new Date(plan.bedtime.getTime() - bedEarlier * 60_000) : null

  function setMode(m: Mode) {
    haptic()
    if (m === 'smart') {
      void setReminders({ bedtime: '' })
      void setSleep({ smart: true })
    } else if (m === 'fixed') {
      void setReminders({ bedtime: reminders.bedtime || formatClock24(plan.bedtime) })
      void setSleep({ smart: false })
    } else {
      void setReminders({ bedtime: '' })
      void setSleep({ smart: false })
    }
  }

  return (
    <Card title="Bedtime" icon={<BedDouble size={16} className="text-violet-500" />}>
      <div className="flex items-baseline gap-2">
        <p className="text-3xl leading-tight font-bold tabular-nums">{formatClock(plan.bedtime)}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">{past ? 'was bedtime' : 'bed tonight'}</p>
      </div>
      <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
        {plan.shortBy
          ? `That gives you ${hoursLabel(plan.sleepHours)} before ${wakeLabel(plan)}, ${hoursLabel(plan.shortBy / 60)} less than you need. A nap later helps.`
          : `${hoursLabel(plan.needHours)} of sleep before ${wakeLabel(plan)}.`}
        {!past && mode !== 'fixed' && reminders.bedtimeLead > 0 && ` Wind down at ${formatClock(plan.windDown)}.`}
      </p>
      {earlier && (
        <p className="mt-1 text-sm text-violet-600 dark:text-violet-400">
          Tonight, try bed by {formatClock(earlier)} ({bedEarlier} min earlier) to catch up on last night.
        </p>
      )}
      {fajr && !hasLocation(prayer) && (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Add your location in{' '}
          <button type="button" onClick={() => go('settings', { focus: 'location' })} className="font-medium text-accent-600 hover:underline dark:text-accent-400">
            Settings → Location
          </button>{' '}
          to plan bed around Fajr.
        </p>
      )}

      <div className="mt-4 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium">Wind-down reminder</span>
          <Segmented value={mode} onChange={setMode} options={MODES} />
        </div>
        {mode === 'fixed' && (
          <div className="w-36">
            <Field label="Bedtime">
              <input type="time" className="field" value={reminders.bedtime} onChange={(e) => e.target.value && void setReminders({ bedtime: e.target.value })} />
            </Field>
          </div>
        )}
        {mode !== 'off' && (
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Remind me</span>
            <Segmented value={String(reminders.bedtimeLead)} onChange={(v) => void setReminders({ bedtimeLead: Number(v) })} options={LEADS} />
          </div>
        )}
        <p className="text-xs text-slate-400 dark:text-slate-500">
          {mode === 'smart' && 'Moves with your sleep need and Fajr each night. '}
          {mode === 'fixed' && `Every night at ${formatTime(windDownTime(reminders.bedtime, reminders.bedtimeLead))}. `}
          {mode === 'off' ? 'No reminder.' : 'Needs reminders on in '}
          {mode !== 'off' && (
            <button type="button" onClick={() => go('settings', { focus: 'reminders' })} className="font-medium text-accent-600 hover:underline dark:text-accent-400">
              Settings
            </button>
          )}
          {mode !== 'off' && '.'}
        </p>
        <button
          type="button"
          onClick={() => setAdjust((a) => !a)}
          className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          aria-expanded={adjust}
        >
          <ChevronDown size={14} className={cx('transition', adjust && 'rotate-180')} />
          {need.from === 'whoop' ? `Whoop says you need ${hoursLabel(need.hours)}` : `You need ${hoursLabel(need.hours)}`}
          {plan.wakeFor === 'wake' && `, up at ${formatTime(sleep.wake)}`}
        </button>
        {adjust && <SleepAdjust />}
      </div>
    </Card>
  )
}

const formatClock24 = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

const NEEDS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]

/** Sleep need and wake time (also in Settings). */
export function SleepAdjust() {
  const [profile] = useProfile()
  const [sleep, setSleep] = useSleepPrefs()
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Sleep I need">
          <select className="field" value={String(sleep.needHours)} onChange={(e) => void setSleep({ needHours: Number(e.target.value) })}>
            {[...new Set([...NEEDS, sleep.needHours])]
              .sort((a, b) => a - b)
              .map((h) => (
                <option key={h} value={String(h)}>
                  {hoursLabel(h)}
                </option>
              ))}
          </select>
        </Field>
        <Field label={profile.faith === 'islam' ? 'Up at (no Fajr time)' : 'I get up at'}>
          <input type="time" className="field" value={sleep.wake} onChange={(e) => e.target.value && void setSleep({ wake: e.target.value })} />
        </Field>
      </div>
      {profile.whoop && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-slate-600 dark:text-slate-300">Use Whoop’s sleep need when there is one</span>
          <Toggle checked={sleep.useWhoop} onChange={(v) => void setSleep({ useWhoop: v })} label="Use Whoop’s sleep need" />
        </div>
      )}
      {profile.faith === 'islam' && (
        <p className="text-xs text-slate-400 dark:text-slate-500">With a prayer location set, bedtime is planned so you wake for Fajr. The time above is used otherwise.</p>
      )}
    </div>
  )
}
