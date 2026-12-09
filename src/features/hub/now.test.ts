import { describe, expect, it } from 'vitest'
import type { CalEvent, Exam, Task } from '../../types'
import { buildNow, todaysTasks, type NowInput } from './now'

const fmt = (t: string) => t
const at = (hhmm: string, day = '2026-12-09') => new Date(`${day}T${hhmm}:00`)

let n = 0
function ev(title: string, start?: string, end?: string, extra: Partial<CalEvent> = {}): CalEvent {
  return { id: `e${n++}`, title, date: '2026-12-09', start, end, color: 'sky', createdAt: 0, updatedAt: 0, ...extra }
}
function task(title: string, due?: string, extra: Partial<Task> = {}): Task {
  return { id: `t${n++}`, title, due, priority: 0, done: 0, createdAt: n, updatedAt: 0, ...extra }
}
function exam(title: string, time?: string, extra: Partial<Exam> = {}): Exam {
  return { id: `x${n++}`, title, date: '2026-12-09', time, createdAt: 0, updatedAt: 0, ...extra }
}

function input(now: Date, over: Partial<NowInput> = {}): NowInput {
  return { now, today: [], tomorrow: [], tasks: [], exams: [], fmt, ...over }
}

describe('buildNow', () => {
  it('shows what is happening now, with the room and what comes next', () => {
    const view = buildNow(
      input(at('10:15'), {
        today: [ev('Physics', '10:00', '11:30', { courseId: 'c1' }), ev('Lunch with Sam', '13:00', '14:00')],
        rooms: { c1: 'B12' },
      }),
    )
    expect(view.kind).toBe('live')
    expect(view.headline).toBe('Physics')
    expect(view.line1).toBe('Now until 11:30 · B12')
    expect(view.line2).toBe('Then Lunch with Sam at 13:00')
    expect(view.target).toEqual({ route: 'calendar', params: { d: '2026-12-09' } })
  })

  it('counts down to an event within the hour', () => {
    const view = buildNow(input(at('09:35'), { today: [ev('Maths', '10:00', '11:00', { location: 'Room 4' })] }))
    expect(view.kind).toBe('soon')
    expect(view.headline).toBe('Maths in 25 min')
    expect(view.line1).toBe('10:00 · Room 4')
  })

  it('puts a close prayer first, with the event underneath', () => {
    const view = buildNow(
      input(at('12:00'), {
        today: [ev('Seminar', '12:30', '13:30')],
        nextPrayer: { name: 'Dhuhr', time: at('12:10') },
      }),
    )
    expect(view.kind).toBe('prayer')
    expect(view.headline).toBe('Dhuhr in 10 min')
    expect(view.line1).toBe('12:10')
    expect(view.line2).toBe('Seminar in 30 min')
    expect(view.target).toEqual({ route: 'prayer' })
  })

  it('ignores a prayer that is still far off', () => {
    const view = buildNow(input(at('12:00'), { nextPrayer: { name: 'Asr', time: at('14:30') } }))
    expect(view.kind).toBe('clear')
  })

  it('shows the routine in the morning ahead of tasks', () => {
    const view = buildNow(
      input(at('07:30'), {
        tasks: [task('Essay', '2026-12-09')],
        routine: { id: 'r1', name: 'Morning routine', done: 2, total: 5, color: 'amber' },
      }),
    )
    expect(view.kind).toBe('routine')
    expect(view.line1).toBe('2 of 5 done · tap to carry on')
    expect(view.line2).toBe('To do: Essay')
    expect(view.target).toEqual({ sheet: 'routine', id: 'r1' })
  })

  it('shows the top task, how many more, and free time before the next event', () => {
    const view = buildNow(
      input(at('11:00'), {
        today: [ev('Study group', '15:00', '16:00')],
        tasks: [task('Read chapter 3', '2026-12-09'), task('Email tutor', '2026-12-09', { priority: 3 }), task('Later', '2026-12-12')],
      }),
    )
    expect(view.kind).toBe('task')
    expect(view.headline).toBe('Email tutor')
    expect(view.line1).toBe('Due today · 1 more')
    expect(view.line2).toBe('Free until 15:00')
  })

  it('says when a task is overdue', () => {
    const view = buildNow(input(at('11:00'), { tasks: [task('Library book', '2026-12-08')] }))
    expect(view.line1).toBe('Overdue · was due yesterday')
  })

  it('says free until the next event when there is nothing to do', () => {
    const view = buildNow(input(at('09:00'), { today: [ev('Dentist', '15:00', '15:30', { location: 'High St' })] }))
    expect(view.kind).toBe('free')
    expect(view.headline).toBe('Free until 15:00')
    expect(view.line1).toBe('Then Dentist · High St')
  })

  it('leads with an exam later today', () => {
    const view = buildNow(input(at('12:00'), { exams: [exam('Calculus', '14:00', { room: 'Hall A' })], tasks: [task('Revise', '2026-12-09')] }))
    expect(view.kind).toBe('exam')
    expect(view.headline).toBe('Exam today: Calculus')
    expect(view.line1).toBe('14:00 (in 2 hr) · Hall A')
    expect(view.target).toEqual({ route: 'school', params: { tab: 'exams' } })
  })

  it('drops an exam that finished hours ago', () => {
    const view = buildNow(input(at('18:30'), { exams: [exam('Calculus', '09:00')] }))
    expect(view.kind).toBe('clear')
  })

  it('says the day is clear and what tomorrow starts with', () => {
    const tomorrow = [ev('Physics', '09:00', '10:00', { date: '2026-12-10' })]
    const view = buildNow(input(at('10:00'), { tomorrow }))
    expect(view.headline).toBe('A clear day')
    expect(view.line1).toBe('Tomorrow: Physics at 09:00')
    expect(view.target).toEqual({ route: 'calendar', params: { d: '2026-12-10' } })
    expect(view.line2).toBeUndefined()
  })

  it('says nothing else today in the evening', () => {
    const view = buildNow(input(at('21:30')))
    expect(view.headline).toBe('Nothing else today')
    expect(view.line1).toBe('Time to rest.')
  })
})

describe('todaysTasks', () => {
  it('keeps out sub-tasks, snoozed and future tasks, and sorts overdue first', () => {
    const list = todaysTasks(
      [
        task('Today', '2026-12-09'),
        task('Old', '2026-12-01'),
        task('Sub', '2026-12-09', { parentId: 'p' }),
        task('Snoozed', '2026-12-09', { snoozedUntil: '2026-12-11' }),
        task('Future', '2026-12-20'),
        task('Done', '2026-12-09', { done: 1 }),
        task('Timed', '2026-12-09', { dueTime: '09:00' }),
      ],
      '2026-12-09',
    )
    expect(list.map((t) => t.title)).toEqual(['Old', 'Timed', 'Today'])
  })
})
