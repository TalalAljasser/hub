import { Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, Chip, Field, IconButton, Segmented, Sheet, cx } from '../../components/ui'
import { setSetting } from '../../db'
import { todayKey } from '../../lib/dates'
import { useNow, useSetting } from '../../lib/hooks'
import { DEFAULT_PRAYER, prayerTimesFor, type PrayerSettings } from '../../lib/prayer'
import type { Dhikr } from '../../types'
import {
  ADHKAR_KEY,
  DEFAULT_TASBIH,
  EMPTY_PROGRESS,
  SEQUENCE,
  TASBIH_KEY,
  adhkarFor,
  countsFor,
  defaultPeriod,
  progressKey,
  tasbihReset,
  tasbihTap,
  type AdhkarProgress,
  type ListedDhikr,
  type Period,
  type TasbihMode,
  type TasbihState,
} from './adhkar'
import { bumpAdhkar, deleteDhikr, resetAdhkar, saveDhikr, useOwnAdhkar } from './store'

type View = Period | 'tasbih'

const nf = new Intl.NumberFormat()

export function DhikrTab() {
  const now = useNow(60_000)
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const asr = prayerTimesFor(prayer, now)?.find((p) => p.key === 'asr')?.time
  // Follows the time of day (morning until Asr) until a choice is made.
  const [picked, setView] = useState<View | null>(null)
  const view = picked ?? defaultPeriod(now, asr)

  return (
    <div>
      <div className="mb-4">
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'morning', label: 'Morning' },
            { value: 'evening', label: 'Evening' },
            { value: 'tasbih', label: 'Tasbih' },
          ]}
        />
      </div>
      {view === 'tasbih' ? <Tasbih /> : <AdhkarList key={view} period={view} today={todayKey(now)} />}
    </div>
  )
}

/* ---------- Morning and evening adhkar ---------- */

