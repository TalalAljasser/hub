import { addDays } from 'date-fns'
import { Check, ChevronLeft, ChevronRight, Clock, Flame, Pencil, RotateCcw, X, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, Card, Field, IconButton, Sheet, cx } from '../../components/ui'
import { formatDateFns, formatNumber, t, tn } from '../../i18n'
import { formatClock, formatDate, fromKey, toKey } from '../../lib/dates'
import { normalizeDigits } from '../../lib/digits'
import { haptic } from '../../lib/haptics'
import { usePref } from '../../lib/prefs'
import type { PrayerTime } from '../../lib/prayer'
import type { PrayerLog, PrayerMark, PrayerName } from '../../types'
import { prayerName } from './labels'
import {
  DEFAULT_QADA,
  MARKS,
  MARK_LABELS,
  PRAYERS,
  PRAYER_LABELS,
  QADA_KEY,
  daysOf,
  markCounts,
  onTimeStreak,
  notYet,
  qadaStatus,
  todayRows,
  type QadaPrefs,
} from './prayerLog'
import { makeOneUp, setPrayerMark } from './prayerStore'

const MARK_STYLE: Record<PrayerMark, { icon: LucideIcon; on: string; dot: string }> = {
  ontime: { icon: Check, on: 'bg-emerald-500 text-white', dot: 'bg-emerald-500' },
  late: { icon: Clock, on: 'bg-amber-500 text-white', dot: 'bg-amber-400' },
  missed: { icon: X, on: 'bg-rose-500 text-white', dot: 'bg-rose-500' },
  qada: { icon: RotateCcw, on: 'bg-sky-500 text-white', dot: 'bg-sky-500' },
}

/** Four small buttons: on time, late, missed, made up. Tapping the chosen one again clears it. */
export function MarkButtons({
  prayer,
  date,
  value,
  disabled,
}: {
  prayer: PrayerName
  date: string
  value: PrayerMark | undefined
  disabled?: boolean
}) {
  return (
    <div className="flex shrink-0 gap-1" role="group" aria-label={t('{prayer}: {mark}', { prayer: t(PRAYER_LABELS[prayer]), mark: value ? t(MARK_LABELS[value]) : t('not marked') })}>
      {MARKS.map((m) => {
        const { icon: Icon, on } = MARK_STYLE[m]
        const active = value === m
        return (
          <button
            key={m}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            aria-label={t('{prayer} {mark}', { prayer: t(PRAYER_LABELS[prayer]), mark: t(MARK_LABELS[m]).toLowerCase() })}
            title={disabled ? t('Not time yet') : t(MARK_LABELS[m])}
            onClick={() => {
              haptic(!active && m === 'ontime' ? 'success' : 'light')
              void setPrayerMark(date, prayer, active ? null : m)
            }}
            className={cx(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition disabled:cursor-not-allowed disabled:opacity-35',
              active ? on : 'bg-slate-100 text-slate-400 hover:text-slate-700 dark:bg-slate-800 dark:text-slate-500 dark:hover:text-slate-200',
            )}
          >
            <Icon size={15} strokeWidth={active ? 3 : 2} />
          </button>
        )
      })}
    </div>
  )
}

