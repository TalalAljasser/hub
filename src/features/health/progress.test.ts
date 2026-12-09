import { describe, expect, it } from 'vitest'
import type { Workout, WorkoutSet } from '../../types'
import { e1rm, exerciseProgress, newRecords, personalRecords, platesFor } from './progress'

const w = (date: string, sets: WorkoutSet[], createdAt = 0): Workout => ({ id: date + createdAt, date, name: 'Push', sets, createdAt, updatedAt: 0 })
const set = (exercise: string, reps: number, weight?: number): WorkoutSet => (weight ? { exercise, reps, weight } : { exercise, reps })

describe('e1rm', () => {
  it('uses Epley, and one rep is the weight itself', () => {
    expect(e1rm(100, 1)).toBe(100)
    expect(e1rm(100, 5)).toBe(116.7)
    expect(e1rm(60, 10)).toBe(80)
    expect(e1rm(undefined, 10)).toBe(0)
    expect(e1rm(100, 0)).toBe(0)
  })
})

const history = [
  w('2026-11-01', [set('Bench press', 8, 60), set('Bench press', 6, 65), set('Pull-up', 8)]),
  w('2026-11-08', [set('bench press ', 5, 70), set('Pull-up', 10), set('Squat', 5, 100)]),
  w('2026-11-15', [set('Bench press', 10, 65)]),
]

describe('personalRecords', () => {
  it('finds the heaviest set, best estimated max and most reps per exercise', () => {
    const recs = personalRecords(history)
    expect(recs.map((r) => r.exercise)).toEqual(['Bench press', 'Pull-up', 'Squat'])
    const bench = recs[0]
    expect(bench.best).toEqual({ weight: 70, reps: 5, date: '2026-11-08' })
    // 65 × 10 (86.7) beats 70 × 5 (81.7).
    expect(bench.bestE1rm).toEqual({ value: 86.7, weight: 65, reps: 10, date: '2026-11-15' })
    expect(bench.workouts).toBe(3)
    expect(recs[1].mostReps).toEqual({ reps: 10, date: '2026-11-08' })
    expect(recs[1].best).toBeUndefined()
  })

  it('is empty with no workouts', () => {
    expect(personalRecords([])).toEqual([])
  })
})

describe('exerciseProgress', () => {
  it('has one point per day, oldest first', () => {
    const extra = w('2026-11-15', [set('Bench press', 3, 75)], 1)
    expect(exerciseProgress([...history, extra], 'BENCH PRESS')).toEqual([
      { date: '2026-11-01', e1rm: 78, top: 65, reps: 8, volume: 870 },
      { date: '2026-11-08', e1rm: 81.7, top: 70, reps: 5, volume: 350 },
      { date: '2026-11-15', e1rm: 86.7, top: 75, reps: 10, volume: 875 },
    ])
  })
})

describe('newRecords', () => {
  it('spots a heavier set, a better estimated max and more reps', () => {
    const recs = newRecords(history, [set('Bench press', 2, 72.5), set('Squat', 8, 100), set('Pull-up', 12), set('Deadlift', 5, 140)])
    expect(recs.map((r) => [r.exercise, r.kind])).toEqual([
      ['Bench press', 'weight'],
      ['Pull-up', 'reps'],
      ['Squat', 'e1rm'],
    ])
    expect(recs[0].text).toBe('Bench press: 72.5 kg × 2, your heaviest yet')
  })

  it('has none when nothing beats the old best', () => {
    expect(newRecords(history, [set('Bench press', 5, 60)])).toEqual([])
  })
})

describe('platesFor', () => {
  it('loads each side with the fewest plates', () => {
    expect(platesFor(100)).toEqual({ perSide: [25, 15], total: 100, off: 0 })
    expect(platesFor(62.5)).toEqual({ perSide: [20, 1.25], total: 62.5, off: 0 })
    expect(platesFor(142.5)).toEqual({ perSide: [25, 25, 10, 1.25], total: 142.5, off: 0 })
  })

  it('gets as close as it can without going over', () => {
    expect(platesFor(101)).toEqual({ perSide: [25, 15], total: 100, off: 1 })
  })

  it('handles other bars, and less than the bar', () => {
    expect(platesFor(35, 15)).toEqual({ perSide: [10], total: 35, off: 0 })
    expect(platesFor(15, 20)).toEqual({ perSide: [], total: 20, off: -5 })
  })
})
