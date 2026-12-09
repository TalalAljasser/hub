import { describe, expect, it } from 'vitest'
import { briefFor, inMorning, nextBriefAt, parseBrief, type StoredBrief } from './brief'
import { allowedLinks } from './links'

const allowed = allowedLinks({ faith: 'none', student: false, whoop: false })
const refs = { t1: 'task-a', t2: 'task-b' }

describe('inMorning', () => {
  it('is from 4am to noon', () => {
    expect(inMorning(new Date(2026, 11, 9, 3, 59))).toBe(false)
    expect(inMorning(new Date(2026, 11, 9, 4, 0))).toBe(true)
    expect(inMorning(new Date(2026, 11, 9, 11, 59))).toBe(true)
    expect(inMorning(new Date(2026, 11, 9, 12, 0))).toBe(false)
  })
})

describe('parseBrief', () => {
  it('cleans lines and keeps at most five', () => {
    const { lines } = parseBrief({ lines: ['- First thing', '  ', '• Second   thing', 3, 'c', 'd', 'e', 'f'], actions: [] }, refs, allowed)
    expect(lines).toEqual(['First thing', 'Second thing', 'c', 'd', 'e'])
  })

  it('turns actions into buttons the app can act on', () => {
    const { actions } = parseBrief(
      {
        lines: ['x'],
        actions: [
          { label: 'Plan my day', action: 'plan_day', task: null },
          { label: 'Open essay', action: 'open_task', task: 't2' },
          { label: 'See budget', action: 'budget', task: null },
          { label: 'Fourth', action: 'tasks', task: null },
        ],
      },
      refs,
      allowed,
    )
    expect(actions).toEqual([
      { label: 'Plan my day', kind: 'plan' },
      { label: 'Open essay', kind: 'task', taskId: 'task-b' },
      { label: 'See budget', kind: 'link', link: 'budget' },
    ])
  })

  it('drops unknown tasks, links this person doesn’t have, repeats and blank labels', () => {
    const { actions } = parseBrief(
      {
        lines: ['x'],
        actions: [
          { label: 'Open', action: 'open_task', task: 't9' },
          { label: 'Exams', action: 'exams', task: null },
          { label: 'Hack', action: 'constructor', task: null },
          { label: '', action: 'tasks', task: null },
          { label: 'Tasks', action: 'tasks', task: null },
          { label: 'Tasks again', action: 'tasks', task: null },
        ],
      },
      refs,
      allowed,
    )
    expect(actions).toEqual([{ label: 'Tasks', kind: 'link', link: 'tasks' }])
  })

  it('copes with nonsense', () => {
    expect(parseBrief(null, refs, allowed)).toEqual({ lines: [], actions: [] })
  })
})

describe('briefFor', () => {
  const stored: StoredBrief = { date: '2026-12-09', lines: ['Hi'], actions: [], createdAt: 1 }
  it('only gives back today’s brief', () => {
    expect(briefFor(stored, '2026-12-09')).toBe(stored)
    expect(briefFor(stored, '2026-12-10')).toBeNull()
    expect(briefFor({ ...stored, lines: [] }, '2026-12-09')).toBeNull()
    expect(briefFor(undefined, '2026-12-09')).toBeNull()
  })
})

describe('nextBriefAt', () => {
  it('is today at the chosen time, or tomorrow once that’s passed', () => {
    expect(nextBriefAt(new Date(2026, 11, 9, 6, 0), '07:30', false)).toEqual(new Date(2026, 11, 9, 7, 30))
    expect(nextBriefAt(new Date(2026, 11, 9, 7, 29), '07:30', false)).toEqual(new Date(2026, 11, 10, 7, 30))
    expect(nextBriefAt(new Date(2026, 11, 9, 9, 0), '07:30', false)).toEqual(new Date(2026, 11, 10, 7, 30))
  })

  it('waits for tomorrow when today’s brief is already written', () => {
    expect(nextBriefAt(new Date(2026, 11, 9, 6, 0), '07:30', true)).toEqual(new Date(2026, 11, 10, 7, 30))
  })

  it('falls back to 07:30 for a bad time', () => {
    expect(nextBriefAt(new Date(2026, 11, 9, 6, 0), 'soon', false)).toEqual(new Date(2026, 11, 9, 7, 30))
  })
})
