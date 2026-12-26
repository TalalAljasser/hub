import { describe, expect, it } from 'vitest'
import type { Routine, RoutineLog } from '../../types'
import { doneSteps, dueRoutine, progressOf, remapDone, routineStreak, toggleStep } from './routines'

const at = (hhmm: string) => new Date(`2026-12-09T${hhmm}:00`)
function routine(id: string, when: Routine['when'], steps = ['a', 'b', 'c'], extra: Partial<Routine> = {}): Routine {
  return { id, name: id, when, steps, color: 'amber', order: 0, archived: 0, createdAt: 0, updatedAt: 0, ...extra }
}
const log = (routineId: string, date: string, done: number[]): RoutineLog => ({ id: `${routineId}:${date}`, routineId, date, done, updatedAt: 0 })

describe('routines', () => {
  it('finds the routine whose time it is', () => {
    const list = [routine('m', 'morning'), routine('e', 'evening'), routine('x', 'any')]
    expect(dueRoutine(list, [], at('07:00'))?.id).toBe('m')
    expect(dueRoutine(list, [], at('14:00'))).toBeNull()
    expect(dueRoutine(list, [], at('21:00'))?.id).toBe('e')
  })

  it('skips one that is finished, archived or empty', () => {
    expect(dueRoutine([routine('m', 'morning')], [log('m', '2026-12-09', [0, 1, 2])], at('07:00'))).toBeNull()
    expect(dueRoutine([routine('m', 'morning', ['a'], { archived: 1 })], [], at('07:00'))).toBeNull()
    expect(dueRoutine([routine('m', 'morning', [])], [], at('07:00'))).toBeNull()
  })

  it('counts progress, ignoring ticks on removed steps', () => {
    const r = routine('m', 'morning', ['a', 'b'])
    expect(doneSteps(r, { done: [1, 4, 1] })).toEqual([1])
    expect(progressOf(r, { done: [0, 1] })).toEqual({ done: 2, total: 2, complete: true })
    expect(progressOf(r, undefined)).toEqual({ done: 0, total: 2, complete: false })
  })

  it('ticks and unticks steps', () => {
    expect(toggleStep([0, 2], 1)).toEqual([0, 1, 2])
    expect(toggleStep([0, 1, 2], 1)).toEqual([0, 2])
  })

  it('counts a streak back from today, or yesterday while today is open', () => {
    const r = routine('m', 'morning', ['a'])
    const logs = [log('m', '2026-12-06', [0]), log('m', '2026-12-07', [0]), log('m', '2026-12-08', [0])]
    expect(routineStreak(r, logs, '2026-12-09')).toBe(3)
    expect(routineStreak(r, [...logs, log('m', '2026-12-09', [0])], '2026-12-09')).toBe(4)
    expect(routineStreak(r, [log('m', '2026-12-07', [0])], '2026-12-09')).toBe(0)
  })

  it('judges a past day by the steps it had then', () => {
    const r = routine('m', 'morning', ['a', 'b'])
    const then = { ...log('m', '2026-12-08', [0]), total: 1 }
    expect(routineStreak(r, [then], '2026-12-09')).toBe(1)
    // Today is always judged by today's steps.
    expect(routineStreak(r, [then, { ...log('m', '2026-12-09', [0]), total: 1 }], '2026-12-09')).toBe(1)
    // A half-done day stays half-done when a step is removed.
    expect(routineStreak(routine('m', 'morning', ['a']), [{ ...log('m', '2026-12-08', [0]), total: 2 }], '2026-12-09')).toBe(0)
  })

  it('keeps ticks on steps that survive an edit', () => {
    expect(remapDone(['a', 'b', 'c'], ['c', 'a', 'new'], [0, 2])).toEqual([0, 1])
    expect(remapDone(['a', 'b'], ['b'], [0])).toEqual([])
  })
})
