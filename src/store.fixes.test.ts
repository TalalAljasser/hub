import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), with no Dexie Cloud: these tests never sync.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { db } from './db'
import { addEventFromText, completeTask, findOrCreateList, ideaToTask, unsnoozeTask } from './store'
import type { Task } from './types'

afterAll(() => vi.unstubAllEnvs())
beforeEach(async () => {
  await Promise.all([db.tasks.clear(), db.lists.clear(), db.ideas.clear(), db.events.clear()])
})

const task = (extra: Partial<Task> = {}): Task => ({ id: 't', title: 'x', priority: 0, done: 0, createdAt: 1, updatedAt: 1, ...extra })

describe('lists typed with Arabic digits', () => {
  it('are one list however the digits were typed', async () => {
    const a = await findOrCreateList('صف٢')
    expect((await findOrCreateList('صف2')).id).toBe(a.id)
    expect((await findOrCreateList('صف٢')).name).toBe('صف٢')
    expect(await db.lists.count()).toBe(1)
  })
})

describe('an idea made into a task', () => {
  it('drops a whole #tag with marks', async () => {
    const t = await ideaToTask({ id: 'i', text: 'خبز #البقّالة', tags: [], pinned: 0, starred: 0, archived: 0, createdAt: 1, updatedAt: 1 })
    expect(t.title).toBe('خبز')
  })
})

describe('events from typed text', () => {
  it('saves the last day of a range', async () => {
    const ev = await addEventFromText('conf 28 dec 2030 - 30 dec 2030', '2030-01-01')
    expect(ev).toMatchObject({ title: 'conf', date: '2030-12-28', endDate: '2030-12-30' })
  })
  it('saves when a daily repeat stops', async () => {
    const ev = await addEventFromText('medicine daily 28 dec 2030 - 30 dec 2030')
    expect(ev).toMatchObject({ date: '2030-12-28', repeat: 'daily', repeatUntil: '2030-12-30' })
    expect(ev).not.toHaveProperty('endDate')
  })
  it('moves a time-only event to the chosen day, past midnight and all', async () => {
    expect(await addEventFromText('dinner 7pm-1am', '2030-03-05')).toMatchObject({ date: '2030-03-05', endDate: '2030-03-06' })
  })
})

describe('snoozed tasks', () => {
  it('unsnoozing puts the moved date back', async () => {
    await db.tasks.put(task({ due: '2030-01-05', snoozedUntil: '2030-01-05', snoozedFrom: '2030-01-01' }))
    await unsnoozeTask('t')
    const t = (await db.tasks.get('t'))!
    expect(t.due).toBe('2030-01-01')
    expect(t.snoozedUntil).toBeUndefined()
    expect(t.snoozedFrom).toBeUndefined()
  })
  it('keeps a date changed since the snooze', async () => {
    await db.tasks.put(task({ due: '2030-02-01', snoozedUntil: '2030-01-05', snoozedFrom: '2030-01-01' }))
    await unsnoozeTask('t')
    expect((await db.tasks.get('t'))!.due).toBe('2030-02-01')
  })
  it('leaves the date alone when the snooze didn’t move it', async () => {
    await db.tasks.put(task({ due: '2030-01-01', snoozedUntil: '2030-01-05', repeat: 'weekly' }))
    await unsnoozeTask('t')
    expect((await db.tasks.get('t'))!.due).toBe('2030-01-01')
  })
  it.each([undefined, 'weekly' as const])('ticking off ends the snooze (repeat: %s)', async (repeat) => {
    const t = task({ due: '2030-01-05', snoozedUntil: '2030-01-05', snoozedFrom: '2030-01-01', repeat })
    await db.tasks.put(t)
    await completeTask(t)
    const after = (await db.tasks.get('t'))!
    expect(after.snoozedUntil).toBeUndefined()
    expect(after.snoozedFrom).toBeUndefined()
  })
})
