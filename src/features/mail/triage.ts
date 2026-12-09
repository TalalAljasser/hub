import { differenceInCalendarDays } from 'date-fns'
import { fromKey, toKey } from '../../lib/dates'
import type { MailItem } from '../../lib/mail'

/**
 * Email triage: Claude sorts the inbox into Needs reply / FYI / Newsletters & promos from
 * the sender, subject and preview only (never the full emails), remembered per message on
 * this device. Opening a long email gets a one-line summary, and one that mentions a due
 * date offers to add a task.
 */

export type Triage = 'reply' | 'fyi' | 'promo'
export const TRIAGES: Triage[] = ['reply', 'fyi', 'promo']

export const TRIAGE_LABEL: Record<Triage, string> = {
  reply: 'Needs reply',
  fyi: 'FYI',
  promo: 'Newsletters & promos',
}

export interface TriageEntry {
  c: Triage
  /** When it was sorted, ms */
  at: number
  /** Set by hand, so Claude never changes it */
  manual?: boolean
}

export type TriageCache = Record<string, TriageEntry>

export const TRIAGE_KEY = 'mail-triage'
export const INSIGHT_KEY = 'mail-insight'

export const mailKey = (m: Pick<MailItem, 'provider' | 'id'>) => `${m.provider}:${m.id}`

const isTriage = (v: unknown): v is Triage => v === 'reply' || v === 'fyi' || v === 'promo'

/** The inbox emails not sorted yet, newest first, at most `limit`. */
export function unsorted(items: MailItem[], cache: TriageCache, limit = 40): MailItem[] {
  return items.filter((m) => !cache[mailKey(m)]).slice(0, limit)
}

const one = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max)

/** Numbered lines for Claude (sender, subject, preview) and which number is which email. */
export function triageLines(items: MailItem[]): { text: string; refs: Record<string, string> } {
  const refs: Record<string, string> = {}
  const lines = items.map((m, i) => {
    const ref = `m${i + 1}`
    refs[ref] = mailKey(m)
    return `${ref} | From: ${one(m.from.name, 60)} <${one(m.from.email, 80)}> | Subject: ${one(m.subject || '(no subject)', 150)} | Preview: ${one(m.snippet, 200)}`
  })
  return { text: lines.join('\n'), refs }
}

export const TRIAGE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { ref: { type: 'string' }, category: { type: 'string', enum: TRIAGES } },
        required: ['ref', 'category'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
} as const

/** Claude's answer added to the cache; hand-picked categories are never overwritten. */
export function applyTriage(cache: TriageCache, refs: Record<string, string>, raw: unknown, now: number): TriageCache {
  const items = Array.isArray((raw as { items?: unknown })?.items) ? (raw as { items: unknown[] }).items : []
  const next = { ...cache }
  for (const it of items) {
    const { ref, category } = (it ?? {}) as { ref?: unknown; category?: unknown }
    const key = typeof ref === 'string' ? refs[ref.trim()] : undefined
    if (!key || !isTriage(category) || next[key]?.manual) continue
    next[key] = { c: category, at: now }
  }
  // Anything Claude skipped counts as FYI, so it isn't asked about again and again.
  for (const key of Object.values(refs)) if (!next[key]) next[key] = { c: 'fyi', at: now }
  return next
}

/** Keeps the cache small: everything still in the inbox, then the newest others up to `max`. */
export function pruneCache<T extends { at: number }>(cache: Record<string, T>, keep: Set<string>, max = 500): Record<string, T> {
  const entries = Object.entries(cache)
  if (entries.length <= max) return cache
  const kept = entries.filter(([k]) => keep.has(k))
  const rest = entries
    .filter(([k]) => !keep.has(k))
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, Math.max(0, max - kept.length))
  return Object.fromEntries([...kept, ...rest])
}

