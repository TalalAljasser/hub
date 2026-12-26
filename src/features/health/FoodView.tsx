import { Camera, ChevronLeft, ChevronRight, Plus, Settings2, Trash2, Utensils } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { SwipeRow } from '../../components/SwipeRow'
import { Button, Card, Empty, IconButton, Sheet, cx } from '../../components/ui'
import { formatNumber, t, tn } from '../../i18n'
import { AI_CONFIGURED } from '../../lib/ai'
import { formatTime, relativeDay, todayKey } from '../../lib/dates'
import { useNow, useOnline } from '../../lib/hooks'
import type { Meal } from '../../types'
import { useMealsOn } from './data'
import { MEAL_KINDS, dayTotals, shiftDay, sortMeals } from './food'
import { FoodGoals } from './FoodGoals'
import { deleteMeal, useNutritionPrefs } from './foodStore'
import { MealSheet } from './MealSheet'
import { WaterCard } from './WaterCard'

const KIND_LABEL = Object.fromEntries(MEAL_KINDS.map((k) => [k.value, k.label])) as Record<string, string>
const int = (n: number) => formatNumber(n, { maximumFractionDigits: 0 })

type Editing = { meal: Meal | null; photo?: File }

/** Water and meals for a day. */
export function FoodView() {
  const now = useNow(60_000)
  const today = todayKey(now)
  const [picked, setPicked] = useState<string | null>(null)
  const date = picked ?? today
  const [editing, setEditing] = useState<Editing | null>(null)
  const [goals, setGoals] = useState(false)
  const online = useOnline()
  const meals = sortMeals(useMealsOn(date))

  const shift = (n: number) => setPicked((p) => shiftDay(p, today, n))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <IconButton label={t('Day before')} onClick={() => shift(-1)}>
          <ChevronLeft size={18} className="rtl:-scale-x-100" />
        </IconButton>
        <button type="button" className="tap-target relative font-semibold" onClick={() => setPicked(null)} disabled={date === today}>
          {relativeDay(date, now)}
        </button>
        <IconButton label={t('Day after')} onClick={() => shift(1)} disabled={date >= today}>
          <ChevronRight size={18} className="rtl:-scale-x-100" />
        </IconButton>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
        <WaterCard date={date} />
        <TotalsCard meals={meals} onGoals={() => setGoals(true)} />
      </div>

      <Card
        title={t('Meals')}
        icon={<Utensils size={16} className="text-orange-500" />}
        action={
          <div className="flex gap-1.5">
            {AI_CONFIGURED && (
              <label
                className={cx(
                  'inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                  !online && 'pointer-events-none opacity-50',
                )}
              >
                <Camera size={14} /> {t('Photo')}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={!online}
                  onChange={(e) => {
                    const photo = e.target.files?.[0]
                    e.target.value = ''
                    if (photo) setEditing({ meal: null, photo })
                  }}
                />
              </label>
            )}
            <Button size="sm" variant="ghost" onClick={() => setEditing({ meal: null })}>
              <Plus size={14} /> {t('Add')}
            </Button>
          </div>
        }
      >
        {meals.length === 0 ? (
          <Empty icon={<Utensils size={32} />} title={t('Nothing logged yet')}>
            {AI_CONFIGURED
              ? t('Tap Add to log a meal, or Photo and Claude will estimate the calories for you to check. Calories and protein are optional.')
              : t('Tap Add to log a meal. Calories and protein are optional.')}
          </Empty>
        ) : (
          <ul className="-mx-4 -my-1 divide-y divide-slate-100 dark:divide-slate-800">
            {meals.map((m) => (
              <li key={m.id}>
                <SwipeRow left={{ label: t('Delete'), icon: <Trash2 size={16} />, tone: 'bg-rose-500', onAction: () => void deleteMeal(m) }} className="bg-white dark:bg-slate-900">
                  <button type="button" onClick={() => setEditing({ meal: m })} className="flex w-full items-center gap-3 px-4 py-2.5 text-start">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{m.name}</span>
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {[m.kind && t(KIND_LABEL[m.kind]), m.time && formatTime(m.time), m.protein !== undefined && t('{n} g protein', { n: m.protein })].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {m.calories !== undefined && (
                      <span className="shrink-0 text-end">
                        <span className="block font-semibold tabular-nums">{int(m.calories)}</span>
                        <span className="block text-xs text-slate-400 dark:text-slate-500">{m.estimated ? t('kcal est.') : t('kcal')}</span>
                      </span>
                    )}
                  </button>
                </SwipeRow>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {editing && (
        <MealSheet
          key={editing.meal?.id ?? (editing.photo ? `photo-${editing.photo.name}-${editing.photo.size}` : 'new')}
          date={date}
          meal={editing.meal}
          photo={editing.photo}
          onClose={() => setEditing(null)}
        />
      )}
      <Sheet open={goals} onClose={() => setGoals(false)} title={t('Daily goals')}>
        <FoodGoals />
        <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">{t('Leave calories or protein empty for no goal.')}</p>
      </Sheet>
    </div>
  )
}

function TotalsCard({ meals, onGoals }: { meals: Meal[]; onGoals: () => void }) {
  const [prefs] = useNutritionPrefs()
  const sum = dayTotals(meals)
  const anyEstimated = meals.some((m) => m.estimated)
  return (
    <Card
      title={t('Totals')}
      action={
        <IconButton label={t('Daily goals')} className="h-8 w-8" onClick={onGoals}>
          <Settings2 size={15} />
        </IconButton>
      }
    >
      <div className="space-y-3">
        <Total label={t('Calories')} value={sum.calories} unit={t('kcal')} goal={prefs.calorieGoal} color="bg-orange-500" />
        <Total label={t('Protein')} value={sum.protein} unit={t('g')} goal={prefs.proteinGoal} color="bg-rose-500" />
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('Carbs {carbs} g · Fat {fat} g', { carbs: int(sum.carbs), fat: int(sum.fat) })}</p>
        {(sum.missing > 0 || anyEstimated) && (
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {sum.missing > 0 && `${tn(sum.missing, '{n} meal has no calories.', '{n} meals have no calories.')} `}
            {anyEstimated && t('Includes estimates from photos.')}
          </p>
        )}
      </div>
    </Card>
  )
}

function Total({ label, value, unit, goal, color }: { label: string; value: number; unit: string; goal: number; color: string }): ReactNode {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-slate-500 dark:text-slate-400">{label}</span>
        <span className="font-semibold tabular-nums">
          {int(value)}
          {goal > 0 && <span className="font-normal text-slate-400 dark:text-slate-500"> / {int(goal)}</span>} {unit}
        </span>
      </div>
      {goal > 0 && (
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
          <div className={cx('h-full rounded-full', color)} style={{ width: `${Math.min(100, (value / goal) * 100)}%` }} />
        </div>
      )}
    </div>
  )
}
