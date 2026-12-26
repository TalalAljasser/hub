import { beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), with no Dexie Cloud: these tests never sync.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

vi.mock('../../components/Toast', () => ({ toast: vi.fn() }))

import { toast } from '../../components/Toast'
import { db } from '../../db'
import { routineStreak } from './routines'
import { saveRoutine, tickStep } from './store'
import { tickTask } from './taskActions'

describe('editing a routine', () => {
  beforeEach(async () => {
    await db.routines.clear()
    await db.routineLogs.clear()
  })
  const input = { name: 'Morning', when: 'morning' as const, color: 'amber' as const }

  it('keeps past days finished when a step is added', async () => {
    const r = await saveRoutine({ ...input, steps: ['a'] }, undefined, '2026-12-09')
    // Saved before days noted their number of steps.
    await db.routineLogs.put({ id: `${r.id}:2026-12-07`, routineId: r.id, date: '2026-12-07', done: [0], updatedAt: 0 })
    await tickStep(r, '2026-12-08', 0)
    await tickStep(r, '2026-12-09', 0)
    const next = await saveRoutine({ ...input, steps: ['a', 'b'] }, r.id, '2026-12-09')
    expect(routineStreak(next, await db.routineLogs.toArray(), '2026-12-09')).toBe(2)
    expect((await db.routineLogs.get(`${r.id}:2026-12-09`))?.total).toBe(2)
  })
})

describe('ticking a repeating task on the hub', () => {
  it('Undo brings the ticked steps back too', async () => {
    const base = { priority: 0 as const, createdAt: 0, updatedAt: 0 }
    const task = { ...base, id: 'weekly', title: 'Clean', due: '2026-12-09', repeat: 'weekly' as const, done: 0 as const }
    await db.tasks.bulkPut([task, { ...base, id: 'step', title: 'Kitchen', parentId: 'weekly', done: 1 }])
    await tickTask(task)
    expect((await db.tasks.get('step'))?.done).toBe(0)
    await vi.mocked(toast).mock.calls.at(-1)![1]!.undo!()
    expect((await db.tasks.get('step'))?.done).toBe(1)
    expect((await db.tasks.get('weekly'))?.due).toBe('2026-12-09')
  })
})
