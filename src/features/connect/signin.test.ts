import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { db } from '../../db'
import { startAfterSignIn } from './signin'

vi.mock('../../lib/push', async (original) => ({
  ...(await original<object>()),
  serverApi: vi.fn(async () => ({ result: 'connected', hash: '#/health?tab=whoop&whoop=connected' })),
}))

describe('startAfterSignIn', () => {
  it('forgets the saved Whoop summary once Whoop is connected', async () => {
    vi.stubGlobal('location', { hash: '#/health?tab=whoop&claim=abc' })
    vi.stubGlobal('history', { state: null, replaceState: () => {} })
    await db.kv.put({ key: 'whoop-cache', value: { connected: false, updatedAt: Date.now() } })
    await new Promise<void>((done) => startAfterSignIn(done, () => {}))
    expect(await db.kv.get('whoop-cache')).toBeUndefined()
    vi.unstubAllGlobals()
  })
})
