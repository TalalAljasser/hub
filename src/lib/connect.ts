import { liveQuery } from 'dexie'
import { autoLocate } from './autolocate'
import { DEFAULT_APPLE_PAY, pullPayments, type ApplePayPrefs } from './applepay'
import { syncBankIfDue } from './bank'
import { SYNC_URL, db, newId } from '../db'
import { LANG, t } from '../i18n'
import { syncGoogleIfDue } from '../features/calendar/gcal'
import { pullHealthIfDue } from '../features/health/appleHealthApi'
import { knownServerAccess, serverErrorMessage } from '../features/profile/serverAccess'
import { inToday } from '../features/tasks/logic'
import { platform } from '../platform'
import { addTaskFromText, findOrCreateList } from '../store'
import type { CalEvent, ColorName, Task } from '../types'
import { todayKey } from './dates'
import { DEFAULT_FEEDS, feedWindow, forTasks, guessKind, guessName, seriesTaskId, slotTaskId, toEvents, toTasks, type Feed, type FeedPrefs, type Occurrence } from './feeds'
import { getPref, setPref, updatePref } from './prefs'
import { ApiError, PUSH_URL, serverApi, serverText } from './push'

/**
 * Background links to the outside: the Siri inbox, calendar links (Google, Outlook, course sites…),
 * Apple Pay, the bank link, Google Calendar, Apple Health and the number on the app icon.
 */

const FEED_EVERY = 30 * 60_000

/* ---------- Siri / Shortcuts inbox ---------- */

export interface CapturePrefs {
  /** A capture link exists, so devices check the inbox. */
  on: boolean
}

export async function createCaptureLink(): Promise<string> {
  const { url } = await serverApi<{ url: string }>('/capture-link', 'POST')
  await setPref<CapturePrefs>('capture', { on: true })
  return url
}

export async function removeCaptureLink(): Promise<void> {
  await serverApi('/capture-link', 'DELETE')
  await setPref<CapturePrefs>('capture', { on: false })
}

/** Turns lines sent from Siri into tasks. Returns how many were added. */
export async function pullInbox(): Promise<number> {
  const items = await serverApi<{ id: string; text: string; at?: number }[]>('/inbox')
  if (!items.length) return 0
  let added = 0
  // "tomorrow" means the day after it was said, not after the app was next opened.
  for (const item of items) if (await addTaskFromText(item.text, { id: `cap-${item.id}` }, item.at ? new Date(item.at) : undefined)) added++
  await serverApi('/inbox/ack', 'POST', { ids: items.map((i) => i.id) })
  return added
}

/* ---------- Calendar links ---------- */

/** The same link pasted again: webcal:// and https:// are one address. */
const linkOf = (url: string) => url.replace(/^webcals?:/i, 'https:')

export async function addFeed(url: string, name?: string, color: ColorName = 'violet'): Promise<Feed> {
  const clean = url.trim()
  if (!/^(https|webcals?):\/\//i.test(clean)) throw new Error(t('Paste a link that starts with https:// or webcal://'))
  let feed: Feed = { id: newId(), name: name?.trim() || guessName(clean), url: clean, kind: guessKind(clean), color }
  // Already there (say its first try failed): try that one again rather than add a second.
  await updatePref<FeedPrefs>('feeds', (saved) => {
    const list = saved?.list ?? []
    const had = list.find((f) => linkOf(f.url) === linkOf(clean))
    if (had) {
      feed = had
      return null
    }
    return { list: [...list, feed] }
  })
  await syncFeed(feed)
  return feed
}

/** Changes the saved list in one go, so a sync finishing late can't bring back a removed link. */
function changeFeeds(change: (list: Feed[]) => Feed[]): Promise<boolean> {
  return updatePref<FeedPrefs>('feeds', (saved) => ({ list: change(saved?.list ?? []) }))
}

export async function updateFeed(id: string, patch: Partial<Feed>): Promise<void> {
  await changeFeeds((list) => list.map((f) => (f.id === id ? { ...f, ...patch } : f)))
}

/** Removes a link, with its events and unfinished tasks (ticked ones stay). */
export async function removeFeed(id: string): Promise<void> {
  await db.transaction('rw', db.prefs, db.events, db.tasks, async () => {
    await changeFeeds((list) => list.filter((f) => f.id !== id))
    await db.events.where('feedId').equals(id).delete()
    await db.tasks
      .where('feedId')
      .equals(id)
      .filter((t) => !t.done)
      .delete()
  })
}

const same = (a: object, b: object, keys: string[]) => keys.every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k])

