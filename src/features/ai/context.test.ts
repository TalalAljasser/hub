import { describe, expect, it } from 'vitest'
import type { CalEvent, Exam, Expense, Goal, Habit, HabitLog, JournalEntry, Task } from '../../types'
import {
  clip,
  dayEvents,
  goalLines,
  habitLines,
  makeRefs,
  moneyLines,
  moodLines,
  oneOffEvents,
  pickTasks,
  renderSections,
  repeatingEvents,
  taskLine,
  upcomingExams,
  weatherLines,
  whoopLines,
} from './context'

const today = '2026-12-09'
const task = (over: Partial<Task>): Task => ({ id: over.title ?? 'x', title: 'x', priority: 0, done: 0, createdAt: 1, updatedAt: 1, ...over })
const event = (over: Partial<CalEvent>): CalEvent => ({ id: over.title ?? 'e', title: 'e', date: today, color: 'teal', createdAt: 1, updatedAt: 1, ...over })

describe('basics', () => {
  it('renders sections and leaves empty ones out', () => {
    expect(
      renderSections([
        { title: 'Today', lines: ['a', 'b'] },
        { title: 'Empty', lines: [] },
        { title: 'Money', lines: ['c'] },
      ]),
    ).toBe('## Today\n- a\n- b\n\n## Money\n- c')
  })
  it('clips to one short line', () => {
    expect(clip('  one\n two  ', 20)).toBe('one two')
    expect(clip('abcdefghij', 5)).toBe('abcd…')
    expect(clip(undefined, 5)).toBe('')
  })
})

describe('events', () => {
  const events = [
    event({ title: 'Lecture', date: '2026-12-07', start: '10:00', end: '11:00', repeat: 'weekly', courseId: 'c1' }),
    event({ title: 'Dentist', date: '2026-12-09', start: '15:00', location: 'High Street' }),
    event({ title: 'Party', date: '2026-12-20' }),
    event({ title: 'Old', date: '2026-11-01' }),
  ]
  it('lists one day, repeating ones included, in time order', () => {
    expect(dayEvents(events, '2026-12-14')).toEqual(['10:00–11:00 · Lecture (class)'])
    expect(dayEvents(events, today)).toEqual(['15:00 · Dentist · at High Street'])
  })
  it('lists one-off events ahead with their dates', () => {
    expect(oneOffEvents(events, today, 30)).toEqual(['Wed 2026-12-09 15:00 · Dentist · at High Street', 'Sun 2026-12-20 all day · Party'])
  })
  it('lists repeating events once with their rule', () => {
    expect(repeatingEvents(events, today)).toEqual(['Every Monday 10:00–11:00 · Lecture (class)'])
    expect(repeatingEvents([{ ...events[0], repeatUntil: '2026-12-01' }], today)).toEqual([])
  })
})

describe('tasks', () => {
  const tasks = [
    task({ title: 'Later', due: '2026-12-30' }),
    task({ title: 'Undated high', priority: 3 }),
    task({ title: 'Overdue', due: '2026-12-01' }),
    task({ title: 'Today', due: today, dueTime: '09:00', energy: 'high', status: 'doing' }),
    task({ title: 'Done', due: today, done: 1 }),
    task({ title: 'Sub', due: today, parentId: 'x' }),
    task({ title: 'Undated low' }),
  ]
  it('picks overdue and soon first, then undated by priority', () => {
    expect(pickTasks(tasks, today, 7, 10).map((t) => t.title)).toEqual(['Overdue', 'Today', 'Undated high', 'Undated low'])
    expect(pickTasks(tasks, today, 7, 2)).toHaveLength(2)
  })
  it('gives short refs both ways', () => {
    const refs = makeRefs([{ id: 'a' }, { id: 'b' }])
    expect(refs.ids).toEqual({ t1: 'a', t2: 'b' })
    expect(refs.refOf.b).toBe('t2')
  })
  it('describes a task in one line', () => {
    expect(taskLine(tasks[3], [], today, 't1')).toBe('[t1] Today · due Wed 2026-12-09 09:00 (today) · high energy · in progress')
    expect(taskLine({ ...tasks[2], priority: 2, listId: 'l1' }, [{ id: 'l1', name: 'Home' }], today)).toBe('Overdue · due Tue 2026-12-01 (overdue) · medium priority · list Home')
  })
})

