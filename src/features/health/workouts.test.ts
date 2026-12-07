import { describe, expect, it } from 'vitest'
import type { WhoopWorkout } from '../../lib/whoop'
import type { Workout, WorkoutTemplate } from '../../types'
import {
  bestSets,
  daysAgo,
  draftSetToSet,
  draftSets,
  formatSet,
  groupByExercise,
  newDraft,
  nextTemplate,
  parseNum,
  previousSets,
  setToDraft,
  totalVolume,
  whoopOn,
} from './workouts'

const tpl = (id: string, name: string, createdAt: number): WorkoutTemplate => ({
  id,
  name,
  exercises: [],
  createdAt,
  updatedAt: createdAt,
})

const push = tpl('push', 'Push', 1)
const pull = tpl('pull', 'Pull', 2)
const legs = tpl('legs', 'Legs', 3)

const workout = (over: Partial<Workout>): Workout => ({
  id: over.id ?? 'w',
  date: '2026-12-07',
  name: 'Workout',
  sets: [],
  createdAt: 0,
  updatedAt: 0,
  ...over,
})

describe('volume and best sets', () => {
  const sets = [
    { exercise: 'Bench press', reps: 8, weight: 60 },
    { exercise: 'Bench press', reps: 6, weight: 65 },
    { exercise: 'Bench press', reps: 8, weight: 65 },
    { exercise: 'Pull-up', reps: 10 },
    { exercise: 'pull-up', reps: 12 },
  ]

  it('adds up reps × weight, ignoring unweighted sets', () => {
    expect(totalVolume(sets)).toBe(8 * 60 + 6 * 65 + 8 * 65)
    expect(totalVolume([])).toBe(0)
  })

  it('groups by exercise, ignoring case', () => {
    const g = groupByExercise(sets)
    expect(g.map((x) => x.exercise)).toEqual(['Bench press', 'Pull-up'])
    expect(g[1].sets).toHaveLength(2)
  })

  it('picks the heaviest set, then the most reps', () => {
    expect(bestSets(sets)).toEqual([
      { exercise: 'Bench press', reps: 8, weight: 65 },
      { exercise: 'pull-up', reps: 12 },
    ])
  })

  it('formats sets', () => {
    expect(formatSet({ exercise: 'x', reps: 8, weight: 62.5 })).toBe('8 × 62.5 kg')
    expect(formatSet({ exercise: 'x', reps: 12 })).toBe('12 reps')
  })
})

describe('previousSets', () => {
  it('uses the most recent workout that had the exercise', () => {
    const ws = [
      workout({ id: 'a', date: '2026-12-01', sets: [{ exercise: 'Squat', reps: 5, weight: 100 }] }),
      workout({ id: 'b', date: '2026-12-04', sets: [{ exercise: 'Squat', reps: 5, weight: 105 }, { exercise: 'Squat', reps: 4, weight: 105 }] }),
      workout({ id: 'c', date: '2026-12-06', sets: [{ exercise: 'Bench press', reps: 8, weight: 60 }] }),
    ]
    expect(previousSets(ws, 'squat')).toEqual([
      { exercise: 'Squat', reps: 5, weight: 105 },
      { exercise: 'Squat', reps: 4, weight: 105 },
    ])
    expect(previousSets(ws, 'Deadlift')).toEqual([])
  })

  it('breaks same-day ties by when the workout was saved', () => {
    const ws = [
      workout({ id: 'a', createdAt: 1, sets: [{ exercise: 'Squat', reps: 5, weight: 100 }] }),
      workout({ id: 'b', createdAt: 2, sets: [{ exercise: 'Squat', reps: 3, weight: 110 }] }),
    ]
    expect(previousSets(ws, 'Squat')[0].weight).toBe(110)
  })
})

