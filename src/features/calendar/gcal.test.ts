import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../db'
import { setPref } from '../../lib/prefs'
import { ApiError } from '../../lib/push'
import { createGoogleEvent, errorText, hideGoogle, syncGoogle, type GooglePrefs } from './gcal'
import type { GEvent } from './gcalMap'

const server = vi.hoisted(() => ({ api: vi.fn() }))
vi.mock('../../lib/push', async (actual) => ({ ...(await actual<typeof import('../../lib/push')>()), PUSH_URL: 'https://hub.test', serverApi: server.api }))
vi.mock('../../i18n', async (actual) => ({ ...(await actual<typeof import('../../i18n')>()), LANG: 'ar' }))

const day = new Date().toISOString().slice(0, 10)
const gev = (id: string): GEvent => ({ id, title: id, allDay: true, start: day, end: day })
const titles = async () => (await db.events.toArray()).map((e) => e.title).sort()

/** Answers the first events fetch with `stale`, after running `meanwhile`. */
function slowFetch(stale: GEvent[], meanwhile: () => Promise<unknown>, later: GEvent[]) {
  let first = true
  server.api.mockImplementation(async (_path: string, method?: string) => {
    if (method === 'POST') return { event: gev('new') }
    if (!first) return { events: later }
    first = false
    await meanwhile()
    return { events: stale }
  })
}

beforeEach(async () => {
  vi.stubGlobal('navigator', { onLine: true, language: 'en' })
  server.api.mockReset()
  await db.events.clear()
  await setPref<GooglePrefs>('gcal', { on: true, saveTo: '', calendars: [{ id: 'me', name: 'Me', hex: '', color: 'sky', canEdit: true, primary: true, on: true }] })
})

describe('a sync overtaken by a change made here', () => {
  it('doesn’t delete an event added while it was fetching', async () => {
    slowFetch([], () => createGoogleEvent('me', { id: 'x', title: 'new', date: day, color: 'sky', createdAt: 0, updatedAt: 0 }), [gev('new')])
    await syncGoogle()
    expect(await titles()).toEqual(['new'])
  })

  it('doesn’t bring events back after Google Calendar is hidden', async () => {
    slowFetch([gev('old')], hideGoogle, [gev('old')])
    await syncGoogle()
    expect(await titles()).toEqual([])
  })
})

describe('errorText', () => {
  it('tells a server’s English answer by its status in Arabic', () => {
    expect(errorText(new ApiError(403, 'Google Calendar didn’t allow that.'))).toBe('That wasn’t allowed.')
    expect(errorText(new Error('Own words'))).toBe('Own words')
  })
})