/** Emails per category, for the filter bar. */
export function triageCounts(items: MailItem[], cache: TriageCache): Record<Triage, number> {
  const out: Record<Triage, number> = { reply: 0, fyi: 0, promo: 0 }
  for (const m of items) {
    const e = cache[mailKey(m)]
    if (e) out[e.c]++
  }
  return out
}

/* ---------- Opening one email ---------- */

export interface Deadline {
  title: string
  /** yyyy-MM-dd */
  date: string
  /** HH:mm or '' */
  time: string
}

export interface Insight {
  summary: string
  deadline: Deadline | null
  at: number
}

/** An email's words without the HTML (for emails that only come as HTML). */
export function plainText(msg: { text: string; html?: string }): string {
  if (msg.text.trim()) return msg.text
  if (!msg.html) return ''
  return msg.html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()
}

/** Long enough to be worth a one-line summary. */
export function isLong(text: string): boolean {
  return text.replace(/\s+/g, ' ').trim().length > 1200
}

const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*'
const DAY = '(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?'
const DEADLINE_WORDS = new RegExp(
  [
    '\\bdue\\b',
    '\\bdeadline',
    '\\bsubmi(t|ssion)',
    '\\bno later than\\b',
    '\\bexpires?\\b',
    '\\brsvp\\b',
    '\\bclos(es|ing) (on|at)\\b',
    `\\bby (${DAY}|tomorrow|tonight|today|end of|the \\d{1,2}(st|nd|rd|th)?|\\d{1,2}(st|nd|rd|th)? ${MONTH}|${MONTH} \\d{1,2}|\\d{1,2}[/.-]\\d{1,2})`,
    `\\bbefore (${DAY}|${MONTH} \\d|\\d{1,2}(st|nd|rd|th)? ${MONTH})`,
  ].join('|'),
  'i',
)

/** Mentions a due date in words worth asking Claude about (cheap check before asking). */
export function mentionsDeadline(subject: string, text: string): boolean {
  return DEADLINE_WORDS.test(`${subject}\n${text.slice(0, 8000)}`)
}

export const INSIGHT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: ['string', 'null'], description: 'One sentence, under 30 words; null when no summary was asked for' },
    deadline: {
      type: ['object', 'null'],
      properties: {
        title: { type: 'string', description: 'A short task title starting with a verb' },
        date: { type: 'string', description: 'yyyy-MM-dd' },
        time: { type: ['string', 'null'], description: 'HH:mm, 24-hour, or null' },
      },
      required: ['title', 'date', 'time'],
      additionalProperties: false,
    },
  },
  required: ['summary', 'deadline'],
  additionalProperties: false,
} as const

/** Claude's look at one email, cleaned: no deadline in the past or years away. */
export function parseInsight(raw: unknown, today: string, now: number): Insight {
  const o = (raw ?? {}) as { summary?: unknown; deadline?: unknown }
  const summary = typeof o.summary === 'string' ? o.summary.replace(/\s+/g, ' ').trim().slice(0, 300) : ''
  let deadline: Deadline | null = null
  const d = o.deadline as { title?: unknown; date?: unknown; time?: unknown } | null | undefined
  if (d && typeof d.title === 'string' && typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date)) {
    const date = fromKey(d.date)
    const days = differenceInCalendarDays(date, fromKey(today))
    const real = !Number.isNaN(date.getTime()) && toKey(date) === d.date
    const time = typeof d.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(d.time) ? d.time : ''
    if (real && days >= 0 && days <= 730 && d.title.trim()) deadline = { title: d.title.replace(/\s+/g, ' ').trim().slice(0, 140), date: d.date, time }
  }
  return { summary, deadline, at: now }
}

/** Was this deadline already turned into a task (same title and day)? */
export function sameTask(d: Deadline, tasks: { title: string; due?: string }[]): boolean {
  const t = d.title.toLowerCase()
  return tasks.some((x) => x.due === d.date && x.title.toLowerCase() === t)
}
