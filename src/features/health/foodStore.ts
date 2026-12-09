import { removeWithUndo, toast } from '../../components/Toast'
import { db, deleteOwn, getOwn, newId, putOwn } from '../../db'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import { usePref } from '../../lib/prefs'
import type { Meal } from '../../types'
import { DEFAULT_NUTRITION, NUTRITION_PREFS_ID, formatMl, waterId, type NutritionPrefs } from './food'

export function useNutritionPrefs() {
  return usePref<NutritionPrefs>(NUTRITION_PREFS_ID, DEFAULT_NUTRITION)
}

/** Adds (or with a negative amount takes away) water on a day. */
export async function addWater(date: string, ml: number): Promise<number> {
  const id = waterId(date)
  const total = await db.transaction('rw', db.water, async () => {
    const cur = await getOwn(db.water, id)
    const next = Math.max(0, Math.min(20_000, (cur?.ml ?? 0) + ml))
    if (next === 0) {
      if (cur) await deleteOwn(db.water, id)
    } else {
      await putOwn(db.water, { id, date, ml: next, updatedAt: Date.now() })
    }
    return next
  })
  haptic(ml > 0 ? 'light' : 'warning')
  return total
}

/** Water with an Undo, for the quick buttons. */
export async function addWaterWithUndo(date: string, ml: number): Promise<void> {
  const total = await addWater(date, ml)
  toast(t('+{amount} · {total} today', { amount: formatMl(ml), total: formatMl(total) }), { undo: () => addWater(date, -ml).then(() => undefined), ms: 4000 })
}

export type MealInput = Omit<Meal, 'id' | 'createdAt' | 'updatedAt'>

export async function saveMeal(input: MealInput, id?: string): Promise<void> {
  const now = Date.now()
  const prev = id ? await db.meals.get(id) : undefined
  const meal: Meal = { ...input, name: input.name.trim() || t('Meal'), id: id ?? newId(), createdAt: prev?.createdAt ?? now, updatedAt: now }
  for (const k of ['time', 'kind', 'calories', 'protein', 'carbs', 'fat', 'estimated'] as const) if (meal[k] === undefined || meal[k] === '' || meal[k] === false) delete meal[k]
  await db.meals.put(meal)
  haptic('success')
}

export async function deleteMeal(meal: Meal): Promise<void> {
  await removeWithUndo('meals', meal.id, t('{name} deleted', { name: meal.name }))
}
