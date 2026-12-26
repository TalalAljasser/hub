import { addDays } from 'date-fns'
import { msg, t } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import { privateId } from '../../lib/privateId'
import type { Meal } from '../../types'

/** Water and meals: goals (synced) and the sums shown in Health. */

export interface NutritionPrefs {
  /** Water per day, ml */
  waterGoal: number
  /** Optional daily goals; 0 = none */
  calorieGoal: number
  proteinGoal: number
}

export const DEFAULT_NUTRITION: NutritionPrefs = { waterGoal: 2000, calorieGoal: 0, proteinGoal: 0 }
export const NUTRITION_PREFS_ID = 'nutrition'

export const WATER_STEPS = [250, 500]

/** One row per day; private (see lib/privateId.ts). */
export const waterId = (date: string) => privateId(`w-${date}`)

/**
 * The Food tab's picked day, moved by `n`. null = follow today (also when the move lands
 * there), so a tab left open overnight doesn't keep logging to yesterday.
 */
export function shiftDay(picked: string | null, today: string, n: number): string | null {
  const next = toKey(addDays(fromKey(picked ?? today), n))
  return next >= today ? null : next
}

export type MealKind = NonNullable<Meal['kind']>

export const MEAL_KINDS: { value: MealKind; label: string }[] = [
  { value: 'breakfast', label: msg('Breakfast') },
  { value: 'lunch', label: msg('Lunch') },
  { value: 'dinner', label: msg('Dinner') },
  { value: 'snack', label: msg('Snack') },
]

/** A guess from the time of day: breakfast till 11, lunch till 3, dinner 5 to 10, otherwise a snack. */
export function mealKindAt(time: string): MealKind {
  const [h] = time.split(':').map(Number)
  if (h >= 5 && h < 11) return 'breakfast'
  if (h >= 11 && h < 15) return 'lunch'
  if (h >= 17 && h < 22) return 'dinner'
  return 'snack'
}

export interface DayTotals {
  calories: number
  protein: number
  carbs: number
  fat: number
  meals: number
  /** Meals without calories (so the total is a lower bound). */
  missing: number
}

export function dayTotals(meals: Pick<Meal, 'calories' | 'protein' | 'carbs' | 'fat'>[]): DayTotals {
  const sum: DayTotals = { calories: 0, protein: 0, carbs: 0, fat: 0, meals: meals.length, missing: 0 }
  for (const m of meals) {
    if (typeof m.calories === 'number') sum.calories += m.calories
    else sum.missing++
    sum.protein += m.protein ?? 0
    sum.carbs += m.carbs ?? 0
    sum.fat += m.fat ?? 0
  }
  for (const k of ['calories', 'protein', 'carbs', 'fat'] as const) sum[k] = Math.round(sum[k])
  return sum
}

/** Meals in the order they were eaten (by time, then when added). */
export function sortMeals<T extends Pick<Meal, 'time' | 'createdAt'>>(meals: T[]): T[] {
  return [...meals].sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99') || a.createdAt - b.createdAt)
}

/** A whole, non-negative number from an input ("" or nonsense = undefined). */
export function readAmount(text: string, max = 20000): number | undefined {
  // "1,200" groups thousands; "12,5" is a decimal.
  const n = Number(text.trim().replace(/,(?=\d{3}(?!\d))/g, '').replace(',', '.'))
  if (!text.trim() || !Number.isFinite(n) || n < 0) return undefined
  return Math.min(max, Math.round(n))
}

/** The meal's name once an estimate arrives: a name you typed stays; an empty one, or Claude's last one, is replaced. */
export function nameAfterEstimate(current: string, theirs: string | undefined, found: string): string {
  return !current.trim() || current === theirs ? found : current
}

/** Claude's guess from a photo of a meal. */
export interface MealEstimate {
  name: string
  items: { name: string; portion: string | null }[]
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
  confidence: 'low' | 'medium' | 'high'
  note: string | null
}

/** Tidies an estimate: names trimmed, numbers whole and sensible, missing ones left out. */
export function cleanEstimate(e: MealEstimate): MealEstimate {
  const num = (n: number | null, max: number) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n)) : null)
  return {
    name: (e.name ?? '').trim().slice(0, 80) || t('Meal'),
    items: (e.items ?? []).filter((i) => i?.name?.trim()).slice(0, 12).map((i) => ({ name: i.name.trim().slice(0, 60), portion: i.portion?.trim() || null })),
    calories: num(e.calories, 5000),
    protein: num(e.protein, 500),
    carbs: num(e.carbs, 1000),
    fat: num(e.fat, 500),
    confidence: e.confidence === 'high' || e.confidence === 'medium' ? e.confidence : 'low',
    note: e.note?.trim() || null,
  }
}

/** "1.25 L", "750 ml" */
export function formatMl(ml: number): string {
  return ml >= 1000 ? t('{n} L', { n: Math.round(ml / 10) / 100 }) : t('{n} ml', { n: Math.round(ml) })
}
