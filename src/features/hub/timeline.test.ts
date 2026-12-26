import { describe, expect, it } from 'vitest'
import type { CalEvent, Exam, Task } from '../../types'
import { buildTimeline, pastCount } from './timeline'

const at = (hhmm: string, day = '2026-12-09') => new Date(`${day}T${hhmm}:00`)
let n = 0
function ev(title: string, start?: string, end?: string, extra: Partial<CalEvent> = {}): CalEvent {
  return { id: `e${n++}`, title, date: '2026-12-09', start, end, color: 'sky', createdAt: 0, updatedAt: 0, ...extra }
}
function task(title: string, dueTime?: string, extra: Partial<Task> = {}): Task {
  return { id: `t${n++}`, title, due: '2026-12-09', dueTime, priority: 0, done: 0, createdAt: 0, updatedAt: 0, ...extra }
}
function exam(title: string, time?: string): Exam {
  return { id: `x${n++}`, title, date: '2026-12-09', time, createdAt: 0, updatedAt: 0 }
}
const kinds = (items: { kind: string; title: string }[]) => items.map((i) => `${i.kind}:${i.title}`)

describe('buildTimeline', () => {
  it('mixes prayers, events, timed tasks and exams in time order, with free gaps and now', () => {
    const t = buildTimeline({
      day: '2026-12-09',
      now: at('10:30'),
      events: [ev('Physics', '10:00', '11:00', { courseId: 'c1' }), ev('Gym', '18:00', '19:00'), ev('Holiday', undefined)],
      tasks: [task('Hand in essay', '17:00'), task('Untimed'), task('Sub', '12:00', { parentId: 'p' })],
      exams: [exam('Chemistry', '14:00')],
      prayers: [
        { key: 'dhuhr', name: 'Dhuhr', time: at('12:05') },
        { key: 'asr', name: 'Asr', time: at('14:20') },
      ],
      rooms: { c1: 'B12' },
    })
    expect(t.isToday).toBe(true)
    expect(kinds(t.allDay)).toEqual(['event:Holiday'])
    expect(kinds(t.items)).toEqual([
      'event:Physics',
      'now:Now',
      'free:Free',
      'prayer:Dhuhr',
      'free:Free',
      'exam:Exam: Chemistry',
      'prayer:Asr',
      'free:Free',
      'task:Hand in essay',
      'free:Free',
      'event:Gym',
      'free:Free',
    ])
    const physics = t.items[0]
    expect(physics.live).toBe(true)
    expect(physics.past).toBe(false)
    expect(physics.place).toBe('B12')
    // Prayers and timed tasks split free time; Asr falls inside the exam, so it doesn't.
    const free = t.items.filter((i) => i.kind === 'free').map((i) => [i.start, i.end])
    expect(free).toEqual([
      [11 * 60, 12 * 60 + 5],
      [12 * 60 + 5, 14 * 60],
      [16 * 60, 17 * 60],
      [17 * 60, 18 * 60],
      [19 * 60, 22 * 60],
    ])
  })

  it('never runs a free gap through a timed task', () => {
    const t = buildTimeline({ day: '2026-12-09', now: at('03:30'), events: [], tasks: [task('Call the dentist', '14:00')], exams: [] })
    expect(kinds(t.items)).toEqual(['now:Now', 'free:Free', 'task:Call the dentist', 'free:Free'])
    expect(t.items.filter((i) => i.kind === 'free').map((i) => [i.start, i.end])).toEqual([
      [8 * 60, 14 * 60],
      [14 * 60, 22 * 60],
    ])
  })

  it('marks things that are over as past and starts free time at now', () => {
    const t = buildTimeline({
      day: '2026-12-09',
      now: at('13:00'),
      events: [ev('Lecture', '09:00', '10:00'), ev('Lab', '16:00', '17:00')],
      tasks: [task('Call bank', '11:00', { done: 1 })],
      exams: [],
    })
    const call = t.items.find((i) => i.title === 'Call bank')!
    expect(call.past).toBe(true)
    expect(call.done).toBe(true)
    expect(pastCount(t)).toBe(2)
    const freeNow = t.items.find((i) => i.kind === 'free')!
    expect(freeNow.title).toBe('Free now')
    expect([freeNow.start, freeNow.end]).toEqual([13 * 60, 16 * 60])
    // The now marker sits right before the free time that starts now.
    const i = t.items.findIndex((x) => x.kind === 'now')
    expect(t.items[i + 1]).toBe(freeNow)
  })

  it('keeps an event past midnight going to the end of the day', () => {
    const t = buildTimeline({ day: '2026-12-09', now: at('20:00'), events: [ev('Wedding', '18:00', '01:00', { endDate: '2026-12-10' })], tasks: [], exams: [] })
    expect(t.items.find((i) => i.title === 'Wedding')).toMatchObject({ end: 24 * 60, until: 60, live: true })
    expect(t.items.filter((i) => i.kind === 'free')).toEqual([])
  })

  it('skips gaps shorter than the minimum', () => {
    const t = buildTimeline({
      day: '2026-12-10',
      now: at('10:00'),
      events: [ev('A', '08:00', '09:00'), ev('B', '09:30', '21:40')],
      tasks: [],
      exams: [],
    })
    expect(t.items.filter((i) => i.kind === 'free')).toEqual([])
  })

  it('shows another day without a now marker, with free time from the morning', () => {
    const t = buildTimeline({ day: '2026-12-10', now: at('15:00'), events: [ev('Seminar', '12:00', '13:00')], tasks: [], exams: [] })
    expect(t.isToday).toBe(false)
    expect(t.items.some((i) => i.kind === 'now')).toBe(false)
    expect(t.items.some((i) => i.past)).toBe(false)
    expect(t.items.filter((i) => i.kind === 'free').map((i) => [i.start, i.end])).toEqual([
      [8 * 60, 12 * 60],
      [13 * 60, 22 * 60],
    ])
  })

  it('stretches the window for early and late events', () => {
    const t = buildTimeline({ day: '2026-12-10', now: at('15:00'), events: [ev('Flight', '06:00', '07:00'), ev('Party', '21:00', '23:30')], tasks: [], exams: [] })
    const free = t.items.filter((i) => i.kind === 'free').map((i) => [i.start, i.end])
    expect(free).toEqual([[7 * 60, 21 * 60]])
  })
})