function AdhkarList({ period, today }: { period: Period; today: string }) {
  const own = useOwnAdhkar()
  const [progress] = useSetting<AdhkarProgress>(ADHKAR_KEY, EMPTY_PROGRESS)
  const [editing, setEditing] = useState<Dhikr | 'new' | null>(null)
  const counts = countsFor(progress, today)
  const list = adhkarFor(period, own)
  const said = (d: ListedDhikr) => Math.min(d.count, counts[progressKey(period, d.key)] ?? 0)
  const done = list.filter((d) => said(d) >= d.count).length
  const started = list.some((d) => said(d) > 0)

  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {done === list.length ? (
              <span className="font-medium text-emerald-600 dark:text-emerald-400">All done for this {period}</span>
            ) : (
              `${done} of ${list.length} done`
            )}
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${list.length ? (done / list.length) * 100 : 0}%` }}
            />
          </div>
        </div>
        {started && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => confirm(`Start the ${period} adhkar again from zero?`) && void resetAdhkar(today, `${period}:`)}
          >
            <RotateCcw size={14} /> Reset
          </Button>
        )}
      </div>

      <ul className="space-y-3">
        {list.map((d) => {
          const mine = d.own
          return (
            <li key={d.key}>
              <DhikrCard
                dhikr={d}
                said={said(d)}
                onTap={() => {
                  navigator.vibrate?.(10)
                  void bumpAdhkar(today, progressKey(period, d.key), d.count)
                }}
                onEdit={mine ? () => setEditing(mine) : undefined}
              />
            </li>
          )
        })}
      </ul>

      <div className="mt-4 flex justify-center">
        <Button variant="subtle" onClick={() => setEditing('new')}>
          <Plus size={16} /> Add your own dhikr
        </Button>
      </div>

      {editing && (
        <DhikrSheet dhikr={editing === 'new' ? null : editing} period={period} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

function DhikrCard({
  dhikr,
  said,
  onTap,
  onEdit,
}: {
  dhikr: ListedDhikr
  said: number
  onTap: () => void
  onEdit?: () => void
}) {
  const complete = said >= dhikr.count
  const name = dhikr.label ?? 'Your dhikr'
  return (
    <article
      className={cx(
        'card p-4 transition-colors',
        complete && 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-500/25 dark:bg-emerald-500/5',
      )}
    >
      <header className="flex items-center justify-between gap-2">
        <h3 className="truncate text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{name}</h3>
        <div className="-my-2 flex shrink-0 items-center gap-1">
          <Chip className="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">×{nf.format(dhikr.count)}</Chip>
          {onEdit && (
            <IconButton label={`Edit ${name}`} onClick={onEdit} className="-mr-2">
              <Pencil size={15} />
            </IconButton>
          )}
        </div>
      </header>
      <p
        dir="rtl"
        lang="ar"
        className={cx(
          'mt-3 text-[1.35rem] leading-[2.15] whitespace-pre-line md:text-[1.45rem]',
          complete ? 'text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-slate-50',
        )}
      >
        {dhikr.text}
      </p>
      <button
        type="button"
        onClick={onTap}
        disabled={complete}
        aria-label={complete ? `${name}: done` : `Count ${name}: ${said} of ${dhikr.count}`}
        className={cx(
          'relative mt-3 flex h-12 w-full touch-manipulation items-center justify-center overflow-hidden rounded-xl text-sm font-semibold transition select-none active:scale-[0.99]',
          complete
            ? 'cursor-default bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
        )}
      >
        {!complete && (
          <span
            className="absolute inset-y-0 left-0 bg-accent-500/20 transition-all dark:bg-accent-400/25"
            style={{ width: `${(said / dhikr.count) * 100}%` }}
          />
        )}
        <span className="relative flex items-center gap-1.5 tabular-nums">
          {complete ? (
            <>
              <Check size={16} strokeWidth={3} /> Done
            </>
          ) : dhikr.count === 1 ? (
            'Tap when read'
          ) : (
            <>
              {said === 0 ? 'Tap to count · ' : ''}
              {nf.format(said)} / {nf.format(dhikr.count)}
            </>
          )}
        </span>
      </button>
    </article>
  )
}

function DhikrSheet({ dhikr, period, onClose }: { dhikr: Dhikr | null; period: Period; onClose: () => void }) {
  const [text, setText] = useState(dhikr?.text ?? '')
  const [count, setCount] = useState(String(dhikr?.count ?? 1))
  const [when, setWhen] = useState<Dhikr['when']>(dhikr?.when ?? period)
  const n = Number(count)
  const valid = text.trim().length > 0 && Number.isFinite(n) && n >= 1

  async function save() {
    if (!valid) return
    await saveDhikr(dhikr, { text, count: n, when })
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={dhikr ? 'Edit dhikr' : 'New dhikr'}
      footer={
        <>
          {dhikr ? (
            <Button
              variant="danger"
              onClick={async () => {
                if (confirm('Delete this dhikr?')) {
                  await deleteDhikr(dhikr.id)
                  onClose()
                }
              }}
            >
              <Trash2 size={16} /> Delete
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} disabled={!valid}>
            {dhikr ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Field label="Text">
          <textarea
            className="field min-h-28 text-lg leading-relaxed"
            dir="auto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
            placeholder="أستغفر الله"
          />
        </Field>
        <Field label="Times to repeat">
          <input
            className="field"
            type="number"
            inputMode="numeric"
            min={1}
            max={10000}
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </Field>
        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">When</span>
          <Segmented
            value={when}
            onChange={setWhen}
            options={[
              { value: 'morning', label: 'Morning' },
              { value: 'evening', label: 'Evening' },
              { value: 'any', label: 'Both' },
            ]}
          />
        </div>
      </form>
    </Sheet>
  )
}

/* ---------- Tasbih ---------- */

function Tasbih() {
  const [saved, , loaded] = useSetting<TasbihState>(TASBIH_KEY, DEFAULT_TASBIH)
  // Counted here first so quick taps never wait on the database.
  const [local, setLocal] = useState<TasbihState | null>(null)
  const s = local ?? saved
  const seq = s.mode === 'sequence'
  const step = SEQUENCE[Math.min(Math.max(0, s.step), SEQUENCE.length - 1)]

  function update(next: TasbihState) {
    setLocal(next)
    void setSetting(TASBIH_KEY, next)
  }

  function tap() {
    const { state, advanced } = tasbihTap(s)
    navigator.vibrate?.(advanced ? [40, 60, 40] : 10)
    update(state)
  }

  return (
    <Card className="flex flex-col items-center">
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <Segmented<TasbihMode>
          value={s.mode}
          onChange={(mode) => update({ ...s, mode })}
          options={[
            { value: 'free', label: 'Free count' },
            { value: 'sequence', label: '33 · 33 · 34' },
          ]}
        />
        <Button
          size="sm"
          variant="ghost"
          disabled={seq ? s.count === 0 && s.step === 0 && s.rounds === 0 : s.free === 0}
          onClick={() => update(tasbihReset(s))}
        >
          <RotateCcw size={14} /> Reset
        </Button>
      </div>

      <div className="mt-6 flex min-h-[4.5rem] flex-col items-center justify-center text-center">
        {seq ? (
          <>
            <p dir="rtl" lang="ar" className="text-3xl leading-normal font-semibold">
              {step.text}
            </p>
            <div className="mt-2 flex items-center gap-1.5" aria-label={`Step ${s.step + 1} of ${SEQUENCE.length}`}>
              {SEQUENCE.map((x, i) => (
                <span
                  key={x.label}
                  className={cx(
                    'h-1.5 w-6 rounded-full',
                    i < s.step ? 'bg-emerald-500' : i === s.step ? 'bg-accent-500' : 'bg-slate-200 dark:bg-slate-700',
                  )}
                />
              ))}
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">Tap the circle for each dhikr.</p>
        )}
      </div>

      <button
        type="button"
        onClick={tap}
        disabled={!loaded}
        aria-label={seq ? `Count ${step.label}: ${s.count} of ${step.target}` : `Count: ${s.free}`}
        className="mt-5 mb-2 flex aspect-square w-60 max-w-full touch-manipulation flex-col items-center justify-center rounded-full bg-gradient-to-br from-accent-500 to-accent-700 text-white shadow-lg shadow-accent-600/25 ring-8 ring-accent-500/10 transition select-none active:scale-[0.97] disabled:opacity-60 dark:shadow-none"
      >
        <span className="text-6xl font-bold tabular-nums">{nf.format(seq ? s.count : s.free)}</span>
        {seq && <span className="mt-1 text-sm font-medium text-white/75 tabular-nums">of {step.target}</span>}
      </button>

      <p className="mt-3 h-5 text-sm text-slate-500 dark:text-slate-400">
        {seq && s.rounds > 0 && `${nf.format(s.rounds)} round${s.rounds === 1 ? '' : 's'} complete`}
      </p>
    </Card>
  )
}
