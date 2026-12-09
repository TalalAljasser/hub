import { describe, expect, it } from 'vitest'
import type { MailItem } from '../../lib/mail'
import { applyTriage, isLong, mailKey, mentionsDeadline, parseInsight, plainText, pruneCache, sameTask, triageCounts, triageLines, unsorted, type TriageCache } from './triage'

const mail = (id: string, over: Partial<MailItem> = {}): MailItem => ({
  id,
  threadId: id,
  provider: 'google',
  from: { name: 'Sam', email: 'sam@example.com' },
  subject: `Subject ${id}`,
  snippet: 'Hello there',
  date: '2026-12-09T09:00:00Z',
  unread: true,
  ...over,
})

describe('sorting the inbox', () => {
  const items = [mail('a'), mail('b'), mail('c', { provider: 'microsoft' })]

  it('finds the emails not sorted yet', () => {
    const cache: TriageCache = { 'google:a': { c: 'reply', at: 1 } }
    expect(unsorted(items, cache).map((m) => m.id)).toEqual(['b', 'c'])
    expect(unsorted(items, {}, 1)).toHaveLength(1)
  })

  it('sends only sender, subject and preview, numbered', () => {
    const { text, refs } = triageLines([mail('a', { subject: 'Line\nbreak', snippet: 'x'.repeat(500) })])
    expect(refs).toEqual({ m1: 'google:a' })
    expect(text.startsWith('m1 | From: Sam <sam@example.com> | Subject: Line break | Preview: ')).toBe(true)
    expect(text.length).toBeLessThan(300)
  })

  it('adds Claude’s answer, never over a hand-picked group, and files skipped ones as FYI', () => {
    const cache: TriageCache = { 'google:a': { c: 'promo', at: 1, manual: true } }
    const refs = { m1: 'google:a', m2: 'google:b', m3: 'microsoft:c' }
    const next = applyTriage(
      cache,
      refs,
      {
        items: [
          { ref: 'm1', category: 'reply' },
          { ref: 'm2', category: 'promo' },
          { ref: 'm9', category: 'reply' },
          { ref: 'm3', category: 'urgent' },
        ],
      },
      5,
    )
    expect(next['google:a']).toEqual({ c: 'promo', at: 1, manual: true })
    expect(next['google:b']).toEqual({ c: 'promo', at: 5 })
    expect(next['microsoft:c']).toEqual({ c: 'fyi', at: 5 })
    expect(cache['google:b']).toBeUndefined()
  })

  it('counts each group', () => {
    const cache: TriageCache = { 'google:a': { c: 'reply', at: 1 }, 'google:b': { c: 'reply', at: 1 }, 'microsoft:c': { c: 'promo', at: 1 } }
    expect(triageCounts(items, cache)).toEqual({ reply: 2, fyi: 0, promo: 1 })
  })

  it('keeps the cache small, inbox emails first', () => {
    const cache = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`k${i}`, { c: 'fyi' as const, at: i }]))
    const out = pruneCache(cache, new Set(['k0']), 3)
    expect(Object.keys(out).sort()).toEqual(['k0', 'k4', 'k5'])
    expect(pruneCache(cache, new Set(), 10)).toBe(cache)
  })

  it('keys by provider and id', () => {
    expect(mailKey({ provider: 'microsoft', id: 'x1' })).toBe('microsoft:x1')
  })
})

describe('opening an email', () => {
  it('gets plain text from HTML-only emails', () => {
    expect(plainText({ text: 'Hi', html: '<p>ignored</p>' })).toBe('Hi')
    expect(plainText({ text: '', html: '<style>p{}</style><p>Hello&nbsp;<b>you</b></p><p>Fish &amp; chips &lt;3</p>' })).toBe('Hello you\nFish & chips <3')
    expect(plainText({ text: '' })).toBe('')
  })

  it('knows long emails and ones that mention a deadline', () => {
    expect(isLong('word '.repeat(300))).toBe(true)
    expect(isLong('short')).toBe(false)
    expect(mentionsDeadline('Coursework', 'Please submit it by Friday 5pm')).toBe(true)
    expect(mentionsDeadline('RSVP', '')).toBe(true)
    expect(mentionsDeadline('Hello', 'The form is due on 12 December')).toBe(true)
    expect(mentionsDeadline('Hello', 'Lovely to see you yesterday')).toBe(false)
  })

  it('cleans Claude’s reading', () => {
    const today = '2026-12-09'
    expect(parseInsight({ summary: ' A  form to fill in. ', deadline: { title: 'Return the form', date: '2026-12-12', time: '17:00' } }, today, 9)).toEqual({
      summary: 'A form to fill in.',
      deadline: { title: 'Return the form', date: '2026-12-12', time: '17:00' },
      at: 9,
    })
    expect(parseInsight({ summary: null, deadline: { title: 'Old', date: '2026-12-01', time: null } }, today, 1).deadline).toBeNull()
    expect(parseInsight({ summary: null, deadline: { title: 'Bad', date: '2026-02-31', time: '5pm' } }, today, 1).deadline).toBeNull()
    expect(parseInsight({ summary: null, deadline: { title: 'Pay', date: today, time: '5pm' } }, today, 1).deadline).toEqual({ title: 'Pay', date: today, time: '' })
    expect(parseInsight(null, today, 1)).toEqual({ summary: '', deadline: null, at: 1 })
  })

  it('spots a deadline already added as a task', () => {
    const d = { title: 'Return the form', date: '2026-12-12', time: '' }
    expect(sameTask(d, [{ title: 'return the form', due: '2026-12-12' }])).toBe(true)
    expect(sameTask(d, [{ title: 'Return the form', due: '2026-12-13' }])).toBe(false)
  })
})