describe('school, habits and mood', () => {
  it('lists exams ahead with a countdown', () => {
    const exams: Exam[] = [
      { id: '1', title: 'Maths', date: '2026-12-10', time: '09:30', courseId: 'c', createdAt: 1, updatedAt: 1 },
      { id: '2', title: 'Past', date: '2026-12-01', createdAt: 1, updatedAt: 1 },
      { id: '3', title: 'Far', date: '2027-06-01', createdAt: 1, updatedAt: 1 },
    ]
    expect(upcomingExams(exams, [{ id: 'c', name: 'Calculus', code: 'MATH1' }], today, 60)).toEqual(['Thu 2026-12-10 09:30 (tomorrow) · Maths · MATH1 Calculus'])
  })
  it('sums up habits', () => {
    const habits: Habit[] = [{ id: 'h', name: 'Read', color: 'teal', target: 1, order: 0, archived: 0, createdAt: 1, updatedAt: 1 }]
    const logs: HabitLog[] = ['2026-12-09', '2026-12-08', '2026-12-06'].map((date) => ({ id: `h:${date}`, habitId: 'h', date, count: 1, updatedAt: 1 }))
    expect(habitLines(habits, logs, today)).toEqual(['Read: today 1/1 · streak 2 days · met 3 of the last 7 days'])
  })
  it('sums up mood with the latest words', () => {
    const entries: JournalEntry[] = [
      { id: 'a', date: '2026-12-08', mood: 4, text: 'Nice walk', createdAt: 1, updatedAt: 1 },
      { id: 'b', date: '2026-12-09', mood: 2, text: '', createdAt: 1, updatedAt: 1 },
    ]
    expect(moodLines(entries, today, 30, 5)).toEqual([
      'Average mood 3.0 out of 5 over 2 days with a mood (1 awful … 5 great)',
      '2 journal entries in the last 30 days',
      'Wed 9 Dec: mood 2 (bad)',
      'Tue 8 Dec: mood 4 (good) · “Nice walk”',
    ])
    expect(moodLines([], today)).toEqual([])
  })
})

describe('whoop and weather', () => {
  it('only uses fresh Whoop numbers', () => {
    const w = {
      connected: true,
      configured: true,
      workouts: [],
      updatedAt: 1,
      recovery: { score: 28, hrv: 40.4, rhr: 58, date: '2026-12-09T06:00:00.000Z' },
      sleep: { hours: 6.5, performance: 71, date: '2026-12-01T06:00:00.000Z' },
    }
    expect(whoopLines(w, today)).toEqual(['Recovery 28% (red) · HRV 40 ms · resting HR 58'])
    expect(whoopLines({ ...w, connected: false }, today)).toEqual([])
  })
  it('only uses recent weather', () => {
    const w = { temp: 7, code: 61, isDay: true, high: 9, low: 3, rain: 80, lat: 0, lng: 0, fetchedAt: 1000, days: [] }
    expect(weatherLines(w, 6 * 3_600_000, 2000)[0]).toMatch(/^Now 7°C, .* · today 3–9°C · 80% chance of rain$/)
    expect(weatherLines(w, 1000, 5000)).toEqual([])
  })
})

describe('money and goals', () => {
  const ex = (amount: number, category: string, date = '2026-12-05'): Expense => ({ id: `${category}${amount}`, amount, currency: 'GBP', category, date, source: 'manual', createdAt: 1, updatedAt: 1 })
  it('compares spending with the budget', () => {
    const lines = moneyLines([ex(300, 'Groceries'), ex(150, 'Eating out')], [ex(200, 'Groceries', '2026-11-05')], { currency: 'GBP', budgets: { '': 900, 'Eating out': 100 } }, '2026-12', today, false)
    expect(lines[0]).toContain('day 9 of 31')
    expect(lines[0]).toContain('(50% used)')
    expect(lines.some((l) => l.startsWith('Over budget: Eating out'))).toBe(true)
    expect(lines[lines.length - 1]).toMatch(/^Last month: spent /)
    expect(moneyLines([], [], { currency: 'GBP', budgets: {} }, '2026-12', today)).toEqual([])
  })
  it('shows goal progress', () => {
    const goals: Goal[] = [
      { id: 'g1', title: 'Run 100 km', measure: 'number', current: 40, goal: 100, unit: 'km', color: 'teal', done: 0, order: 0, target: '2027-03-01', createdAt: 1, updatedAt: 1 },
      { id: 'g2', title: 'Finish thesis', measure: 'tasks', listIds: ['l'], color: 'teal', done: 0, order: 1, createdAt: 1, updatedAt: 1 },
      { id: 'g3', title: 'Done one', measure: 'tasks', color: 'teal', done: 1, order: 2, createdAt: 1, updatedAt: 1 },
    ]
    const tasks = [{ goalId: 'g2', done: 1 as const }, { listId: 'l', done: 0 as const }, { done: 0 as const }]
    expect(goalLines(goals, tasks, [])).toEqual(['Run 100 km · 40 of 100 km · by 2027-03-01', 'Finish thesis · 1 of 2 tasks done'])
  })
})
