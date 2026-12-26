import { describe, expect, it } from 'vitest'
import type { Task } from '../../types'
import {
  byEnergy,
  cleanUrl,
  columnOf,
  dueLabel,
  inToday,
  isLate,
  isSnoozed,
  laterDay,
  lowRecovery,
  moveInList,
  parseGitHubRepo,
  projectProgress,
  remindLabel,
  showDay,
  snoozeChoices,
  snoozeNote,
  planPatch,
  snoozeFloor,
  snoozePatch,
  unsnoozePatch,
  sortSteps,
  stepCounts,
  timeAgo,
  weekendStart,
} from './logic'

const TODAY = '2026-12-09' // a Wednesday

const task = (over: Partial<Task>): Task => ({
  id: over.id ?? 't',
  title: 'Task',
  priority: 0,
  done: 0,
  createdAt: 0,
  updatedAt: 0,
  ...over,
})

describe('Today and snoozing', () => {
  it('puts due and overdue tasks in Today, but not steps, done or undated ones', () => {
    expect(inToday(task({ due: TODAY }), TODAY)).toBe(true)
    expect(inToday(task({ due: '2026-12-01' }), TODAY)).toBe(true)
    expect(inToday(task({ due: '2026-12-10' }), TODAY)).toBe(false)
    expect(inToday(task({}), TODAY)).toBe(false)
    expect(inToday(task({ due: TODAY, done: 1 }), TODAY)).toBe(false)
    expect(inToday(task({ due: TODAY, parentId: 'p' }), TODAY)).toBe(false)
  })

  it('keeps a snoozed task out of Today until its day', () => {
    const t = task({ due: '2026-12-08', snoozedUntil: '2026-12-12', feedId: 'moodle' })
    expect(showDay(t)).toBe('2026-12-12')
    expect(inToday(t, TODAY)).toBe(false)
    expect(isSnoozed(t, TODAY)).toBe(true)
    expect(inToday(t, '2026-12-12')).toBe(true)
    // Snoozed past its deadline on purpose: not shouted about as overdue.
    expect(isLate(t, '2026-12-12')).toBe(false)
  })

  it('brings an undated snoozed task into Today on its day', () => {
    const t = task({ snoozedUntil: '2026-12-11' })
    expect(inToday(t, TODAY)).toBe(false)
    expect(inToday(t, '2026-12-11')).toBe(true)
    expect(inToday(t, '2026-12-20')).toBe(true)
  })

  it('marks overdue tasks late', () => {
    expect(isLate(task({ due: '2026-12-08' }), TODAY)).toBe(true)
    expect(isLate(task({ due: TODAY }), TODAY)).toBe(false)
    expect(isLate(task({ due: '2026-12-08', done: 1 }), TODAY)).toBe(false)
  })

  it('moves an ordinary task’s date forward, but keeps repeating and calendar-link dates', () => {
    expect(snoozePatch(task({ due: TODAY, dueTime: '17:00' }), '2026-12-10')).toEqual({ snoozedUntil: '2026-12-10', due: '2026-12-10', snoozedFrom: TODAY })
    expect(snoozePatch(task({ due: TODAY, repeat: 'weekly' }), '2026-12-10')).toEqual({ snoozedUntil: '2026-12-10' })
    expect(snoozePatch(task({ due: TODAY, feedId: 'f' }), '2026-12-10')).toEqual({ snoozedUntil: '2026-12-10' })
    expect(snoozePatch(task({}), '2026-12-10')).toEqual({ snoozedUntil: '2026-12-10' })
    // Already later than the snooze day: the date stays.
    expect(snoozePatch(task({ due: '2026-12-20' }), '2026-12-10')).toEqual({ snoozedUntil: '2026-12-10' })
  })

  it('gives the date back on unsnooze, even after snoozing twice', () => {
    const t = task({ due: TODAY })
    const once = { ...t, ...snoozePatch(t, '2026-12-10') }
    const twice = { ...once, ...snoozePatch(once, '2026-12-14') }
    expect(twice.snoozedFrom).toBe(TODAY)
    expect({ ...twice, ...unsnoozePatch(twice) }).toMatchObject({ due: TODAY, snoozedUntil: undefined, snoozedFrom: undefined })
    expect(inToday({ ...twice, ...unsnoozePatch(twice) }, TODAY)).toBe(true)
  })

  it('leaves a date alone on unsnooze when the snooze never moved it, or it has been changed since', () => {
    expect(unsnoozePatch(task({ due: TODAY, snoozedUntil: '2026-12-10', repeat: 'daily' }))).toEqual({ snoozedUntil: undefined, snoozedFrom: undefined })
    // An older app changed the date by hand, or ticked it off and on, and kept snoozedFrom.
    expect(unsnoozePatch(task({ due: '2026-12-20', snoozedFrom: TODAY }))).not.toHaveProperty('due')
    const later = task({ due: '2026-12-20', snoozedUntil: '2026-12-10', snoozedFrom: TODAY })
    expect(unsnoozePatch(later)).not.toHaveProperty('due')
    // And a new snooze starts from the date it has now.
    expect(snoozePatch(later, '2026-12-24').snoozedFrom).toBe('2026-12-20')
  })

  it('only takes a picked snooze day that changes something', () => {
    // Due later than the pick: it would stay where it is.
    expect(snoozeFloor(task({ due: '2026-12-20' }), TODAY)).toBe('2026-12-20')
    expect(snoozeFloor(task({ due: '2026-12-01' }), TODAY)).toBe(TODAY)
    expect(snoozeFloor(task({}), TODAY)).toBe(TODAY)
    // A repeating one keeps its date, so its snooze can still be shortened.
    expect(snoozeFloor(task({ due: TODAY, repeat: 'weekly', snoozedUntil: '2026-12-20' }), TODAY)).toBe(TODAY)
  })

  it('explains what snoozing will do', () => {
    expect(snoozeNote(task({}))).toMatch(/comes back/)
    expect(snoozeNote(task({ due: TODAY }))).toBe('Its date moves to that day.')
    expect(snoozeNote(task({ due: TODAY, repeat: 'daily' }))).toMatch(/repeat days/)
    expect(snoozeNote(task({ due: TODAY, feedId: 'f' }))).toMatch(/deadline stays/)
  })

  it('snoozes a day after today, or after a future date', () => {
    expect(laterDay(task({ due: '2026-12-01' }), TODAY)).toBe('2026-12-10')
    expect(laterDay(task({}), TODAY)).toBe('2026-12-10')
    expect(laterDay(task({ due: '2026-12-14' }), TODAY)).toBe('2026-12-15')
  })
})

