import { Camera, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Field, Segmented, Sheet, cx } from '../../components/ui'
import { msg, t } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { toTime } from '../../lib/dates'
import { AI_CONFIGURED } from '../../lib/ai'
import { useOnline } from '../../lib/hooks'
import type { Meal } from '../../types'
import { MEAL_KINDS, mealKindAt, nameAfterEstimate, readAmount, type MealEstimate, type MealKind } from './food'
import { joinList } from './format'
import { deleteMeal, saveMeal } from './foodStore'
import { estimateMeal } from './mealAi'

const num = (n: number | null | undefined) => (typeof n === 'number' ? String(n) : '')

const CONFIDENCE: Record<MealEstimate['confidence'], string> = {
  low: msg('Claude’s estimate · low confidence'),
  medium: msg('Claude’s estimate · medium confidence'),
  high: msg('Claude’s estimate · high confidence'),
}

/** Add or edit a meal. With `photo`, Claude estimates it straight away; nothing is saved until you tap Save. */
export function MealSheet({ date, meal, photo, onClose }: { date: string; meal: Meal | null; photo?: File; onClose: () => void }) {
  const [now] = useState(() => toTime(new Date()))
  const [name, setName] = useState(meal?.name ?? '')
  const [kind, setKind] = useState<MealKind>(meal?.kind ?? mealKindAt(meal?.time ?? now))
  const [time, setTime] = useState(meal?.time ?? now)
  const [calories, setCalories] = useState(num(meal?.calories))
  const [protein, setProtein] = useState(num(meal?.protein))
  const [carbs, setCarbs] = useState(num(meal?.carbs))
  const [fat, setFat] = useState(num(meal?.fat))
  const [estimated, setEstimated] = useState(!!meal?.estimated)
  const [estimate, setEstimate] = useState<MealEstimate | null>(null)
  const [hint, setHint] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const online = useOnline()
  const started = useRef(false)
  // The name Claude last gave this meal: only that (or an empty box) is replaced by a new estimate.
  const theirName = useRef(meal?.estimated ? meal.name : undefined)
  // The day the sheet was opened on, even if midnight passes while it's open.
  const [day] = useState(date)

  async function estimateFrom(file: File) {
    setBusy(true)
    setError('')
    try {
      const e = await estimateMeal(file, hint || name)
      setEstimate(e)
      if (e.calories === null && e.items.length === 0) return
      const was = theirName.current
      theirName.current = e.name
      // From what's in the box now: it may have been typed while the photo was being looked at.
      setName((cur) => nameAfterEstimate(cur, was, e.name))
      setCalories(num(e.calories))
      setProtein(num(e.protein))
      setCarbs(num(e.carbs))
      setFat(num(e.fat))
      setEstimated(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t estimate that photo.'))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!photo || started.current) return
    started.current = true
    void estimateFrom(photo)
    // Only for the photo the sheet was opened with.
  })

  async function save() {
    await saveMeal(
      {
        date: meal?.date ?? day,
        name: name.trim() || (estimate?.name ?? t('Meal')),
        kind,
        time: time || undefined,
        calories: readAmount(calories, 10000),
        protein: readAmount(protein, 1000),
        carbs: readAmount(carbs, 2000),
        fat: readAmount(fat, 1000),
        estimated,
      },
      meal?.id,
    )
    onClose()
  }

  const canPhoto = AI_CONFIGURED && online

  return (
    <Sheet
      open
      onClose={onClose}
      title={meal ? t('Edit meal') : t('Add a meal')}
      footer={
        <>
          {meal ? (
            <Button
              variant="danger"
              onClick={() => {
                void deleteMeal(meal)
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={() => void save()} disabled={busy || (!name.trim() && !estimate)}>
            {t('Save')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {AI_CONFIGURED && (
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <div className="flex flex-wrap items-center gap-2">
              <label
                className={cx(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-medium shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700',
                  (!canPhoto || busy) && 'pointer-events-none opacity-50',
                )}
              >
                <Camera size={15} /> {busy ? t('Looking at your photo…') : estimate ? t('Try another photo') : t('Estimate from a photo')}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={!canPhoto || busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) void estimateFrom(f)
                  }}
                />
              </label>
              {!online && <span className="text-xs text-slate-400 dark:text-slate-500">{t('You’re offline.')}</span>}
            </div>
            <input
              className="field mt-2 py-1.5"
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              placeholder={t('What’s in it? (optional, helps the estimate)')}
              aria-label={t('What’s in the meal')}
            />
            {error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
            {estimate && (
              <div className="mt-2 text-sm">
                <p className="flex items-center gap-1 text-xs font-semibold text-violet-600 dark:text-violet-400">
                  <Sparkles size={12} /> {t(CONFIDENCE[estimate.confidence])}
                </p>
                {estimate.items.length > 0 && (
                  <p className="mt-0.5 text-slate-600 dark:text-slate-300">{joinList(estimate.items.map((i) => (i.portion ? `${i.name} (${i.portion})` : i.name)))}</p>
                )}
                {estimate.note && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{estimate.note}</p>}
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('Check the numbers below and change anything that looks off before saving.')}</p>
              </div>
            )}
          </div>
        )}

        <Field label={t('What did you have?')}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Chicken wrap')} autoFocus={!meal && !photo} />
        </Field>
        <div className="flex flex-wrap items-end gap-3">
          <div className="overflow-x-auto">
            <Segmented value={kind} onChange={setKind} options={MEAL_KINDS.map((k) => ({ ...k, label: t(k.label) }))} />
          </div>
          <div className="w-36">
            <Field label={t('Time')}>
              <input type="time" className="field" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
        </div>
        <div>
          <div className="grid grid-cols-4 gap-2">
            <NumberField label={t('kcal')} value={calories} onChange={setCalories} />
            <NumberField label={t('Protein g')} value={protein} onChange={setProtein} />
            <NumberField label={t('Carbs g')} value={carbs} onChange={setCarbs} />
            <NumberField label={t('Fat g')} value={fat} onChange={setFat} />
          </div>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
            {estimated ? t('These are estimates.') : t('All optional.')}{' '}
            {estimated && (
              <button type="button" className="font-medium text-accent-600 hover:underline dark:text-accent-400" onClick={() => setEstimated(false)}>
                {t('I’ve checked them')}
              </button>
            )}
          </p>
        </div>
      </div>
    </Sheet>
  )
}

function NumberField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <input className="field px-2 tabular-nums" inputMode="decimal" value={value} onChange={(e) => onChange(normalizeDigits(e.target.value).replace(/[^\d.,]/g, ''))} />
    </Field>
  )
}
