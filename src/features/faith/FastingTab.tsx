import { Check, MapPin, Moon, Pencil, Sunrise, Sunset, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { removeWithUndo } from '../../components/Toast'
import { Button, Card, Chip, Empty, Field, IconButton, Segmented, Sheet, cx } from '../../components/ui'
import { formatDateFns, formatNumber, t } from '../../i18n'
import { tx } from '../../i18n/react'
import { formatClock, fromKey, hijriDate, relativeDay, todayKey } from '../../lib/dates'
import { normalizeDigits } from '../../lib/digits'
import { useNow, type Go } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import type { Fast } from '../../types'
import {
  DEFAULT_FASTING,
  FAST_LABELS,
  defaultFastKind,
  hijriDay,
  isRamadan,
  makeupRemaining,
  noSuhoor,
  ramadanDays,
  type FastingPrefs,
} from './fasting'
import { useFastingTimes } from './hooks'
import { inCountdown } from './labels'
import { setFast, toggleRamadanFast, useFasts } from './store'

export function FastingTab({ go }: { go: Go }) {
  const now = useNow(15_000)
  return isRamadan(now) ? <RamadanView now={now} go={go} /> : <FastLog now={now} />
}

/* ---------- During Ramadan ---------- */

function RamadanView({ now, go }: { now: Date; go: Go }) {
  const times = useFastingTimes(now)
  const fasts = useFasts()
  const today = todayKey(now)
  const days = ramadanDays(now)
  const fasted = new Set(fasts.filter((f) => f.kind === 'ramadan').map((f) => f.date))
  const count = days.filter((d) => fasted.has(d.date)).length
  const day = hijriDay(now)
  const lastNight = !!times && noSuhoor(times.phase, now)

  return (
    <div className="grid gap-4">
      <section className="card overflow-hidden">
        <div className="bg-gradient-to-br from-violet-500 to-violet-700 px-5 py-5 text-white">
          <p className="text-xs font-semibold tracking-wide text-white/75 uppercase">{day ? t('Ramadan · Day {day}', { day }) : t('Ramadan')}</p>
          {times ? (
            <>
              {!lastNight && (
                <>
                  <p className="mt-2 text-sm text-white/85">
                    {times.phase === 'fasting'
                      ? tx('Iftar at {time}', { time: <span className="font-semibold tabular-nums">{formatClock(times.next)}</span> })
                      : tx('Suhoor ends at {time}', { time: <span className="font-semibold tabular-nums">{formatClock(times.next)}</span> })}
                  </p>
                  <p className="text-4xl font-bold tabular-nums">{inCountdown(times.next, now)}</p>
                </>
              )}
              <div className="mt-4 grid grid-cols-2 gap-3">
                {!lastNight && (
                  <TimeBox
                    icon={<Sunrise size={15} />}
                    label={t('Suhoor ends (Fajr)')}
                    time={times.phase === 'evening' ? times.tomorrowFajr : times.fajr}
                    active={times.phase !== 'fasting'}
                  />
                )}
                <TimeBox icon={<Sunset size={15} />} label={t('Iftar (Maghrib)')} time={times.maghrib} active={times.phase === 'fasting'} />
              </div>
            </>
          ) : (
            <div className="mt-2">
              <p className="text-sm text-white/85">{t('Set your location to see suhoor and iftar times, even offline.')}</p>
              <button
                type="button"
                onClick={() => go('settings', { focus: 'location' })}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium hover:bg-white/25"
              >
                <MapPin size={14} /> {t('Set location')}
              </button>
            </div>
          )}
          <p className="mt-3 text-xs text-white/70">{hijriDate(now)}</p>
        </div>
      </section>

      <Card title={t('Days fasted')} action={<span className="text-sm font-semibold tabular-nums">{formatNumber(count)} / {formatNumber(days.length)}</span>}>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10">
          {days.map((d) => {
            const done = fasted.has(d.date)
            const future = d.date > today
            const isToday = d.date === today
            const date = fromKey(d.date)
            return (
              <button
                key={d.date}
                type="button"
                disabled={future}
                aria-pressed={done}
                aria-label={t('Ramadan {day}, {date}: {status}', { day: d.day, date: formatDateFns(date, 'EEEE d MMMM'), status: done ? t('fasted') : t('not marked') })}
                onClick={() => void toggleRamadanFast(d.date, !done)}
                className={cx(
                  'flex aspect-square flex-col items-center justify-center rounded-xl text-sm font-semibold tabular-nums transition',
                  done
                    ? 'bg-emerald-500 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
                  future && 'opacity-40',
                  isToday && 'ring-2 ring-accent-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900',
                )}
              >
                {done ? <Check size={16} strokeWidth={3} /> : formatNumber(d.day)}
                <span className={cx('text-xs font-medium', done ? 'text-white/80' : 'text-slate-400 dark:text-slate-500')}>
                  {formatDateFns(date, 'd MMM')}
                </span>
              </button>
            )
          })}
        </div>
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{t('Tap a day to mark it fasted. Missed days can be logged as make-up fasts after Ramadan.')}</p>
      </Card>
    </div>
  )
}

function TimeBox({ icon, label, time, active }: { icon: ReactNode; label: string; time: Date; active: boolean }) {
  return (
    <div className={cx('rounded-xl px-3 py-2.5', active ? 'bg-white/20' : 'bg-white/10')}>
      <p className="flex items-center gap-1.5 text-xs text-white/80">
        {icon} {label}
      </p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums">{formatClock(time)}</p>
    </div>
  )
}

/* ---------- The rest of the year ---------- */

function FastLog({ now }: { now: Date }) {
  const fasts = useFasts()
  const [prefs, setPrefs] = usePref<FastingPrefs>('fasting', DEFAULT_FASTING)
  const today = todayKey(now)
  // Today until another day is picked (so it moves on at midnight if Hub stays open).
  const [pickedDate, setDate] = useState<string | null>(null)
  const date = pickedDate ?? today
  const [editOwed, setEditOwed] = useState(false)
  const madeUp = fasts.filter((f) => f.kind === 'makeup').length
  const remaining = makeupRemaining(prefs.owed, fasts)
  // Make-up by default while some are owed, until a choice is made.
  const [picked, setKind] = useState<'makeup' | 'voluntary' | null>(null)
  const existing = fasts.find((f) => f.date === date)
  const kind = picked ?? defaultFastKind(existing?.kind, remaining)
  const recent = fasts.slice(0, 20)

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card
        title={t('Make-up fasts')}
        action={
          <Button size="sm" variant="ghost" className="-me-2" onClick={() => setEditOwed(true)}>
            <Pencil size={13} /> {t('Owed')}
          </Button>
        }
      >
        <p className="text-4xl font-bold tabular-nums">{formatNumber(remaining)}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {prefs.owed === 0
            ? t('None owed. Set how many you owe to keep count.')
            : remaining === 0
              ? t('All {n} made up', { n: prefs.owed })
              : t('still to make up · {done} of {total} done', { done: madeUp, total: prefs.owed })}
        </p>
        {prefs.owed > 0 && (
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${Math.min(100, (madeUp / prefs.owed) * 100)}%` }}
            />
          </div>
        )}
      </Card>

      <Card title={t('Log a fast')}>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (date && date <= today) void setFast(date, kind)
          }}
        >
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: 'makeup', label: t(FAST_LABELS.makeup) },
              { value: 'voluntary', label: t(FAST_LABELS.voluntary) },
            ]}
          />
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Field label={t('Day')}>
                <input className="field" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} required />
              </Field>
            </div>
            <Button type="submit" variant="primary" disabled={!date || date > today || existing?.kind === kind}>
              {existing?.kind === kind ? t('Logged') : t('Log fast')}
            </Button>
          </div>
          {existing && existing.kind !== kind && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              {t('{day} is logged as {kind}; logging replaces it.', { day: relativeDay(existing.date, now), kind: t(FAST_LABELS[existing.kind]).toLowerCase() })}
            </p>
          )}
        </form>
      </Card>

      <Card title={t('Recent fasts')} className="md:col-span-2">
        {recent.length === 0 ? (
          <Empty icon={<Moon size={32} />} title={t('No fasts logged yet')}>
            {t('Make-up and voluntary fasts you log appear here.')}
          </Empty>
        ) : (
          <ul className="-mx-1 -my-1 divide-y divide-slate-100 dark:divide-slate-800">
            {recent.map((f) => (
              <FastRow key={f.id} fast={f} now={now} />
            ))}
          </ul>
        )}
      </Card>

      {editOwed && (
        <OwedSheet owed={prefs.owed} onClose={() => setEditOwed(false)} onSave={(owed) => void setPrefs({ owed })} />
      )}
    </div>
  )
}

const KIND_STYLE: Record<Fast['kind'], string> = {
  ramadan: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  makeup: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  voluntary: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
}

function FastRow({ fast, now }: { fast: Fast; now: Date }) {
  const date = fromKey(fast.date)
  const label = relativeDay(fast.date, now)
  return (
    <li className="flex items-center gap-3 px-1 py-2">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{label}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {formatDateFns(date, 'd MMM yyyy')} · {hijriDate(date)}
        </p>
      </div>
      <Chip className={KIND_STYLE[fast.kind]}>{t(FAST_LABELS[fast.kind])}</Chip>
      <IconButton
        label={t('Remove the fast on {day}', { day: label })}
        onClick={() => void removeWithUndo('fasts', fast.id, t('Removed the fast on {date}', { date: formatDateFns(date, 'd MMM') }))}
      >
        <Trash2 size={15} />
      </IconButton>
    </li>
  )
}

function OwedSheet({ owed, onClose, onSave }: { owed: number; onClose: () => void; onSave: (n: number) => void }) {
  const [value, setValue] = useState(String(owed))
  const n = Number(value)
  const valid = value !== '' && Number.isInteger(n) && n >= 0 && n <= 10_000

  function save() {
    if (!valid) return
    onSave(n)
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Make-up fasts owed')}
      footer={
        <>
          <span />
          <Button variant="primary" onClick={save} disabled={!valid}>
            {t('Save')}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Field label={t('Days owed in total')} hint={t('Every make-up fast you log counts against this.')}>
          <input
            className="field"
            type="text"
            inputMode="numeric"
            value={value}
            onChange={(e) => setValue(normalizeDigits(e.target.value).replace(/[^\d]/g, ''))}
            autoFocus
          />
        </Field>
      </form>
    </Sheet>
  )
}