describe('snoozeChoices', () => {
  const wed = new Date(2026, 11, 9, 9)

  it('offers tomorrow, this weekend and next week', () => {
    expect(snoozeChoices(task({ due: TODAY }), wed, 'GB').map((c) => [c.id, c.label, c.day])).toEqual([
      ['tomorrow', 'Tomorrow', '2026-12-10'],
      ['weekend', 'This weekend', '2026-12-12'],
      ['nextweek', 'Next week', '2026-12-14'],
    ])
  })

  it('uses a Friday–Saturday weekend where that’s the norm', () => {
    expect(weekendStart('SA')).toBe(5)
    expect(weekendStart('gb')).toBe(6)
    expect(weekendStart('')).toBe(6)
    expect(snoozeChoices(task({ due: TODAY }), wed, 'SA').map((c) => c.day)).toEqual(['2026-12-10', '2026-12-11', '2026-12-13'])
  })

  it('offers the next weekend during the weekend, without repeats', () => {
    const sat = new Date(2026, 11, 12, 9)
    expect(snoozeChoices(task({}), sat, 'GB').map((c) => [c.label, c.day])).toEqual([
      ['Tomorrow', '2026-12-13'],
      ['Next week', '2026-12-14'],
      ['Next weekend', '2026-12-19'],
    ])
    // Sunday: next week is tomorrow, so it isn't listed twice.
    const sun = new Date(2026, 11, 13, 9)
    expect(snoozeChoices(task({}), sun, 'GB').map((c) => c.day)).toEqual(['2026-12-14', '2026-12-19'])
  })

  it('only offers days later than where the task already is', () => {
    expect(snoozeChoices(task({ due: '2026-12-12' }), wed, 'GB').map((c) => c.id)).toEqual(['nextweek'])
  })
})

