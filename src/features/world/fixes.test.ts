import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), with no Dexie Cloud: these tests never sync.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { db } from '../../db'
import { getPref, setPref } from '../../lib/prefs'
import { DEFAULT_TRANSIT, restoreStop, type SavedStop, type TransitPrefs } from './live'
import { TflError, fetchArrivals } from './tfl'

afterAll(() => vi.unstubAllEnvs())

const stop = (id: string): SavedStop => ({ id, name: id, modes: ['bus'] })
const ids = async () => (await getPref<TransitPrefs>('transit', DEFAULT_TRANSIT)).stops.map((s) => s.id)

describe('undoing a removed stop', () => {
  beforeEach(() => db.prefs.clear())

  it('puts back only that stop, keeping later removals and additions', async () => {
    // A, B, C: A then B removed, D added.
    await setPref<TransitPrefs>('transit', { stops: [stop('C'), stop('D')] })
    await restoreStop(stop('A'), 0)
    expect(await ids()).toEqual(['A', 'C', 'D'])
    await restoreStop(stop('A'), 0)
    expect(await ids()).toEqual(['A', 'C', 'D'])
  })
})

describe('an answer from TfL that is not JSON', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is reported in the app’s own words', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>Sign in</html>', { status: 200 }))
    const error = await fetchArrivals('x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(TflError)
    expect((error as Error).message).toContain('TfL')
  })
})