/** Today's prayers with their times, each with the marking buttons. */
export function TodayPrayers({ times, logs, today, now, next }: { times: PrayerTime[] | null; logs: PrayerLog[]; today: string; now: Date; next: PrayerTime | null }) {
  const marks = logs.find((l) => l.date === today)?.marks ?? {}
  const done = PRAYERS.filter((p) => marks[p]).length
  const rows = todayRows(times)
  const maghrib = rows.find((p) => p.key === 'maghrib')?.time ?? null
  return (
    <Card title={t('Today')} action={<span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">{t('{done} of {total} marked', { done, total: 5 })}</span>}>
      <ul className="-mx-1">
        {rows.map((p) => {
          const time = p.time
          const isNext = !!next && !!time && p.key === next.key && time.getTime() === next.time.getTime()
          const prayer = p.isPrayer ? (p.key as PrayerName) : null
          return (
            <li
              key={p.key}
              className={cx(
                'flex items-center gap-2 rounded-lg px-2 py-1.5',
                isNext && 'bg-accent-50 dark:bg-accent-500/15',
                !p.isPrayer && 'py-1 text-sm text-slate-400 dark:text-slate-500',
              )}
            >
              <span className={cx('min-w-0 flex-1 truncate', isNext && 'font-semibold text-accent-700 dark:text-accent-300')}>{prayerName(p.key)}</span>
              {time && <span className={cx('w-[4.5rem] shrink-0 text-end whitespace-nowrap tabular-nums', time < now && p.isPrayer && !isNext && 'text-slate-400 dark:text-slate-500')}>{formatClock(time)}</span>}
              {prayer ? <MarkButtons prayer={prayer} date={today} value={marks[prayer]} disabled={notYet(p.key, time, maghrib, today, now)} /> : <span className="w-[140px]" aria-hidden />}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

export function StreakBadge({ days, label }: { days: number; label: string }) {
  return (
    <span
      title={label}
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
        days > 0 ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
      )}
    >
      <Flame size={12} /> {tn(days, '{n} day', '{n} days')}
    </span>
  )
}

/** Seven days at a glance (with earlier weeks), the on-time streak, and a sheet to fix any day. */
export function WeekCard({ logs, today }: { logs: PrayerLog[]; today: string }) {
  const [back, setBack] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const end = toKey(addDays(fromKey(today), -7 * back))
  const days = daysOf(logs, end, 7)
  const counts = markCounts(days)
  const streak = onTimeStreak(logs, today)
  const range = `${formatDateFns(fromKey(days[0].date), 'd MMM')} – ${formatDateFns(fromKey(end), 'd MMM')}`

  return (
    <Card title={back === 0 ? t('Last {n} days', { n: 7 }) : range} action={<StreakBadge days={streak} label={t('Days in a row with all five on time')} />}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <IconButton label={t('Earlier week')} onClick={() => setBack((b) => b + 1)}>
          <ChevronLeft size={18} className="rtl:-scale-x-100" />
        </IconButton>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('Tap a day to change it')}</p>
        <IconButton label={t('Later week')} disabled={back === 0} onClick={() => setBack((b) => Math.max(0, b - 1))} className="disabled:opacity-30">
          <ChevronRight size={18} className="rtl:-scale-x-100" />
        </IconButton>
      </div>
      <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] gap-1">
        <span />
        {days.map((d) => (
          <button
            key={d.date}
            type="button"
            onClick={() => setOpen(d.date)}
            className={cx(
              'flex flex-col items-center rounded-md py-0.5 text-xs leading-tight font-semibold uppercase',
              d.date === today ? 'text-accent-600 dark:text-accent-400' : 'text-slate-400 dark:text-slate-500',
            )}
            aria-label={t('Change {date}', { date: formatDateFns(fromKey(d.date), 'EEEE d MMMM') })}
          >
            {formatDateFns(fromKey(d.date), 'EEEEE')}
            <span className="font-medium tabular-nums">{formatDate(fromKey(d.date), { day: 'numeric' })}</span>
          </button>
        ))}
        {PRAYERS.map((p) => (
          <Row key={p} prayer={p} days={days} onOpen={setOpen} />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        {MARKS.map((m) => (
          <span key={m} className="inline-flex items-center gap-1.5">
            <span className={cx('h-2.5 w-2.5 shrink-0 rounded-sm', MARK_STYLE[m].dot)} /> {t(MARK_LABELS[m])} <span className="tabular-nums">{formatNumber(counts[m])}</span>
          </span>
        ))}
      </div>
      {open && <DaySheet date={open} logs={logs} onClose={() => setOpen(null)} />}
    </Card>
  )
}

function Row({ prayer, days, onOpen }: { prayer: PrayerName; days: { date: string; marks: PrayerLog['marks'] }[]; onOpen: (d: string) => void }) {
  return (
    <>
      <span className="self-center truncate text-xs text-slate-500 dark:text-slate-400">{t(PRAYER_LABELS[prayer])}</span>
      {days.map((d) => {
        const m = d.marks?.[prayer]
        return (
          <button
            key={d.date}
            type="button"
            onClick={() => onOpen(d.date)}
            aria-label={t('{prayer}, {day}: {mark}', { prayer: t(PRAYER_LABELS[prayer]), day: formatDateFns(fromKey(d.date), 'EEEE'), mark: m ? t(MARK_LABELS[m]) : t('not marked') })}
            className={cx('h-8 rounded-md transition hover:opacity-80', m ? MARK_STYLE[m].dot : 'bg-slate-100 dark:bg-slate-800')}
          />
        )
      })}
    </>
  )
}

function DaySheet({ date, logs, onClose }: { date: string; logs: PrayerLog[]; onClose: () => void }) {
  const marks = logs.find((l) => l.date === date)?.marks ?? {}
  return (
    <Sheet
      open
      onClose={onClose}
      title={formatDateFns(fromKey(date), 'EEEE d MMMM')}
      footer={
        <>
          <span className="text-xs text-slate-500 dark:text-slate-400">{t('Tap again to clear')}</span>
          <Button variant="primary" onClick={onClose}>
            {t('Done')}
          </Button>
        </>
      }
    >
      <ul className="space-y-1">
        {PRAYERS.map((p) => (
          <li key={p} className="flex items-center gap-3 py-1">
            <span className="min-w-0 flex-1 font-medium">{t(PRAYER_LABELS[p])}</span>
            <span className="hidden text-xs text-slate-500 sm:inline dark:text-slate-400">{marks[p] ? t(MARK_LABELS[marks[p]!]) : ''}</span>
            <MarkButtons prayer={p} date={date} value={marks[p]} />
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

/** Prayers to make up: missed ones in the log plus any owed from before. */
export function QadaCard({ logs }: { logs: PrayerLog[] }) {
  const [prefs, setPrefs] = usePref<QadaPrefs>(QADA_KEY, DEFAULT_QADA)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const s = qadaStatus(logs, prefs)

  async function madeOne() {
    setBusy(true)
    try {
      const r = await makeOneUp()
      if (r) {
        haptic('success')
        toast(r.text, { undo: r.undo, tone: 'success' })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title={t('Qada')}
      action={
        <Button size="sm" variant="ghost" className="-me-2" onClick={() => setEditing(true)}>
          <Pencil size={13} /> {t('From before')}
        </Button>
      }
    >
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-3xl font-bold tabular-nums">{formatNumber(s.owed)}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{tn(s.owed, 'prayer to make up', 'prayers to make up')}</p>
        </div>
        <Button variant="primary" disabled={busy || s.owed === 0} onClick={() => void madeOne()}>
          <RotateCcw size={15} /> {t('Made one up')}
        </Button>
      </div>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        {s.owed === 0 && s.madeUp === 0
          ? t('Nothing to make up. Prayers you mark as missed show up here, and you can add ones owed from before.')
          : [
              s.missed ? t('{n} missed in your log', { n: s.missed }) : '',
              s.backlog ? t('{n} from before', { n: s.backlog }) : '',
              s.madeUp ? t('{n} made up so far', { n: s.madeUp }) : '',
            ]
              .filter(Boolean)
              .join(' · ')}
      </p>
      {editing && <BacklogSheet value={prefs.backlog} onClose={() => setEditing(false)} onSave={(backlog) => void setPrefs({ backlog })} />}
    </Card>
  )
}

function BacklogSheet({ value, onClose, onSave }: { value: number; onClose: () => void; onSave: (n: number) => void }) {
  const [text, setText] = useState(value ? String(value) : '')
  const n = text.trim() === '' ? 0 : Number(text)
  const valid = Number.isInteger(n) && n >= 0 && n <= 100_000

  function save() {
    if (!valid) return
    onSave(n)
    haptic()
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Owed from before')}
      footer={
        <>
          <span className="text-xs text-slate-500 dark:text-slate-400">{valid && n >= 5 ? tn(Math.round(n / 5), 'About {n} day of prayers', 'About {n} days of prayers') : ''}</span>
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
        <Field label={t('Prayers to make up from before you started logging')} hint={t('Count each prayer: a whole day missed is five. Your best estimate is fine.')}>
          <input className="field" type="text" inputMode="numeric" value={text} onChange={(e) => setText(normalizeDigits(e.target.value).replace(/[^\d]/g, ''))} placeholder="0" autoFocus />
        </Field>
      </form>
    </Sheet>
  )
}
