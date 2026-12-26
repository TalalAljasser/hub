import { describe, expect, it } from 'vitest'
import type { Goal, Habit, HabitLog, Task, TaskList } from '../../types'
import { goalProgress, habitMetDays, habitWindow, linkedLists, linkedTasks, readNumber, sortGoals, targetLabel, type GoalData } from './logic'

const TODAY = '2026-12-09'
const NOW = new Date(2026, 11, 9, 12).getTime()

const goal = (over: Partial<Goal>): Goal => ({
  id: 'g',
  title: 'Goal',
  color: 'teal',
  measure: 'tasks',
  done: 0,
  order: 0,
  createdAt: NOW - 90 * 86_400_000,
  updatedAt: 0,
  ...over,
})

const task = (over: Partial<Task>): Task => ({ id: over.id ?? 't', title: 'T', priority: 0, done: 0, createdAt: 0, updatedAt: 0, ...over })
const list = (over: Partial<TaskList>): TaskList => ({ id: over.id ?? 'l', name: 'L', color: 'sky', createdAt: 0, ...over })
const habit = (over: Partial<Habit>): Habit => ({ id: over.id ?? 'h', name: 'H', color: 'lime', target: 1, order: 0, archived: 0, createdAt: 0, updatedAt: 0, ...over })
const log = (habitId: string, date: string, count = 1): HabitLog => ({ id: `${habitId}:${date}`, habitId, date, count, updatedAt: 0 })

const empty: GoalData = { tasks: [], lists: [], habits: [], habitLogs: [] }

describe('goals linked to tasks and projects', () => {
  const lists = [list({ id: 'p1', kind: 'project', goalId: 'g' }), list({ id: 'p2', kind: 'project' }), list({ id: 'p3', kind: 'project' })]
  const tasks = [
    task({ id: 'a', goalId: 'g', done: 1 }),
    task({ id: 'b', listId: 'p1' }),
    task({ id: 'c', listId: 'p1', done: 1 }),
    task({ id: 'd', listId: 'p2', done: 1 }),
    task({ id: 'e', listId: 'p3' }),
    task({ id: 'step', parentId: 'b', done: 1, goalId: 'g' }),
    task({ id: 'weekly', goalId: 'g', repeat: 'weekly' }),
  ]

  it('finds projects linked from either side', () => {
    expect(linkedLists(goal({ listIds: ['p3'] }), lists).map((l) => l.id)).toEqual(['p1', 'p3'])
  })

  it('counts linked tasks and tasks in linked projects, not steps or repeating ones', () => {
    expect(linkedTasks(goal({}), tasks, lists).map((t) => t.id)).toEqual(['a', 'b', 'c'])
    expect(goalProgress(goal({}), { ...empty, tasks, lists }, TODAY)).toEqual({ value: 2 / 3, label: '2 of 3 tasks done', empty: false })
  })

  it('says what to do when nothing is linked', () => {
    expect(goalProgress(goal({}), empty, TODAY)).toMatchObject({ value: 0, empty: true })
  })
})

describe('goals measured by a number', () => {
  it('counts up from zero', () => {
    expect(goalProgress(goal({ measure: 'number', current: 45, goal: 100, unit: 'km' }), empty, TODAY)).toEqual({ value: 0.45, label: '45 of 100 km', empty: false })
  })

  it('counts down from a starting point', () => {
    const g = goal({ measure: 'number', start: 90, current: 84, goal: 80, unit: 'kg' })
    expect(goalProgress(g, empty, TODAY).value).toBeCloseTo(0.6)
  })

  it('stays between 0 and 1, and asks for a target when there is none', () => {
    expect(goalProgress(goal({ measure: 'number', current: 150, goal: 100 }), empty, TODAY).value).toBe(1)
    expect(goalProgress(goal({ measure: 'number', current: -5, goal: 100 }), empty, TODAY).value).toBe(0)
    expect(goalProgress(goal({ measure: 'number' }), empty, TODAY)).toMatchObject({ empty: true, label: 'Set a target number' })
  })
})

