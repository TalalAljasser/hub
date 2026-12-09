import { describe, expect, it } from 'vitest'
import type { Task } from '../../types'
import { markForToday, reviewId, reviewWeek, taskStreak, withMark, type DayMark } from './streak'

const now = new Date('2026-12-09T18:00:00')
const today = '2026-12-09'
let n = 0
function task(extra: Partial<Task>): Task {
  return { id: `t${n++}`, title: 't', priority: 0, done: 0, createdAt: 0, updatedAt: 0, ...extra }
}

describe('markForToday', () => {
  it('is cleared when everything due is done and something was ticked today', () => {
    const tasks = [task({ due: today, done: 1, completedAt: new Date('2026-12-09T09:00:00').getTime() }), task({ due: '2026-12-12' })]
    expect(markForToday(tasks, today, now)).toBe('cleared')
  })
  it('is nothing while a task due today (or overdue) is open', () => {
    expect(markForToday([task({ due: today })], today, now)).toBeNull()
    expect(markForToday([task({ due: '2026-12-01' })], today, now)).toBeNull()
  })
  it('is free when nothing was due', () => {
    expect(markForToday([task({ due: '2026-12-12' })], today, now)).toBe('free')
  })
  it('counts a repeating task ticked today (it moved on to its next date)', () => {
    expect(markForToday([task({ due: '2026-12-10', repeat: 'daily', completedAt: new Date('2026-12-09T08:00:00').getTime() })], today, now)).toBe('cleared')
  })
})

describe('taskStreak', () => {
  const days: Record<string, DayMark> = { '2026-12-05': 'cleared', '2026-12-06': 'free', '2026-12-07': 'cleared', '2026-12-08': 'cleared' }
  it('counts cleared days in a row; free days bridge them', () => {
    expect(taskStreak(days, today)).toBe(3)
    expect(taskStreak({ ...days, [today]: 'cleared' }, today)).toBe(4)
  })
  it('breaks on a day with nothing marked', () => {
    expect(taskStreak({ '2026-12-07': 'cleared' }, today)).toBe(0)
  })
})

describe('withMark', () => {
  it('sets or clears today and drops very old days', () => {
    expect(withMark({ '2025-01-01': 'cleared', '2026-12-08': 'free' }, today, 'cleared')).toEqual({ '2026-12-08': 'free', [today]: 'cleared' })
    expect(withMark({ [today]: 'free' }, today, null)).toEqual({})
  })
})

describe('reviewWeek', () => {
  it('is the week ending on Sunday, and still on Monday morning', () => {
    expect(reviewWeek(new Date('2026-12-13T19:00:00'))).toBe('2026-12-07')
    expect(reviewWeek(new Date('2026-12-14T09:00:00'))).toBe('2026-12-07')
    expect(reviewWeek(new Date('2026-12-14T13:00:00'))).toBeNull()
    expect(reviewWeek(new Date('2026-12-09T09:00:00'))).toBeNull()
    expect(reviewId('2026-12-07')).toBe('rv-2026-12-07')
  })
})
