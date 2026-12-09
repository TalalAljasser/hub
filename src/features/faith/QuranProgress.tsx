import { format } from 'date-fns'
import { BookOpen, Flame, Minus, Pencil } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, Field, IconButton, Sheet, cx } from '../../components/ui'
import { fromKey, todayKey } from '../../lib/dates'
import { useNow } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { DEFAULT_QURAN, MUSHAF_PAGES, khatmaPercent, lastDays, lastKnownPage, quranStreak, type QuranPrefs } from './quran'
import { logQuran, useQuranLogs } from './store'

const nf = new Intl.NumberFormat()
const pctFmt = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 })

/** The reading tracker: today's pages against the goal, the khatma and the last 7 days. */
export function QuranProgress() {
  const now = useNow(60_000)
  const today = todayKey(now)
  const logs = useQuranLogs()
  const [prefs, setPrefs] = usePref<QuranPrefs>('quran', DEFAULT_QURAN)
  const [goalSheet, setGoalSheet] = useState(false)
  const [reached, setReached] = useState('')

  const todayLog = logs.find((l) => l.date === today)
  const pages = todayLog?.pages ?? 0
  const goal = Math.max(1, prefs.dailyPages)
  const page = lastKnownPage(logs)
  const pct = khatmaPercent(page)
  const streak = quranStreak(logs, today)
  const week = lastDays(logs, today, 7)
  const top = Math.max(goal, ...week.map((d) => d.pages))
  const reachedNum = Number(reached)
  const reachedValid = reached !== '' && Number.isInteger(reachedNum) && reachedNum >= 1 && reachedNum <= MUSHAF_PAGES

  async function saveReached() {
    if (!reachedValid) return
    await logQuran(today, { reached: reachedNum })
    setReached('')
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card
        title="Today"
        icon={<BookOpen size={16} className="text-emerald-600 dark:text-emerald-400" />}
        action={
          <Button size="sm" variant="ghost" className="-mr-2" onClick={() => setGoalSheet(true)}>
            <Pencil size={13} /> Goal
          </Button>
        }
        className="md:col-span-2"
      >
        <div className="flex items-end justify-between gap-3">
          <p className="text-4xl font-bold tabular-nums">
            {nf.format(pages)}
            <span className="text-xl font-semibold text-slate-400 dark:text-slate-500"> / {nf.format(goal)} pages</span>
          </p>
          {pages >= goal && <p className="pb-1 text-sm font-semibold text-emerald-600 dark:text-emerald-400">Goal reached</p>}
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={cx('h-full rounded-full transition-all', pages >= goal ? 'bg-emerald-500' : 'bg-accent-500')}
            style={{ width: `${Math.min(100, (pages / goal) * 100)}%` }}
          />
        </div>

        <div className="mt-4 flex items-center gap-2">
          <IconButton
            label="Take away a page"
            disabled={pages === 0}
            onClick={() => void logQuran(today, { add: -1 })}
            className="border border-slate-200 disabled:opacity-40 dark:border-slate-700"
          >
            <Minus size={16} />
          </IconButton>
          <Button variant="primary" className="flex-1" onClick={() => void logQuran(today, { add: 1 })}>
            +1 page
          </Button>
          <Button variant="primary" className="flex-1" onClick={() => void logQuran(today, { add: 5 })}>
            +5 pages
          </Button>
        </div>

        <form
          className="mt-4 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void saveReached()
          }}
        >
          <div className="flex-1">
            <Field label="Or set the page you reached">
              <input
                className="field"
                type="number"
                inputMode="numeric"
                min={1}
                max={MUSHAF_PAGES}
                placeholder={page ? `Now on page ${page}` : `1–${MUSHAF_PAGES}`}
                value={reached}
                onChange={(e) => setReached(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" variant="subtle" disabled={!reachedValid}>
            Save
          </Button>
        </form>
      </Card>

      <Card title="Khatma">
        <p className="text-3xl font-bold tabular-nums">{pctFmt.format(pct / 100)}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {page ? `Page ${nf.format(page)} of ${nf.format(MUSHAF_PAGES)}` : 'Log a page to start tracking'}
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
      </Card>

      <Card title="Last 7 days" action={<StreakBadge days={streak} />}>
        <div className="flex h-28 items-end gap-2" role="list" aria-label="Pages read in the last 7 days">
          {week.map((d) => {
            const isToday = d.date === today
            const h = d.pages > 0 ? Math.max(6, (d.pages / top) * 100) : 0
            const date = fromKey(d.date)
            return (
              <div key={d.date} role="listitem" className="flex h-full flex-1 flex-col items-center gap-1" aria-label={`${format(date, 'EEEE')}: ${d.pages} pages`}>
                <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">{d.pages > 0 ? d.pages : ''}</span>
                <div className="relative flex w-full flex-1 items-end rounded-md bg-slate-100 dark:bg-slate-800">
                  <div
                    className={cx('w-full rounded-md transition-all', d.pages >= goal ? 'bg-emerald-500' : 'bg-accent-400 dark:bg-accent-500')}
                    style={{ height: `${h}%` }}
                  />
                </div>
                <span
                  className={cx(
                    'text-[11px] font-semibold uppercase',
                    isToday ? 'text-accent-600 dark:text-accent-400' : 'text-slate-400 dark:text-slate-500',
                  )}
                >
                  {format(date, 'EEEEE')}
                </span>
              </div>
            )
          })}
        </div>
      </Card>

      {goalSheet && (
        <GoalSheet goal={goal} onClose={() => setGoalSheet(false)} onSave={(dailyPages) => void setPrefs({ dailyPages })} />
      )}
    </div>
  )
}

function StreakBadge({ days }: { days: number }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
        days > 0
          ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
      )}
    >
      <Flame size={12} /> {days} day{days === 1 ? '' : 's'}
    </span>
  )
}

function GoalSheet({ goal, onClose, onSave }: { goal: number; onClose: () => void; onSave: (n: number) => void }) {
  const [value, setValue] = useState(String(goal))
  const n = Number(value)
  const valid = Number.isInteger(n) && n >= 1 && n <= MUSHAF_PAGES

  function save() {
    if (!valid) return
    onSave(n)
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Daily reading goal"
      footer={
        <>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {valid ? `A khatma in about ${nf.format(Math.ceil(MUSHAF_PAGES / n))} days` : ''}
          </span>
          <Button variant="primary" onClick={save} disabled={!valid}>
            Save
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
        <Field label="Pages a day" hint="20 pages a day finishes the Quran in a month.">
          <input
            className="field"
            type="number"
            inputMode="numeric"
            min={1}
            max={MUSHAF_PAGES}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
        </Field>
      </form>
    </Sheet>
  )
}