describe('steps', () => {
  it('counts done and total steps per parent', () => {
    const counts = stepCounts([task({ id: 'p' }), task({ id: 'a', parentId: 'p', done: 1 }), task({ id: 'b', parentId: 'p' }), task({ id: 'c', parentId: 'q', done: 1 })])
    expect(counts.get('p')).toEqual({ done: 1, total: 2 })
    expect(counts.get('q')).toEqual({ done: 1, total: 1 })
    expect(counts.has('a')).toBe(false)
  })

  it('sorts by order, then by when they were added', () => {
    const s = sortSteps([task({ id: 'b', order: 2 }), task({ id: 'c', order: 1, createdAt: 5 }), task({ id: 'a', order: 1, createdAt: 1 })])
    expect(s.map((x) => x.id)).toEqual(['a', 'c', 'b'])
  })

  it('moves an id up or down, staying in bounds', () => {
    expect(moveInList(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moveInList(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b'])
    expect(moveInList(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c'])
    expect(moveInList(['a', 'b', 'c'], 'x', 1)).toEqual(['a', 'b', 'c'])
  })
})

describe('projects', () => {
  it('counts a project’s tasks, leaving out steps and repeating ones', () => {
    const tasks = [
      task({ id: '1', listId: 'p', done: 1 }),
      task({ id: '2', listId: 'p' }),
      task({ id: '3', listId: 'p', parentId: '2', done: 1 }),
      task({ id: '4', listId: 'p', repeat: 'weekly' }),
      task({ id: '5', listId: 'other', done: 1 }),
    ]
    expect(projectProgress(tasks, 'p')).toEqual({ done: 1, total: 2, value: 0.5 })
    expect(projectProgress([], 'p')).toEqual({ done: 0, total: 0, value: 0 })
  })

  it('labels due dates', () => {
    expect(dueLabel(TODAY, TODAY)).toBe('Due today')
    expect(dueLabel('2026-12-10', TODAY)).toBe('Due tomorrow')
    expect(dueLabel('2026-12-19', TODAY)).toBe('Due in 10 days')
    expect(dueLabel('2026-12-08', TODAY)).toBe('1 day late')
    expect(dueLabel('2026-12-01', TODAY)).toBe('8 days late')
    expect(dueLabel('2027-06-01', TODAY)).toBe('Due 1 Jun 2027')
  })

  it('reads GitHub repository links', () => {
    expect(parseGitHubRepo('https://github.com/octo-org/my.repo')).toEqual({ owner: 'octo-org', repo: 'my.repo' })
    expect(parseGitHubRepo('github.com/a/b.git')).toEqual({ owner: 'a', repo: 'b' })
    expect(parseGitHubRepo('https://www.github.com/a/b/tree/main/src')).toEqual({ owner: 'a', repo: 'b' })
    expect(parseGitHubRepo('https://github.com/a')).toBeNull()
    expect(parseGitHubRepo('https://gitlab.com/a/b')).toBeNull()
    expect(parseGitHubRepo('https://github.com/settings/profile')).toBeNull()
  })

  it('says how long ago', () => {
    const now = new Date(2026, 11, 9, 12)
    expect(timeAgo(new Date(2026, 11, 9, 8).toISOString(), now)).toBe('today')
    expect(timeAgo(new Date(2026, 11, 8, 8).toISOString(), now)).toBe('yesterday')
    expect(timeAgo(new Date(2026, 11, 4).toISOString(), now)).toBe('5 days ago')
    expect(timeAgo(new Date(2026, 10, 4).toISOString(), now)).toBe('5 weeks ago')
    expect(timeAgo(new Date(2026, 5, 9).toISOString(), now)).toBe('6 months ago')
    expect(timeAgo(new Date(2023, 11, 9).toISOString(), now)).toBe('3 years ago')
    expect(timeAgo('nonsense', now)).toBe('')
  })

  it('cleans links and refuses anything that isn’t the web', () => {
    expect(cleanUrl('example.com/docs')).toBe('https://example.com/docs')
    expect(cleanUrl('http://x.org')).toBe('http://x.org/')
    expect(cleanUrl('javascript:alert(1)')).toBeNull()
    expect(cleanUrl('  ')).toBeNull()
  })
})

describe('board and energy', () => {
  it('puts tasks in columns, and done ones only on the day they were finished', () => {
    const noon = new Date(2026, 11, 9, 12).getTime()
    expect(columnOf(task({}), TODAY)).toBe('todo')
    expect(columnOf(task({ status: 'doing' }), TODAY)).toBe('doing')
    expect(columnOf(task({ done: 1, completedAt: noon }), TODAY)).toBe('done')
    expect(columnOf(task({ done: 1, completedAt: noon - 86_400_000 }), TODAY)).toBeNull()
    expect(columnOf(task({ parentId: 'p' }), TODAY)).toBeNull()
  })

  it('sorts tasks by energy', () => {
    const g = byEnergy([task({ id: 'h', energy: 'high' }), task({ id: 'n' }), task({ id: 'e', energy: 'low' })])
    expect([g.easy, g.other, g.hard].map((l) => l.map((t) => t.id))).toEqual([['e'], ['n'], ['h']])
  })

  it('suggests low-energy mode only for today’s red recovery', () => {
    const morning = new Date(2026, 11, 9, 7).toISOString()
    expect(lowRecovery({ score: 21.6, date: morning }, TODAY)).toBe(22)
    expect(lowRecovery({ score: 50, date: morning }, TODAY)).toBeNull()
    expect(lowRecovery({ score: 20, date: new Date(2026, 11, 8, 7).toISOString() }, TODAY)).toBeNull()
    expect(lowRecovery(undefined, TODAY)).toBeNull()
  })

  it('labels early reminders', () => {
    expect(remindLabel(60)).toBe('1 hour before')
    expect(remindLabel(2880)).toBe('2 days before')
    expect(remindLabel(10080)).toBe('1 week before')
    expect(remindLabel(90)).toBe('90 minutes before')
    expect(remindLabel(1440)).toBe('1 day before')
  })
})

describe('planPatch', () => {
  it('plans today without moving dates that aren’t ours to move', () => {
    const today = '2026-12-09'
    const at = { dueTime: '10:00' }
    expect(planPatch({}, today, '10:00')).toEqual({ due: today, ...at })
    expect(planPatch({ due: '2026-12-07' }, today, '10:00')).toEqual({ due: today, ...at })
    expect(planPatch({ due: today, repeat: 'weekly' }, today, '10:00')).toEqual(at)
    expect(planPatch({ due: '2026-12-07', repeat: 'weekly' }, today, '10:00')).toBeNull()
    expect(planPatch({ due: '2026-12-20' }, today, '10:00')).toBeNull()
    expect(planPatch({ due: today, feedId: 'f' }, today, '10:00')).toBeNull()
  })
})
