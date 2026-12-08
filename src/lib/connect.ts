import { liveQuery } from 'dexie'
import { autoLocate } from './autolocate'
import { DEFAULT_APPLE_PAY, pullPayments, type ApplePayPrefs } from './applepay'
import { syncBankIfDue } from './bank'
import { SYNC_URL, db, newId } from '../db'
import { addTaskFromText, findOrCreateList } from '../store'
import type { CalEvent, ColorName, Task } from '../types'
import { todayKey } from './dates'
import { DEFAULT_FEEDS, feedWindow, guessKind, guessName, readCalendar, toEvents, toTasks, type Feed, type FeedPrefs } from './feeds'
import { getPref, setPref } from './prefs'
import { PUSH_URL, serverApi, serverText } from './push'

/**
 * Background links to the outside: the Siri inbox, calendar links (Moodle, Outlook…)
 * and the number on the app icon.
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
  const items = await serverApi<{ id: string; text: string }[]>('/inbox')
  if (!items.length) return 0
  let added = 0
  for (const item of items) if (await addTaskFromText(item.text, { id: `cap-${item.id}` })) added++
  await serverApi('/inbox/ack', 'POST', { ids: items.map((i) => i.id) })
  return added
}

/* ---------- Calendar links ---------- */

export async function addFeed(url: string, name?: string, color: ColorName = 'violet'): Promise<Feed> {
  const clean = url.trim()
  if (!/^(https|webcals?):\/\//i.test(clean)) throw new Error('Paste a link that starts with https:// or webcal://')
  const feed: Feed = { id: newId(), name: name?.trim() || guessName(clean), url: clean, kind: guessKind(clean), color }
  const prefs = await getPref<FeedPrefs>('feeds', DEFAULT_FEEDS)
  await setPref<FeedPrefs>('feeds', { list: [...prefs.list, feed] })
  await syncFeed(feed)
  return feed
}

export async function updateFeed(id: string, patch: Partial<Feed>): Promise<void> {
  const prefs = await getPref<FeedPrefs>('feeds', DEFAULT_FEEDS)
  await setPref<FeedPrefs>('feeds', { list: prefs.list.map((f) => (f.id === id ? { ...f, ...patch } : f)) })
}

/** Removes a link, with its events and unfinished tasks (ticked ones stay). */
export async function removeFeed(id: string): Promise<void> {
  const prefs = await getPref<FeedPrefs>('feeds', DEFAULT_FEEDS)
  await setPref<FeedPrefs>('feeds', { list: prefs.list.filter((f) => f.id !== id) })
  await db.transaction('rw', db.events, db.tasks, async () => {
    await db.events.where('feedId').equals(id).delete()
    await db.tasks
      .where('feedId')
      .equals(id)
      .filter((t) => !t.done)
      .delete()
  })
}

const same = (a: object, b: object, keys: string[]) => keys.every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k])

export async function syncFeed(feed: Feed): Promise<number> {
  try {
    const text = await serverText(`/ical?url=${encodeURIComponent(feed.url)}`)
    const now = new Date()
    const [from, to] = feedWindow(now)
    const occ = readCalendar(text, from, to)
    const stamp = Date.now()
    let count = 0
    let seen: Record<string, string> | undefined
    if (feed.kind === 'tasks') {
      const today = todayKey(now)
      const tasks = toTasks(feed, occ, stamp)
      const before = feed.seen ?? {}
      seen = {}
      for (const [i, t] of tasks.entries()) {
        const existing = await db.tasks.get(t.id)
        // Course short name (Moodle category) → a list, e.g. "MATH101".
        const course = occ[i].categories
        const said = `${t.title}|${t.due ?? ''}|${t.dueTime ?? ''}`
        seen[t.id] = said
        if (existing) {
          // Only when the link changed it (e.g. a new deadline): your own edits stay otherwise.
          const next: Task = { ...existing, title: t.title, due: t.due, dueTime: t.dueTime }
          if (before[t.id] !== said && !same(existing, next, ['title', 'due', 'dueTime'])) await db.tasks.put({ ...next, updatedAt: stamp })
        } else if (!(t.id in before) && t.due && t.due >= today) {
          // Not brought in before; one that was has been deleted (or ticked and cleared), so it stays gone.
          const listId = course ? (await findOrCreateList(course)).id : undefined
          await db.tasks.put({ ...t, listId })
        }
        count++
      }
      // Switched from "As events": its events go.
      await db.events.where('feedId').equals(feed.id).delete()
    } else {
      const events = toEvents(feed, occ, stamp)
      const keep = new Set(events.map((e) => e.id))
      await db.transaction('rw', db.events, async () => {
        const current = await db.events.where('feedId').equals(feed.id).toArray()
        const byId = new Map(current.map((e) => [e.id, e]))
        const stale = current.filter((e) => !keep.has(e.id)).map((e) => e.id)
        if (stale.length) await db.events.bulkDelete(stale)
        const changed: CalEvent[] = events.filter((e) => {
          const old = byId.get(e.id)
          return !old || !same(old, e, ['title', 'date', 'start', 'end', 'location', 'color'])
        })
        if (changed.length) await db.events.bulkPut(changed.map((e) => ({ ...e, createdAt: byId.get(e.id)?.createdAt ?? e.createdAt })))
      })
      // Switched from "As tasks": its unfinished tasks go (ticked ones stay, as when a link is removed).
      await db.tasks
        .where('feedId')
        .equals(feed.id)
        .filter((t) => !t.done)
        .delete()
      count = events.length
    }
    await updateFeed(feed.id, { lastSync: Date.now(), lastError: undefined, count, seen })
    return count
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Couldn’t read that calendar.'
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

function startBadge(): void {
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  if (!nav.setAppBadge) return
  let last = -1
  const update = async () => {
    const today = todayKey()
    const n = await db.tasks
      .where('done')
      .equals(0)
      .filter((t) => !!t.due && t.due <= today)
      .count()
    if (n === last) return
    last = n
    await (n > 0 ? nav.setAppBadge!(n) : nav.clearAppBadge?.())?.catch(() => {})
  }
  // Whole rows, not a count: moving a task to another day changes the badge but not the number of open tasks.
  liveQuery(() => db.tasks.where('done').equals(0).toArray()).subscribe({ next: () => void update() })
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void update())
}

/* ---------- Start ---------- */

let busy = false

async function tick(force = false) {
  if (busy || !navigator.onLine || !PUSH_URL || !SYNC_URL) return
  if (!db.cloud.currentUser.value?.isLoggedIn) return
  busy = true
  try {
    await autoLocate().catch((e) => console.warn('Location:', e))
    const capture = await getPref<CapturePrefs>('capture', { on: false })
    if (capture.on) await pullInbox().catch((e) => console.warn('Inbox:', e))
    const applePay = await getPref<ApplePayPrefs>('applepay', DEFAULT_APPLE_PAY)
    if (applePay.on) await pullPayments().catch((e) => console.warn('Apple Pay:', e))
    await syncDueFeeds(force)
    await syncBankIfDue().catch((e) => console.warn('Bank link:', e))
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
