import { describe, expect, it } from 'vitest'
import { SYNC_URL, db } from '../db'
import { noCloud } from './noCloud'

describe('without a sync service', () => {
  it('says nobody is signed in, instead of having no answer', async () => {
    const cloud = noCloud()
    expect(cloud.currentUser.value.isLoggedIn).toBe(false)
    const seen: unknown[] = []
    cloud.currentUser.subscribe((u) => seen.push(u.isLoggedIn)).unsubscribe()
    expect(seen).toEqual([false])
    expect(cloud.syncState.value.phase).not.toBe('in-sync')
    await expect(cloud.sync({ wait: true, purpose: 'pull' })).resolves.toBeUndefined()
    await expect(cloud.logout({ force: true })).resolves.toBeUndefined()
    await expect(cloud.login()).rejects.toThrow()
  })

  it('is on the database itself, so no screen has to check first', () => {
    // Setup, Settings and the money page read these as they render.
    expect(db.cloud).toBeDefined()
    expect(db.cloud.currentUser.value?.isLoggedIn).toBeFalsy()
    if (!SYNC_URL) expect(() => db.cloud.events.syncComplete.subscribe(() => {})).not.toThrow()
  })
})
