import { describe, expect, it } from 'vitest'
import type { HealthDay } from '../../types'
import { average, dayOf, mergeHealthDays, series, weightChange } from './appleHealth'
import { cleanEstimate, dayTotals, formatMl, mealKindAt, readAmount, sortMeals } from './food'

describe('meals', () => {
  it('guesses the meal from the time', () => {
    expect(mealKindAt('07:30')).toBe('breakfast')
    expect(mealKindAt('12:15')).toBe('lunch')
    expect(mealKindAt('16:00')).toBe('snack')
    expect(mealKindAt('19:45')).toBe('dinner')
    expect(mealKindAt('23:30')).toBe('snack')
  })

  it('adds up the day, counting meals without calories', () => {
    expect(dayTotals([{ calories: 450, protein: 30.4 }, { calories: 620.6, protein: 41, carbs: 70, fat: 20 }, {}])).toEqual({
      calories: 1071,
      protein: 71,
      carbs: 70,
      fat: 20,
      meals: 3,
      missing: 1,
    })
  })

  it('sorts by time, untimed last', () => {
    const m = (time: string | undefined, createdAt: number) => ({ time, createdAt })
    expect(sortMeals([m(undefined, 1), m('19:00', 2), m('08:00', 3), m('08:00', 0)]).map((x) => x.createdAt)).toEqual([0, 3, 2, 1])
  })

  it('reads amounts', () => {
    expect(readAmount('450')).toBe(450)
    expect(readAmount('32,6')).toBe(33)
    expect(readAmount('')).toBeUndefined()
    expect(readAmount('-5')).toBeUndefined()
    expect(readAmount('abc')).toBeUndefined()
    expect(readAmount('99999', 5000)).toBe(5000)
  })

  it('tidies Claude’s estimate', () => {
    const e = cleanEstimate({
      name: '  Chicken wrap ',
      items: [{ name: 'Wrap', portion: ' 1 large ' }, { name: ' ', portion: null }],
      calories: 612.4,
      protein: -3,
      carbs: null,
      fat: 22.6,
      confidence: 'sure' as 'high',
      note: '',
    })
    expect(e).toEqual({ name: 'Chicken wrap', items: [{ name: 'Wrap', portion: '1 large' }], calories: 612, protein: null, carbs: null, fat: 23, confidence: 'low', note: null })
  })

  it('formats water', () => {
    expect(formatMl(750)).toBe('750 ml')
    expect(formatMl(1250)).toBe('1.25 L')
    expect(formatMl(2000)).toBe('2 L')
  })
})

describe('Apple Health days', () => {
  const day = (date: string, over: Partial<HealthDay> = {}): HealthDay => ({ id: `#hd-${date}`, date, source: 'apple', updatedAt: 0, ...over })

  it('files an entry under its date, or the day it arrived', () => {
    expect(dayOf({ date: '2026-12-01', at: 0 })).toBe('2026-12-01')
    expect(dayOf({ date: null, at: new Date(2026, 11, 9, 21, 30).getTime() })).toBe('2026-12-09')
    expect(dayOf({ date: 'nonsense', at: new Date(2026, 11, 9, 21, 30).getTime() })).toBe('2026-12-09')
  })

  it('merges new numbers over saved ones, keeping the rest', () => {
    const existing = new Map([['#hd-2026-12-08', day('2026-12-08', { steps: 4000, weightKg: 70.2 })]])
    const merged = mergeHealthDays(
      [
        { id: 'b', date: '2026-12-08', steps: 9000, at: 2 },
        { id: 'a', date: '2026-12-08', steps: 8000, restingHr: 55, at: 1 },
        { id: 'c', date: '2026-12-09', sleepHours: 7.5, at: 3 },
      ],
      existing,
      99,
    )
    expect(merged).toEqual([
      { id: '#hd-2026-12-08', date: '2026-12-08', steps: 9000, weightKg: 70.2, restingHr: 55, source: 'apple', updatedAt: 99 },
      { id: '#hd-2026-12-09', date: '2026-12-09', sleepHours: 7.5, source: 'apple', updatedAt: 99 },
    ])
  })

  it('makes a series with gaps, an average and a change', () => {
    const days = [day('2026-12-07', { steps: 5000, weightKg: 71 }), day('2026-12-09', { steps: 7000, weightKg: 70.4 })]
    const s = series(days, 'steps', '2026-12-09', 3)
    expect(s).toEqual([
      { date: '2026-12-07', value: 5000 },
      { date: '2026-12-08', value: null },
      { date: '2026-12-09', value: 7000 },
    ])
    expect(average(s.map((p) => p.value))).toBe(6000)
    expect(average([null])).toBeNull()
    expect(weightChange(series(days, 'weightKg', '2026-12-09', 7))).toBe(-0.6)
    expect(weightChange([{ value: 70 }])).toBeNull()
  })
})