/** Whether the link is still there, as the same kind: it can be removed or switched while downloading. */
async function stillLinked(feed: Feed): Promise<boolean> {
  return (await getPref<FeedPrefs>('feeds', DEFAULT_FEEDS)).list.some((f) => f.id === feed.id && f.kind === feed.kind)
}

/** Gives a deadline another id and date, keeping your notes, title and steps. */
async function moveTask(from: Task, to: Pick<Task, 'id' | 'title' | 'due' | 'dueTime'>, stamp: number): Promise<void> {
  await db.tasks.put({ ...from, ...to, updatedAt: stamp })
  await db.tasks.where('parentId').equals(from.id).modify({ parentId: to.id })
  await db.tasks.delete(from.id)
}

/** Writes a "tasks" link's deadlines (`all` is everything in the file); returns what the link said about each. */
async function saveTasks(feed: Feed, all: Occurrence[], occ: Occurrence[], today: string, stamp: number): Promise<Required<Pick<Feed, 'seen' | 'series'>>> {
  const tasks = toTasks(feed, occ, stamp)
  const inFile = new Set(all.map((o) => `${o.uid}|${o.slot}`))
  const before = feed.seen ?? {}
  const seen: Record<string, string> = {}
  const series: NonNullable<Feed['series']> = {}
  for (const [i, t] of tasks.entries()) {
    const { uid, slot, categories: course } = occ[i]
    const said = `${t.title}|${t.due ?? ''}|${t.dueTime ?? ''}`
    let was: string | undefined = before[t.id]
    if (slot) {
      const oldId = seriesTaskId(feed, uid)
      const last = feed.series?.[oldId]
      if (last?.slot === slot) was = last.said
      // A repeating event used to be a single task: that one becomes this occurrence's.
      const old = await db.tasks.get(oldId)
      const own = await db.tasks.get(t.id)
      if (!old && !own && before[oldId] && !last) {
        // Brought in as a single task and then deleted: the whole series stays gone.
        seen[oldId] = before[oldId]
        continue
      }
      // Empty, not missing: an older version of the app doesn't make it again.
      seen[oldId] = ''
      seen[t.id] = said
      series[oldId] = { slot, said }
      if (old && !old.done) {
        // With the title you gave it: only its date was off.
        if (!own) {
          await moveTask(old, { id: t.id, title: old.title, due: t.due, dueTime: t.dueTime }, stamp)
          continue
        }
        await db.tasks.where('parentId').equals(oldId).modify({ parentId: t.id })
        await db.tasks.delete(oldId)
      }
      if (last && !own && last.slot >= today && !inFile.has(`${uid}|${last.slot}`)) {
        // The one brought in is no longer in the series (it now repeats on another day): it moves along.
        const gone = await db.tasks.get(slotTaskId(feed, uid, last.slot))
        if (gone && !gone.done) {
          await moveTask(gone, { id: t.id, title: last.said.startsWith(`${t.title}|`) ? gone.title : t.title, due: t.due, dueTime: t.dueTime }, stamp)
          continue
        }
      }
    }
    const existing = await db.tasks.get(t.id)
    seen[t.id] = said
    if (existing) {
      // Only when the link changed it (e.g. a new deadline): your own edits stay otherwise.
      const next: Task = { ...existing, title: t.title, due: t.due, dueTime: t.dueTime }
      if (was !== said && !same(existing, next, ['title', 'due', 'dueTime'])) await db.tasks.put({ ...next, updatedAt: stamp })
    } else if (was === undefined && t.due && t.due >= today) {
      // Not brought in before; one that was has been deleted (or ticked and cleared), so it stays gone.
      // Course short name (the event's category on course sites like Moodle) → a list, e.g. "MATH101".
      const listId = course ? (await findOrCreateList(course)).id : undefined
      await db.tasks.put({ ...t, listId })
    }
  }
  return { seen, series }
}

async function saveEvents(feed: Feed, events: CalEvent[]): Promise<void> {
  const keep = new Set(events.map((e) => e.id))
  const current = await db.events.where('feedId').equals(feed.id).toArray()
  const byId = new Map(current.map((e) => [e.id, e]))
  const stale = current.filter((e) => !keep.has(e.id)).map((e) => e.id)
  if (stale.length) await db.events.bulkDelete(stale)
  const changed: CalEvent[] = events.filter((e) => {
    const old = byId.get(e.id)
    return !old || !same(old, e, ['title', 'date', 'endDate', 'start', 'end', 'location', 'color'])
  })
  if (changed.length) await db.events.bulkPut(changed.map((e) => ({ ...e, createdAt: byId.get(e.id)?.createdAt ?? e.createdAt })))
}

