import { BedDouble, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Card, Field, Segmented, Toggle, cx } from '../../components/ui'
import { msg, t, tn } from '../../i18n'
import { tx } from '../../i18n/react'
import { formatClock, formatTime } from '../../lib/dates'
import { useNow, useSetting, type Go } from '../../lib/hooks'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from '../../lib/prayer'
import { DEFAULT_REMINDER_PREFS, usePref, type ReminderPrefs } from '../../lib/prefs'
import { useProfile } from '../../lib/profile'
import { useWhoop } from '../../lib/whoop'
import { haptic } from '../../lib/haptics'
import { windDownTime } from './recovery'
import { DEFAULT_SLEEP_PREFS, SLEEP_PREFS_ID, currentNight, hoursLabel, sleepNeed, wakeLabel, windDownMode, type SleepPrefs } from './sleep'

/** Minutes before bedtime for the reminder. */
const LEADS = [0, 15, 30, 60]

const leadLabel = (m: number) => (m === 0 ? t('At bedtime') : m === 60 ? t('1 hour') : tn(m, '{n} min', '{n} min'))

type Mode = 'off' | 'fixed' | 'smart'

const MODES: { value: Mode; label: string }[] = [
  { value: 'smart', label: msg('Smart') },
  { value: 'fixed', label: msg('Set time') },
  { value: 'off', label: msg('Off') },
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
    <Card title={t('Bedtime')} icon={<BedDouble size={16} className="text-violet-500" />}>
      <div className="flex items-baseline gap-2">
        <p className="text-3xl leading-tight font-bold tabular-nums">{formatClock(plan.bedtime)}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">{past ? t('was bedtime') : t('bed tonight')}</p>
      </div>
      <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
        {plan.shortBy
          ? t('That gives you {sleep} before {wake}, {short} less than you need. A nap later helps.', {
              sleep: hoursLabel(plan.sleepHours),
              wake: wakeLabel(plan),
              short: hoursLabel(plan.shortBy / 60),
            })
          : t('{sleep} of sleep before {wake}.', { sleep: hoursLabel(plan.needHours), wake: wakeLabel(plan) })}
        {!past && mode !== 'fixed' && reminders.bedtimeLead > 0 && ` ${t('Wind down at {time}.', { time: formatClock(plan.windDown) })}`}
      </p>
      {earlier && (
        <p className="mt-1 text-sm text-violet-600 dark:text-violet-400">
          {tn(bedEarlier, 'Tonight, try bed by {time} ({n} min earlier) to catch up on last night.', 'Tonight, try bed by {time} ({n} min earlier) to catch up on last night.', {
            time: formatClock(earlier),
          })}
        </p>
      )}
      {fajr && !hasLocation(prayer) && (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {tx('Add your location in {settings} to plan bed around Fajr.', {
            settings: (
              <button type="button" onClick={() => go('settings', { focus: 'location' })} className="font-medium text-accent-600 hover:underline dark:text-accent-400">
                {t('Settings → Location')}
              </button>
            ),
          })}
        </p>
      )}

      <div className="mt-4 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium">{t('Wind-down reminder')}</span>
          <Segmented value={mode} onChange={setMode} options={MODES.map((m) => ({ ...m, label: t(m.label) }))} />
        </div>
        {mode === 'fixed' && (
          <div className="w-36">
            <Field label={t('Bedtime')}>
              <input type="time" className="field" value={reminders.bedtime} onChange={(e) => e.target.value && void setReminders({ bedtime: e.target.value })} />
            </Field>
          </div>
        )}
        {mode !== 'off' && (
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Remind me')}</span>
            <Segmented
              value={String(reminders.bedtimeLead)}
              onChange={(v) => void setReminders({ bedtimeLead: Number(v) })}
              options={LEADS.map((m) => ({ value: String(m), label: leadLabel(m) }))}
            />
          </div>
        )}
        <p className="text-xs text-slate-400 dark:text-slate-500">
          {mode === 'smart' && `${t('Moves with your sleep need and Fajr each night.')} `}
          {mode === 'fixed' && `${t('Every night at {time}.', { time: formatTime(windDownTime(reminders.bedtime, reminders.bedtimeLead)) })} `}
          {mode === 'off'
            ? t('No reminder.')
            : tx('Needs reminders on in {settings}.', {
                settings: (
                  <button type="button" onClick={() => go('settings', { focus: 'reminders' })} className="font-medium text-accent-600 hover:underline dark:text-accent-400">
                    {t('Settings')}
                  </button>
                ),
              })}
        </p>
        <button
          type="button"
          onClick={() => setAdjust((a) => !a)}
          className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          aria-expanded={adjust}
        >
          <ChevronDown size={14} className={cx('transition', adjust && 'rotate-180')} />
          {plan.wakeFor === 'wake'
            ? need.from === 'whoop'
              ? t('Whoop says you need {hours}, up at {time}', { hours: hoursLabel(need.hours), time: formatTime(sleep.wake) })
              : t('You need {hours}, up at {time}', { hours: hoursLabel(need.hours), time: formatTime(sleep.wake) })
            : need.from === 'whoop'
              ? t('Whoop says you need {hours}', { hours: hoursLabel(need.hours) })
              : t('You need {hours}', { hours: hoursLabel(need.hours) })}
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
        <Field label={t('Sleep I need')}>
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
        <Field label={profile.faith === 'islam' ? t('Up at (no Fajr time)') : t('I get up at')}>
          <input type="time" className="field" value={sleep.wake} onChange={(e) => e.target.value && void setSleep({ wake: e.target.value })} />
        </Field>
      </div>
      {profile.whoop && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-slate-600 dark:text-slate-300">{t('Use Whoop’s sleep need when there is one')}</span>
          <Toggle checked={sleep.useWhoop} onChange={(v) => void setSleep({ useWhoop: v })} label={t('Use Whoop’s sleep need')} />
        </div>
      )}
      {profile.faith === 'islam' && (
        <p className="text-xs text-slate-400 dark:text-slate-500">{t('With a prayer location set, bedtime is planned so you wake for Fajr. The time above is used otherwise.')}</p>
      )}
    </div>
  )
}