describe('goals measured by habits', () => {
  const logs = [log('h', '2026-12-09'), log('h', '2026-12-08'), log('h', '2026-11-01'), log('w', '2026-12-09', 3), log('w', '2026-12-08', 8)]

  it('counts days a habit hit its target', () => {
    expect(habitMetDays(habit({ id: 'h' }), logs, TODAY, 30)).toBe(2)
    expect(habitMetDays(habit({ id: 'w', target: 8 }), logs, TODAY, 30)).toBe(1)
  })

  it('looks back 30 days, or less for a new goal (at least a week)', () => {
    expect(habitWindow(NOW - 90 * 86_400_000, TODAY)).toBe(30)
    expect(habitWindow(NOW - 9 * 86_400_000, TODAY)).toBe(10)
    expect(habitWindow(NOW, TODAY)).toBe(7)
  })

  it('averages the linked habits', () => {
    const g = goal({ measure: 'habit', habitIds: ['h', 'w', 'gone'] })
    const p = goalProgress(g, { ...empty, habits: [habit({ id: 'h' }), habit({ id: 'w', target: 8 })], habitLogs: logs }, TODAY)
    expect(p.value).toBeCloseTo((2 / 30 + 1 / 30) / 2)
    expect(p.label).toBe('5% of days · last 30 days')
    expect(goalProgress(goal({ measure: 'habit', habitIds: ['gone'] }), empty, TODAY)).toMatchObject({ empty: true })
  })
})

describe('goal helpers', () => {
  it('shows achieved goals as full', () => {
    expect(goalProgress(goal({ done: 1 }), empty, TODAY)).toEqual({ value: 1, label: 'Achieved', empty: false })
  })

  it('labels the target date', () => {
    expect(targetLabel('2026-12-18', TODAY)).toBe('By Fri 18 Dec · 9 days left')
    expect(targetLabel('2027-03-09', TODAY)).toBe('By 9 Mar 2027 · 3 months left')
    expect(targetLabel('2029-12-09', TODAY)).toBe('By 9 Dec 2029 · 3 years left')
    expect(targetLabel('2026-12-01', TODAY)).toBe('Target was Tue 1 Dec')
    expect(targetLabel(TODAY, TODAY)).toBe('By today')
  })

  it('sorts open goals by order, then achieved ones', () => {
    const goals = [goal({ id: 'done', done: 1 }), goal({ id: 'b', order: 2 }), goal({ id: 'a', order: 1 })]
    expect(sortGoals(goals).map((g) => g.id)).toEqual(['a', 'b', 'done'])
  })

  it('reads numbers typed either way', () => {
    expect(readNumber('1,250.5')).toBe(1250.5)
    expect(readNumber('72,5')).toBe(72.5)
    expect(readNumber(' 80 ')).toBe(80)
    expect(readNumber('abc')).toBeNull()
    expect(readNumber('')).toBeNull()
  })
})

describe('goal fixes', () => {
  it('leaves archived habits out of the average', () => {
    const data: GoalData = { ...empty, habits: [habit({ id: 'x' }), habit({ id: 'y', archived: 1 })], habitLogs: Array.from({ length: 30 }, (_, i) => log('x', new Date(Date.UTC(2026, 11, 9 - i)).toISOString().slice(0, 10))) }
    expect(goalProgress(goal({ measure: 'habit', habitIds: ['x', 'y'] }), data, TODAY).value).toBe(1)
    expect(goalProgress(goal({ measure: 'habit', habitIds: ['y'] }), data, TODAY).empty).toBe(true)
  })

  it('reads Arabic digits', () => {
    expect(readNumber('٢٠')).toBe(20)
    expect(readNumber('١٬٢٥٠٫٥')).toBe(1250.5)
  })
})