export async function syncFeed(feed: Feed): Promise<number> {
  try {
    const text = await serverText(`/ical?url=${encodeURIComponent(feed.url)}`)
    const now = new Date()
    const [from, to] = feedWindow(now)
    const { readCalendar } = await import('./icalRead')
    const occ = readCalendar(text, from, to)
    const stamp = Date.now()
    let count = 0
    // Empty for an "As events" link, so switching back brings its deadlines in again.
    let said: Pick<Feed, 'seen' | 'series'> = { seen: undefined, series: undefined }
    // One transaction: removing the link meanwhile can't fall between the check and the writes.
    const saved = await db.transaction('rw', db.prefs, db.events, db.tasks, db.lists, async () => {
      if (!(await stillLinked(feed))) return false
      if (feed.kind === 'tasks') {
        const today = todayKey(now)
        const due = forTasks(occ, today)
        said = await saveTasks(feed, occ, due, today, stamp)
        count = due.length
        // Switched from "As events": its events go.
        await db.events.where('feedId').equals(feed.id).delete()
      } else {
        const events = toEvents(feed, occ, stamp)
        await saveEvents(feed, events)
        // Switched from "As tasks": its unfinished tasks go (ticked ones stay, as when a link is removed).
        await db.tasks
          .where('feedId')
          .equals(feed.id)
          .filter((t) => !t.done)
          .delete()
        count = events.length
      }
      return true
    })
    if (saved) await updateFeed(feed.id, { lastSync: Date.now(), lastError: undefined, count, ...said })
    return count
  } catch (e) {
    // The server's words are English. A 502 here is the calendar itself not answering.
    const msg =
      LANG !== 'en' && e instanceof ApiError && e.status === 502
        ? t('Couldn’t read that calendar. Check the link.')
        : serverErrorMessage(e, t('Couldn’t read that calendar.'))
    await updateFeed(feed.id, { lastSync: Date.now(), lastError: msg })
    throw e
  }
}

async function syncDueFeeds(force = false): Promise<void> {
  const { list } = await getPref<FeedPrefs>('feeds', DEFAULT_FEEDS)
  for (const f of list) {
    if (!force && f.lastSync && Date.now() - f.lastSync < FEED_EVERY) continue
    await syncFeed(f).catch((e) => console.warn('Calendar link:', f.name, e))
  }
}

/* ---------- App icon badge ---------- */

/** The number on the app icon: tasks in Today (steps and snoozed ones left out). */
function startBadge(): void {
  let last = -1
  const update = async () => {
    const today = todayKey()
    const n = await db.tasks
      .where('done')
      .equals(0)
      .filter((t) => inToday(t, today))
      .count()
    if (n === last) return
    last = n
    await platform.setBadge(n)
  }
  // Whole rows, not a count: moving a task to another day changes the badge but not the number of open tasks.
  liveQuery(() => db.tasks.where('done').equals(0).toArray()).subscribe({ next: () => void update() })
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void update())
}

/* ---------- Start ---------- */

let busy = false

/** Runs one background job; a failure is logged and doesn't stop the others. */
function step(name: string, run: () => Promise<unknown>): Promise<unknown> {
  return run().catch((e: unknown) => console.warn(`${name}:`, e))
}

async function tick(force = false) {
  if (busy || !navigator.onLine) return
  busy = true
  try {
    // Uses the Hub server's guess only when this account may (else the time zone's).
    await step('Location', autoLocate)
    if (!PUSH_URL || !SYNC_URL || !db.cloud.currentUser.value?.isLoggedIn) return
    // The server isn't open to this account yet: every call below would be refused.
    if (knownServerAccess() === 'owner-only') return
    await step('Inbox', async () => {
      if ((await getPref<CapturePrefs>('capture', { on: false })).on) await pullInbox()
    })
    await step('Apple Pay', async () => {
      if ((await getPref<ApplePayPrefs>('applepay', DEFAULT_APPLE_PAY)).on) await pullPayments()
    })
    await step('Calendar links', () => syncDueFeeds(force))
    await step('Bank link', syncBankIfDue)
    await step('Google Calendar', () => syncGoogleIfDue())
    await step('Apple Health', pullHealthIfDue)
  } finally {
    busy = false
  }
}

export function startConnections(): void {
  startBadge()
  setTimeout(() => void tick(), 3000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void tick())
  addEventListener('online', () => void tick())
  setInterval(() => document.visibilityState === 'visible' && void tick(), 5 * 60_000)
}

export function syncAllFeeds(): Promise<void> {
  return syncDueFeeds(true)
}
