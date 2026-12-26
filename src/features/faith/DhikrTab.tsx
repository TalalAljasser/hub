import { Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { removeWithUndo } from '../../components/Toast'
import { Button, Card, Chip, Field, IconButton, Segmented, Sheet, cx } from '../../components/ui'
import { setSetting } from '../../db'
import { LANG, formatNumber, t, tn } from '../../i18n'
import { todayKey } from '../../lib/dates'
import { normalizeDigits } from '../../lib/digits'
import { useNow, useSetting } from '../../lib/hooks'
import { prayerTimesFor } from '../../lib/prayer'
import type { Dhikr } from '../../types'
import { useLocation } from '../profile/useLocation'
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
import { bumpAdhkar, resetAdhkar, saveDhikr, useOwnAdhkar } from './store'

type View = Period | 'tasbih'

export function DhikrTab() {
  const now = useNow(60_000)
  const { settings: prayer } = useLocation()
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
            { value: 'morning', label: t('Morning') },
            { value: 'evening', label: t('Evening') },
            { value: 'tasbih', label: t('Tasbih') },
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
              <span className="font-medium text-emerald-600 dark:text-emerald-400">{period === 'morning' ? t('All done for this morning') : t('All done for this evening')}</span>
            ) : (
              t('{done} of {total} done', { done, total: list.length })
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
            onClick={() => confirm(period === 'morning' ? t('Start the morning adhkar again from zero?') : t('Start the evening adhkar again from zero?')) && void resetAdhkar(today, `${period}:`)}
          >
            <RotateCcw size={14} /> {t('Reset')}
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
          <Plus size={16} /> {t('Add your own dhikr')}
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
  const name = dhikr.label ? t(dhikr.label) : t('Your dhikr')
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
          <Chip className="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">×{formatNumber(dhikr.count)}</Chip>
          {onEdit && (
            <IconButton label={t('Edit {name}', { name })} onClick={onEdit} className="-me-2">
              <Pencil size={15} />
            </IconButton>
          )}
        </div>
      </header>
      <p
        // Your own may be in English: let the text choose its direction.
        dir={dhikr.own ? 'auto' : 'rtl'}
        lang={!dhikr.own || /[\u0621-\u064A]/.test(dhikr.text) ? 'ar' : undefined}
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
        aria-label={complete ? t('{name}: done', { name }) : t('Count {name}: {said} of {count}', { name, said, count: dhikr.count })}
        className={cx(
          'relative mt-3 flex h-12 w-full touch-manipulation items-center justify-center overflow-hidden rounded-xl text-sm font-semibold transition select-none active:scale-[0.99]',
          complete
            ? 'cursor-default bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
        )}
      >
        {!complete && (
          <span
            className="absolute inset-y-0 start-0 bg-accent-500/20 transition-all dark:bg-accent-400/25"
            style={{ width: `${(said / dhikr.count) * 100}%` }}
          />
        )}
        <span className="relative flex items-center gap-1.5 tabular-nums">
          {complete ? (
            <>
              <Check size={16} strokeWidth={3} /> {t('Done')}
            </>
          ) : dhikr.count === 1 ? (
            t('Tap when read')
          ) : said === 0 ? (
            t('Tap to count · {said} / {count}', { said, count: dhikr.count })
          ) : (
            `${formatNumber(said)} / ${formatNumber(dhikr.count)}`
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
  const valid = text.trim().length > 0 && n >= 1 && n <= 10000

  async function save() {
    if (!valid) return
    await saveDhikr(dhikr, { text, count: n, when })
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={dhikr ? t('Edit dhikr') : t('New dhikr')}
      footer={
        <>
          {dhikr ? (
            <Button
              variant="danger"
              onClick={() => {
                onClose()
                void removeWithUndo('adhkar', dhikr.id, t('Dhikr deleted'))
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} disabled={!valid}>
            {dhikr ? t('Save') : t('Add')}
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
        <Field label={t('Text')}>
          <textarea
            className="field min-h-28 text-lg leading-relaxed"
            dir="auto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
            placeholder="أستغفر الله"
          />
        </Field>
        <Field label={t('Times to repeat')}>
          <input
            className="field"
            type="text"
            inputMode="numeric"
            maxLength={5}
            value={count}
            onChange={(e) => setCount(normalizeDigits(e.target.value).replace(/[^\d]/g, ''))}
          />
        </Field>
        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('When')}</span>
          <Segmented
            value={when}
            onChange={setWhen}
            options={[
              { value: 'morning', label: t('Morning') },
              { value: 'evening', label: t('Evening') },
              { value: 'any', label: t('Both') },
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
            { value: 'free', label: t('Free count') },
            { value: 'sequence', label: SEQUENCE.map((x) => formatNumber(x.target)).join(' · ') },
          ]}
        />
        <Button
          size="sm"
          variant="ghost"
          disabled={seq ? s.count === 0 && s.step === 0 && s.rounds === 0 : s.free === 0}
          onClick={() => update(tasbihReset(s))}
        >
          <RotateCcw size={14} /> {t('Reset')}
        </Button>
      </div>

      <div className="mt-6 flex min-h-[4.5rem] flex-col items-center justify-center text-center">
        {seq ? (
          <>
            <p dir="rtl" lang="ar" className="text-3xl leading-normal font-semibold">
              {step.text}
            </p>
            <div className="mt-2 flex items-center gap-1.5" aria-label={t('Step {n} of {total}', { n: s.step + 1, total: SEQUENCE.length })}>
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
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('Tap the circle for each dhikr.')}</p>
        )}
      </div>

      <button
        type="button"
        onClick={tap}
        disabled={!loaded}
        // The phrase in Arabic letters in Arabic, in English letters otherwise.
        aria-label={seq ? t('Count {name}: {said} of {count}', { name: LANG === 'ar' ? step.text : step.label, said: s.count, count: step.target }) : t('Count: {n}', { n: s.free })}
        className="mt-5 mb-2 flex aspect-square w-60 max-w-full touch-manipulation flex-col items-center justify-center rounded-full bg-gradient-to-br from-accent-500 to-accent-700 text-white shadow-lg shadow-accent-600/25 ring-8 ring-accent-500/10 transition select-none active:scale-[0.97] disabled:opacity-60 dark:shadow-none"
      >
        <span className="text-6xl font-bold tabular-nums">{formatNumber(seq ? s.count : s.free)}</span>
        {seq && <span className="mt-1 text-sm font-medium text-white/75 tabular-nums">{t('of {n}', { n: step.target })}</span>}
      </button>

      <p className="mt-3 h-5 text-sm text-slate-500 dark:text-slate-400">
        {seq && s.rounds > 0 && tn(s.rounds, '{n} round complete', '{n} rounds complete')}
      </p>
    </Card>
  )
}
