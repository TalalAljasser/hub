import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), with no Dexie Cloud: these tests never sync.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { DATA_TABLES, db, eraseEverything, exportBackup, importBackup } from '../../db'
import { saveApplication } from './applicationsStore'

afterAll(() => vi.unstubAllEnvs())

describe('applications on the device', () => {
  beforeEach(() => db.applications.clear())

  it('saves with a random id, tidied', async () => {
    const id = await saveApplication(null, { name: ' Example University ', kind: 'university', status: 'planning', deadline: '2027-01-31', programme: '', links: ['example.org/apply'] })
    expect(id).toMatch(/^[0-9a-f-]{32,36}$/)
    const row = await db.applications.get(id)
    expect(row).toMatchObject({ name: 'Example University', kind: 'university', status: 'planning', deadline: '2027-01-31', links: ['https://example.org/apply'] })
    expect(row && 'programme' in row).toBe(false)
  })

  it('takes off a field cleared in the form, and keeps when it was made', async () => {
    const id = await saveApplication(null, { name: 'Example Ltd', kind: 'job', status: 'planning', deadline: '2027-01-31', notes: 'Cover letter', links: [] })
    const made = (await db.applications.get(id))!.createdAt
    await saveApplication(id, { name: 'Example Ltd', kind: 'job', status: 'applied', links: [] })
    const row = (await db.applications.get(id))!
    expect(row.status).toBe('applied')
    expect(row.deadline).toBeUndefined()
    expect(row.notes).toBeUndefined()
    expect(row.createdAt).toBe(made)
  })

  it('goes into backups, comes back from them and is erased with everything else', async () => {
    expect(DATA_TABLES).toContain('applications')
    const id = await saveApplication(null, { name: 'Example Fund', kind: 'scholarship', status: 'offer', links: [] })
    const backup = await exportBackup()
    expect(backup.tables?.applications).toHaveLength(1)
    await eraseEverything()
    expect(await db.applications.count()).toBe(0)
    await importBackup(JSON.parse(JSON.stringify(backup)))
    expect((await db.applications.get(id))?.name).toBe('Example Fund')
  })
})
