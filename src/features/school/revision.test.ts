import { describe, expect, it } from 'vitest'
import type { CalEvent, Task } from '../../types'
import {
  busyOn,
  firstFreeSlot,
  parseTopics,
  planRevision,
  revisionDays,
  revisionPrefix,
  revisionProgress,
  revisionTasks,
  sessionMinutes,
  sessionTitle,
  spreadSessions,
  suggestedSessions,
  topicsForSessions,
  topicsText,
  type Busy,
} from './revision'

// Monday 7 December 2026; the exam is on Monday 21 December.
const today = '2026-12-07'
const noBusy = () => [] as Busy[]

const base = {
  today,
  nowMinutes: 8 * 60,
  examDate: '2026-12-21',
  sessions: 8,
  length: 60,
  from: '09:00',
  until: '21:00',
  busy: noBusy,
}

describe('revisionDays', () => {
  it('runs up to the day before the exam, starting no earlier than today', () => {
    expect(revisionDays(today, '2026-12-10')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09'])
    const two = revisionDays(today, '2026-12-31')
    expect(two).toHaveLength(14)
    expect(two[0]).toBe('2026-12-17')
    expect(two.at(-1)).toBe('2026-12-30')
  })

  it('has no days for an exam today', () => {
    expect(revisionDays(today, today)).toEqual([])
  })
})

describe('suggestedSessions', () => {
  it('scales with the days, within sensible limits', () => {
    expect(suggestedSessions(0)).toBe(0)
    expect(suggestedSessions(1)).toBe(1)
    expect(suggestedSessions(3)).toBe(2)
    expect(suggestedSessions(14)).toBe(11)
    expect(suggestedSessions(40)).toBe(12)
  })
})

describe('spreadSessions', () => {
  it('puts more sessions near the exam', () => {
    const counts = spreadSessions(10, 10)
    expect(counts.reduce((a, b) => a + b, 0)).toBe(10)
    const firstHalf = counts.slice(0, 5).reduce((a, b) => a + b, 0)
    const secondHalf = counts.slice(5).reduce((a, b) => a + b, 0)
    expect(secondHalf).toBeGreaterThan(firstHalf)
    expect(counts.at(-1)).toBeGreaterThanOrEqual(1)
  })

  it('never goes over the daily limit and never plans more than fits', () => {
    expect(spreadSessions(2, 10, 3)).toEqual([3, 3])
    const counts = spreadSessions(3, 7, 3)
    expect(counts.every((n) => n <= 3)).toBe(true)
    expect(counts.reduce((a, b) => a + b, 0)).toBe(7)
  })

  it('handles nothing to do', () => {
    expect(spreadSessions(0, 5)).toEqual([])
    expect(spreadSessions(3, 0)).toEqual([0, 0, 0])
  })
})

describe('firstFreeSlot', () => {
  it('finds the first gap that keeps clear of busy times', () => {
    // Class 10:00–12:00: 9:00–10:00 would end right as it starts, so next is 12:15.
    expect(firstFreeSlot([{ start: 600, end: 720 }], 540, 1260, 60)).toBe(735)
    expect(firstFreeSlot([{ start: 660, end: 720 }], 540, 1260, 60)).toBe(540)
  })

  it('returns null when the day is full', () => {
    expect(firstFreeSlot([{ start: 500, end: 1300 }], 540, 1260, 60)).toBeNull()
  })
})

describe('parseTopics', () => {
  it('reads one topic per line, dropping bullets and numbers', () => {
    expect(parseTopics('- Limits\n2. Derivatives\n\n• Integrals ')).toEqual(['Limits', 'Derivatives', 'Integrals'])
  })

  it('reads a comma-separated line', () => {
    expect(parseTopics('Limits, Derivatives; Integrals')).toEqual(['Limits', 'Derivatives', 'Integrals'])
  })

  it('repeats a topic marked ×n', () => {
    expect(parseTopics('Limits ×2\nSeries x3\nProofs X1')).toEqual(['Limits', 'Limits (part 2)', 'Series', 'Series (part 2)', 'Series (part 3)', 'Proofs'])
    expect(topicsText([{ title: 'Limits', sessions: 2 }, { title: 'Series', sessions: 1 }])).toBe('Limits ×2\nSeries')
  })

  it('is empty for blank text', () => {
    expect(parseTopics('  \n ')).toEqual([])
  })
})

describe('topicsForSessions', () => {
  it('gives each session a topic, then reviews and a final review', () => {
    expect(topicsForSessions(4, ['Limits', 'Derivatives'])).toEqual(['Limits', 'Derivatives', 'Review: Limits', 'Final review'])
  })

  it('shares topics out when there are more topics than sessions', () => {
    expect(topicsForSessions(2, ['A', 'B', 'C'])).toEqual(['A, B', 'C'])
  })

  it('is blank without topics', () => {
    expect(topicsForSessions(2, [' ', ''])).toEqual(['', ''])
  })
})

describe('planRevision', () => {
  it('plans every session in the study window, in order, before the exam', () => {
    const plan = planRevision(base)
    expect(plan.days).toBe(14)
    expect(plan.unplaced).toBe(0)
    expect(plan.sessions).toHaveLength(8)
    for (const s of plan.sessions) {
      expect(s.date < '2026-12-21').toBe(true)
      expect(s.start >= '09:00' && s.end <= '21:00').toBe(true)
    }
    const keys = plan.sessions.map((s) => `${s.date} ${s.start}`)
    expect([...keys].sort()).toEqual(keys)
    expect(plan.sessions.at(-1)!.date).toBe('2026-12-20')
  })

  it('works around busy times', () => {
    const busy = (): Busy[] => [{ start: 9 * 60, end: 17 * 60 }]
    const plan = planRevision({ ...base, busy })
    expect(plan.sessions.every((s) => s.start >= '17:15')).toBe(true)
  })

  it('starts today only after now', () => {
    const plan = planRevision({ ...base, examDate: '2026-12-08', sessions: 1, nowMinutes: 14 * 60 + 5 })
    expect(plan.sessions).toEqual([{ date: today, start: '14:30', end: '15:30', topic: '' }])
  })

  it('moves sessions to other days when a day is full, and counts what doesn’t fit', () => {
    const busy = (day: string): Busy[] => (day === '2026-12-09' ? [{ start: 0, end: 1440 }] : [])
    const plan = planRevision({ ...base, examDate: '2026-12-10', nowMinutes: 0, sessions: 4 })
    expect(plan.sessions).toHaveLength(4)
    const blocked = planRevision({ ...base, examDate: '2026-12-10', nowMinutes: 0, sessions: 4, busy })
    expect(blocked.sessions.some((s) => s.date === '2026-12-09')).toBe(false)
    expect(blocked.sessions).toHaveLength(4)
    const tooMany = planRevision({ ...base, examDate: '2026-12-09', nowMinutes: 0, sessions: 9, perDay: 3 })
    expect(tooMany.sessions).toHaveLength(6)
    expect(tooMany.unplaced).toBe(3)
  })

  it('labels sessions with topics in order', () => {
    const plan = planRevision({ ...base, sessions: 3, topics: ['Limits', 'Series', 'Integrals'] })
    expect(plan.sessions.map((s) => s.topic)).toEqual(['Limits', 'Series', 'Integrals'])
  })

  it('has nothing to plan for an exam today', () => {
    expect(planRevision({ ...base, examDate: today })).toEqual({ sessions: [], unplaced: 8, days: 0 })
  })
})

const ev = (over: Partial<CalEvent>): CalEvent => ({ id: 'e1', title: 'Class', date: '2026-12-07', start: '10:00', end: '11:30', color: 'teal', createdAt: 0, updatedAt: 0, ...over })
const task = (over: Partial<Task>): Task => ({ id: 't', title: 'x', priority: 0, done: 0, createdAt: 0, updatedAt: 0, ...over })

describe('busyOn', () => {
  it('collects timed events, weekly classes, exams and other revision sessions', () => {
    const events = [ev({}), ev({ id: 'e2', date: '2026-11-30', repeat: 'weekly', start: '14:00', end: undefined }), ev({ id: 'allday', start: undefined, end: undefined })]
    const exams = [{ id: 'x2', date: '2026-12-07', time: '16:00' }]
    const tasks = [
      task({ id: 'rev-x2-a-0', due: '2026-12-07', dueTime: '18:00', notes: '45 min · for Final' }),
      task({ id: 'rev-x1-a-0', due: '2026-12-07', dueTime: '19:00' }),
      task({ id: 'other', due: '2026-12-07', dueTime: '20:00' }),
    ]
    expect(busyOn('2026-12-07', { events, exams, tasks, skipPrefix: 'rev-x1-' })).toEqual([
      { start: 600, end: 690 },
      { start: 840, end: 900 },
      { start: 960, end: 1080 },
      { start: 1080, end: 1125 },
    ])
  })
})

describe('revision tasks', () => {
  const exam = { id: 'x1', title: 'Midterm', date: '2026-12-21' }

  it('become tasks in the list, with a time and the length in the notes', () => {
    const tasks = revisionTasks(exam, { name: 'Calculus', code: 'MATH101' }, [{ date: '2026-12-10', start: '18:00', end: '18:45', topic: 'Limits' }], {
      listId: 'L',
      now: 1000,
      stamp: 'abc',
    })
    expect(tasks).toEqual([
      {
        id: 'rev-x1-abc-0',
        title: 'Revise MATH101: Limits',
        notes: '45 min · for Midterm on Mon 21 Dec',
        listId: 'L',
        due: '2026-12-10',
        dueTime: '18:00',
        priority: 2,
        done: 0,
        createdAt: 1000,
        updatedAt: 1000,
      },
    ])
    expect(sessionMinutes(tasks[0])).toBe(45)
    expect(tasks[0].id.startsWith(revisionPrefix('x1'))).toBe(true)
  })

  it('has sensible titles without a course or topic', () => {
    expect(sessionTitle(exam, undefined, '')).toBe('Revise for Midterm')
    expect(sessionTitle(exam, { name: 'Calculus' }, '')).toBe('Revise for Calculus Midterm')
  })

  it('counts progress per exam', () => {
    const tasks = [task({ id: 'rev-x1-a-0', done: 1 }), task({ id: 'rev-x1-a-1' }), task({ id: 'rev-x11-a-0', done: 1 })]
    expect(revisionProgress('x1', tasks)).toEqual({ done: 1, total: 2 })
  })
})
