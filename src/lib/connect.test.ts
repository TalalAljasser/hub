import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory); the calendar file comes from the test.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { db } from '../db'
import { addFeed, removeFeed, syncFeed } from './connect'
import { DEFAULT_FEEDS, hash, type Feed, type FeedPrefs } from './feeds'
import { getPref, setPref } from './prefs'
import { serverText } from './push'

vi.mock('./push', async (original) => ({ ...(await original<object>()), serverText: vi.fn() }))

const download = vi.mocked(serverText)

const WEEKLY = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:quiz
SUMMARY:Quiz
DTSTART:20261207T120000
DTEND:20261207T130000
RRULE:FREQ=WEEKLY;COUNT=20
END:VEVENT
END:VCALENDAR`

const feeds = async () => (await getPref<FeedPrefs>('feeds', DEFAULT_FEEDS)).list
const link = (kind: Feed['kind']): Feed => ({ id: 'f1', name: 'Quizzes', url: 'https://example.com/a.ics', kind, color: 'violet' })

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 26, 9))
  download.mockReset()
  await Promise.all([db.prefs.clear(), db.tasks.clear(), db.events.clear(), db.lists.clear()])
})

afterAll(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('adding a calendar link', () => {
  it('doesn’t save it twice when Add is pressed again after a failure', async () => {
    download.mockRejectedValue(new Error('down'))
    await expect(addFeed('https://example.com/a.ics')).rejects.toThrow('down')
    await expect(addFeed('webcal://example.com/a.ics')).rejects.toThrow('down')
    expect(await feeds()).toHaveLength(1)
  })
})

describe('removing a link while it downloads', () => {
  it.each(['events', 'tasks'] as const)('leaves no %s behind', async (kind) => {
    await setPref<FeedPrefs>('feeds', { list: [link(kind)] })
    let arrive = (_text: string) => {}
    download.mockReturnValue(new Promise<string>((resolve) => (arrive = resolve)))
    const syncing = syncFeed(link(kind))
    await removeFeed('f1')
    arrive(WEEKLY)
    await syncing
    expect(await db.events.count()).toBe(0)
    expect(await db.tasks.count()).toBe(0)
    expect(await feeds()).toHaveLength(0)
  })
})

describe('a repeating event as tasks', () => {
  it('is one task for the next date, and another once that has passed', async () => {
    await setPref<FeedPrefs>('feeds', { list: [link('tasks')] })
    download.mockResolvedValue(WEEKLY)
    await syncFeed(link('tasks'))
    await syncFeed((await feeds())[0])
    expect((await db.tasks.toArray()).map((t) => t.due)).toEqual(['2026-12-28'])

    await db.tasks.toCollection().modify({ done: 1 })
    vi.setSystemTime(new Date(2026, 11, 29, 9))
    await syncFeed((await feeds())[0])
    expect((await db.tasks.orderBy('due').toArray()).map((t) => [t.due, t.done])).toEqual([
      ['2026-12-28', 1],
      ['2027-01-04', 0],
    ])
  })

  it('moves the old far-off task to the next date, with your notes and steps', async () => {
    const oldId = `feed-${hash('f1|quiz')}`
    const base = { priority: 0, done: 0, createdAt: 1, updatedAt: 1 } as const
    await db.tasks.bulkPut([
      { ...base, id: oldId, title: 'Quiz', due: '2027-04-19', notes: 'Bring a calculator', feedId: 'f1' },
      { ...base, id: 'step', title: 'Revise', parentId: oldId },
    ])
    const feed = { ...link('tasks'), seen: { [oldId]: 'Quiz|2027-04-19|12:00' } }
    await setPref<FeedPrefs>('feeds', { list: [feed] })
    download.mockResolvedValue(WEEKLY)
    await syncFeed(feed)

    const quiz = (await db.tasks.where('feedId').equals('f1').toArray())[0]
    expect(await db.tasks.get(oldId)).toBeUndefined()
    expect(quiz).toMatchObject({ due: '2026-12-28', notes: 'Bring a calculator' })
    expect((await db.tasks.get('step'))?.parentId).toBe(quiz.id)
    expect(await db.tasks.count()).toBe(2)
    // An older version of the app must still find the old id in "brought in".
    expect((await feeds())[0].seen).toHaveProperty(oldId)
  })

  const oldId = `feed-${hash('f1|quiz')}`
  const old = { id: oldId, title: 'Quiz', due: '2027-04-19', priority: 0, done: 0, feedId: 'f1', createdAt: 1, updatedAt: 1 } as const
  const oldFeed = { ...link('tasks'), seen: { [oldId]: 'Quiz|2027-04-19|12:00' } }

  it('keeps the name you gave that old task, then and later', async () => {
    await db.tasks.put({ ...old, title: 'Quiz: chapters 3 and 4' })
    await setPref<FeedPrefs>('feeds', { list: [oldFeed] })
    download.mockResolvedValue(WEEKLY)
    await syncFeed(oldFeed)
    await syncFeed((await feeds())[0])
    expect(await db.tasks.toArray()).toMatchObject([{ title: 'Quiz: chapters 3 and 4', due: '2026-12-28' }])
  })

  it('stays gone if you deleted that old task', async () => {
    await setPref<FeedPrefs>('feeds', { list: [oldFeed] })
    download.mockResolvedValue(WEEKLY)
    await syncFeed(oldFeed)
    vi.setSystemTime(new Date(2027, 0, 9, 9))
    await syncFeed((await feeds())[0])
    expect(await db.tasks.count()).toBe(0)
  })

  it('gives the next one after the moved task is deleted', async () => {
    await db.tasks.put(old)
    await setPref<FeedPrefs>('feeds', { list: [oldFeed] })
    download.mockResolvedValue(WEEKLY)
    await syncFeed(oldFeed)
    await db.tasks.clear()
    await syncFeed((await feeds())[0])
    expect(await db.tasks.count()).toBe(0)
    vi.setSystemTime(new Date(2026, 11, 29, 9))
    await syncFeed((await feeds())[0])
    expect((await db.tasks.toArray()).map((t) => t.due)).toEqual(['2027-01-04'])
  })

  const tuesdays = WEEKLY.replace('DTSTART:20261207', 'DTSTART:20261208').replace('DTEND:20261207', 'DTEND:20261208')

  it('moves with the series to another day, with your notes, name and steps', async () => {
    await setPref<FeedPrefs>('feeds', { list: [link('tasks')] })
    download.mockResolvedValue(WEEKLY)
    await syncFeed(link('tasks'))
    const [monday] = await db.tasks.toArray()
    await db.tasks.update(monday.id, { notes: 'Room 4', title: 'Big quiz' })
    await db.tasks.put({ id: 'step', title: 'Revise', parentId: monday.id, priority: 0, done: 0, createdAt: 1, updatedAt: 1 })
    download.mockResolvedValue(tuesdays)
    await syncFeed((await feeds())[0])
    await syncFeed((await feeds())[0])
    const quizzes = await db.tasks.where('feedId').equals('f1').toArray()
    expect(quizzes).toMatchObject([{ title: 'Big quiz', due: '2026-12-29', notes: 'Room 4' }])
    expect((await db.tasks.get('step'))?.parentId).toBe(quizzes[0].id)
  })

  it('leaves a ticked or overdue one where it was when the series moves', async () => {
    await setPref<FeedPrefs>('feeds', { list: [link('tasks')] })
    download.mockResolvedValue(WEEKLY)
    await syncFeed(link('tasks'))
    vi.setSystemTime(new Date(2026, 11, 29, 9))
    download.mockResolvedValue(tuesdays)
    await syncFeed((await feeds())[0])
    expect((await db.tasks.orderBy('due').toArray()).map((t) => t.due)).toEqual(['2026-12-28', '2026-12-29'])
  })

  it('carries on after app 1.1.1 on another device synced the link', async () => {
    await setPref<FeedPrefs>('feeds', { list: [link('tasks')] })
    download.mockResolvedValue(WEEKLY)
    await syncFeed(link('tasks'))
    await db.tasks.toCollection().modify({ title: 'Big quiz' })
    // That version keeps only the ids it knows.
    const oldSync = async () => setPref<FeedPrefs>('feeds', { list: [{ ...(await feeds())[0], seen: { [oldId]: 'Quiz|2027-04-19|12:00' } }] })
    await oldSync()
    await syncFeed((await feeds())[0])
    expect(await db.tasks.toArray()).toMatchObject([{ title: 'Big quiz', due: '2026-12-28' }])
    // Deleted: not back, but the next one comes.
    await db.tasks.clear()
    await oldSync()
    await syncFeed((await feeds())[0])
    expect(await db.tasks.count()).toBe(0)
    vi.setSystemTime(new Date(2026, 11, 29, 9))
    await oldSync()
    await syncFeed((await feeds())[0])
    expect((await db.tasks.toArray()).map((t) => t.due)).toEqual(['2027-01-04'])
  })
})