describe('nextTemplate', () => {
  const templates = [legs, push, pull]

  it('is nothing without templates', () => {
    expect(nextTemplate([], [])).toBeUndefined()
  })

  it('starts with the first template made', () => {
    expect(nextTemplate(templates, [])?.name).toBe('Push')
  })

  it('goes to the one after the last used', () => {
    expect(nextTemplate(templates, [workout({ templateId: 'push', date: '2026-12-05' })])?.name).toBe('Pull')
    expect(
      nextTemplate(templates, [workout({ templateId: 'push', date: '2026-12-05' }), workout({ templateId: 'pull', date: '2026-12-06' })])?.name,
    ).toBe('Legs')
  })

  it('wraps round after the last', () => {
    expect(nextTemplate(templates, [workout({ templateId: 'legs' })])?.name).toBe('Push')
  })

  it('matches by name and skips workouts from no template', () => {
    const ws = [workout({ name: 'pull', date: '2026-12-04' }), workout({ name: 'Cardio', date: '2026-12-06' })]
    expect(nextTemplate(templates, ws)?.name).toBe('Legs')
  })
})

describe('daysAgo', () => {
  it('says today, yesterday or n days ago', () => {
    expect(daysAgo('2026-12-07', '2026-12-07')).toBe('today')
    expect(daysAgo('2026-12-06', '2026-12-07')).toBe('yesterday')
    expect(daysAgo('2026-11-30', '2026-12-07')).toBe('7 days ago')
  })
})

describe('whoopOn', () => {
  const w = (id: string, start: string): WhoopWorkout => ({ id, sport: 'Weightlifting', start, end: start, strain: 10 })

  it('finds Whoop workouts that started on a local day', () => {
    const local = new Date(2026, 11, 7, 18, 30).toISOString()
    const before = new Date(2026, 11, 6, 23, 50).toISOString()
    const found = whoopOn([w('a', local), w('b', before), w('c', 'not a date')], '2026-12-07')
    expect(found.map((x) => x.id)).toEqual(['a'])
  })
})

describe('drafts', () => {
  it('starts from a template with its exercises', () => {
    const d = newDraft({ ...push, exercises: ['Bench press', 'Dips'] }, new Date(2026, 11, 7, 18, 0))
    expect(d.name).toBe('Push')
    expect(d.templateId).toBe('push')
    expect(d.date).toBe('2026-12-07')
    expect(d.exercises).toEqual([
      { name: 'Bench press', sets: [] },
      { name: 'Dips', sets: [] },
    ])
  })

  it('starts empty without a template', () => {
    const d = newDraft(undefined, new Date(2026, 11, 7))
    expect(d.name).toBe('Workout')
    expect(d.exercises).toEqual([])
  })

  it('parses numbers with a dot or a comma', () => {
    expect(parseNum('62.5')).toBe(62.5)
    expect(parseNum('62,5')).toBe(62.5)
    expect(parseNum(' ')).toBeNaN()
    expect(parseNum('abc')).toBeNaN()
  })

  it('turns inputs into sets, skipping ones without reps', () => {
    expect(draftSetToSet('Squat', { reps: '5', weight: '100' })).toEqual({ exercise: 'Squat', reps: 5, weight: 100 })
    expect(draftSetToSet('Pull-up', { reps: '10', weight: '' })).toEqual({ exercise: 'Pull-up', reps: 10 })
    expect(draftSetToSet('Squat', { reps: '', weight: '100' })).toBeNull()
    expect(draftSetToSet('Squat', { reps: '0', weight: '100' })).toBeNull()
  })

  it('collects every filled set and skips unnamed exercises', () => {
    const sets = draftSets({
      name: 'Push',
      date: '2026-12-07',
      startedAt: 0,
      exercises: [
        { name: ' Bench press ', sets: [{ reps: '8', weight: '60' }, { reps: '', weight: '' }] },
        { name: '', sets: [{ reps: '8', weight: '20' }] },
        { name: 'Dips', sets: [{ reps: '12', weight: '' }] },
      ],
    })
    expect(sets).toEqual([
      { exercise: 'Bench press', reps: 8, weight: 60 },
      { exercise: 'Dips', reps: 12 },
    ])
  })

  it('turns a set back into inputs', () => {
    expect(setToDraft({ exercise: 'x', reps: 8, weight: 62.5 })).toEqual({ reps: '8', weight: '62.5' })
    expect(setToDraft({ exercise: 'x', reps: 8 })).toEqual({ reps: '8', weight: '' })
  })
})
