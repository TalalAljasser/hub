import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db } from '../../db'
import type { Task } from '../../types'
import { moveTask } from './actions'

const task: Task = { id: 't', title: 'Pay rent', due: '2027-01-03', snoozedUntil: '2027-01-03', snoozedFrom: '2026-12-26', repeat: 'monthly', repeatDay: 3, priority: 0, done: 0, createdAt: 0, updatedAt: 0 }

describe('moving a task on the calendar', () => {
  it('ends its snooze and takes the new day of the month', async () => {
    await db.tasks.put(task)
    await moveTask(task, '2026-12-28', undefined, 'Mon')
    const moved = await db.tasks.get('t')
    expect(moved?.due).toBe('2026-12-28')
    for (const k of ['snoozedUntil', 'snoozedFrom', 'repeatDay']) expect(moved).not.toHaveProperty(k)
  })

  it('keeps them when only the time changes', async () => {
    await db.tasks.put(task)
    await moveTask(task, task.due!, '09:00', '09:00')
    expect(await db.tasks.get('t')).toMatchObject({ dueTime: '09:00', snoozedUntil: '2027-01-03', snoozedFrom: '2026-12-26', repeatDay: 3 })
  })
})
