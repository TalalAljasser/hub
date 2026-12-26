import { beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), with no Dexie Cloud, and no real server.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

vi.mock('./push', async (original) => ({ ...(await original<typeof import('./push')>()), serverApi: vi.fn() }))

import { db } from '../db'
import { isEmail, loadMore, mailAction, refreshedInbox, replyRecipients, splitAddresses, type MailSummary } from './mail'
import { serverApi } from './push'

const server = vi.mocked(serverApi)
const mail = (id: string, day: number, unread = false): MailSummary => ({ id, threadId: id, from: { name: '', email: 'a@example.com' }, subject: id, snippet: '', date: `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`, unread })
const KEY = 'mail-inbox:google'
const saved = async () => (await db.kv.get(KEY))!.value as { messages: MailSummary[]; next?: string; olderAt?: number }
const ids = (list: MailSummary[]) => list.map((m) => m.id)

describe('addresses from an Arabic keyboard', () => {
  it('splits on ، and ؛ and never accepts them inside an address', () => {
    expect(splitAddresses('a@b.com، c@d.com؛e@f.com')).toEqual(['a@b.com', 'c@d.com', 'e@f.com'])
    expect(isEmail('a@b.com،')).toBe(false)
    expect(isEmail('a@b.com')).toBe(true)
  })
})

describe('a refresh after "Older emails"', () => {
  const cur = { messages: [mail('b', 20), mail('c', 19), mail('old', 10)], next: 'p3', updatedAt: 0, olderAt: 1000 }
  const page = { messages: [mail('a', 21), mail('b', 20), mail('c', 19)], next: 'p2' }

  it('keeps the older pages and their place', () => {
    const out = refreshedInbox(cur, page, 2000)
    expect(ids(out.messages)).toEqual(['a', 'b', 'c', 'old'])
    expect(out.next).toBe('p3')
  })

  it('starts again when they are stale, would leave a hole, or were never loaded', () => {
    expect(ids(refreshedInbox(cur, page, 1000 + 2 * 60 * 60_000).messages)).toEqual(['a', 'b', 'c'])
    expect(ids(refreshedInbox(cur, { messages: [mail('z', 25)], next: 'p2' }, 2000).messages)).toEqual(['z'])
    expect(ids(refreshedInbox({ ...cur, olderAt: undefined }, page, 2000).messages)).toEqual(['a', 'b', 'c'])
  })
})

describe('the saved inbox', () => {
  beforeEach(async () => {
    server.mockReset()
    await db.kv.put({ key: KEY, value: { messages: [mail('a', 21, true), mail('b', 20)], next: 'p2', updatedAt: 0 } })
  })

  it('doesn’t bring back an email archived while older ones were loading', async () => {
    server.mockImplementation(async (path: string) => {
      if (!path.includes('page=')) return {}
      await mailAction({ provider: 'google', id: 'a' }, 'archive')
      return { messages: [mail('old', 10)], next: 'p3' }
    })
    await loadMore('google')
    expect(ids((await saved()).messages)).toEqual(['b', 'old'])
    expect((await saved()).next).toBe('p3')
    expect((await saved()).olderAt).toBeGreaterThan(0)
  })

  it('puts an email back when archiving it fails', async () => {
    server.mockRejectedValue(new Error('no'))
    await expect(mailAction({ provider: 'google', id: 'b' }, 'archive')).rejects.toThrow('no')
    expect(ids((await saved()).messages).sort()).toEqual(['a', 'b'])
  })
})


describe('replyRecipients', () => {
  const from = { name: 'Moodle', email: 'noreply@moodle.example.ac.uk' }
  it('answers the Reply-To addresses when the email has them', () => {
    expect(replyRecipients({ from, replyToAddresses: [{ name: 'Forum', email: 'forum+123@moodle.example.ac.uk' }] })).toBe('forum+123@moodle.example.ac.uk')
  })
  it('falls back to the sender', () => {
    expect(replyRecipients({ from })).toBe('noreply@moodle.example.ac.uk')
    expect(replyRecipients({ from, replyToAddresses: [{ name: '', email: 'not an address' }] })).toBe('noreply@moodle.example.ac.uk')
  })
})
