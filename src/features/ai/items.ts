import { differenceInCalendarDays } from 'date-fns'
import { t, tn } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { Priority } from '../../types'
import { parseTyped } from '../money/csv'
import { toMinutes } from './plan'

/**
 * Claude's answers turned into things the user can check and edit before anything is
 * saved: tasks, events, ideas, email drafts and receipts. Anything malformed is fixed
 * up or dropped here, so the screens only ever see clean values.
 */

export interface TaskDraft {
  key: string
  kind: 'task'
  on: boolean
  title: string
  due: string
  dueTime: string
  priority: Priority
  list: string
  notes: string
}

export interface EventDraft {
  key: string
  kind: 'event'
  on: boolean
  title: string
  date: string
  start: string
  end: string
  location: string
  notes: string
  weekly: boolean
}

export interface IdeaDraft {
  key: string
  kind: 'idea'
  on: boolean
  text: string
}

export interface EmailDraft {
  key: string
  kind: 'email'
  on: boolean
  to: string
  subject: string
  notes: string
}

export type Draft = TaskDraft | EventDraft | IdeaDraft | EmailDraft

let seq = 0
const nextKey = () => `d${++seq}`

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** A real 'yyyy-MM-dd' within a sensible range of today, else ''. */
export function cleanDate(v: unknown, today: string, pastDays = 400, futureDays = 800): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return ''
  const key = v.trim()
  const d = fromKey(key)
  if (Number.isNaN(d.getTime()) || toKey(d) !== key) return ''
  const diff = differenceInCalendarDays(d, fromKey(today))
  return diff < -pastDays || diff > futureDays ? '' : key
}

/** 'HH:mm' (24-hour), else ''. */
export function cleanTime(v: unknown): string {
  const m = toMinutes(v)
  return m === null ? '' : (v as string).trim()
}

export function cleanPriority(v: unknown): Priority {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0
  return Math.max(0, Math.min(3, n)) as Priority
}

const EMAIL = /^[^\s@<>(),;:"،؛]+@[^\s@<>(),;:"،؛]+\.[^\s@<>(),;:"،؛]+$/

export function taskDraft(o: Record<string, unknown>, today: string): TaskDraft | null {
  const title = str(o.title, 140)
  if (!title) return null
  let due = cleanDate(o.due, today)
  const dueTime = cleanTime(o.dueTime)
  // A time with no day means today.
  if (dueTime && !due) due = today
  return { key: nextKey(), kind: 'task', on: true, title, due, dueTime, priority: cleanPriority(o.priority), list: str(o.list, 40), notes: text(o.notes, 2000) }
}

/** An event, or (when it has no usable date) a task, so nothing said is lost. */
export function eventDraft(o: Record<string, unknown>, today: string): EventDraft | TaskDraft | null {
  const title = str(o.title, 140)
  if (!title) return null
  const date = cleanDate(o.date, today)
  if (!date) return taskDraft({ title, notes: o.notes ?? o.location }, today)
  const start = cleanTime(o.start)
  let end = start ? cleanTime(o.end) : ''
  // An evening that runs past midnight ends the next day (create.ts); any other end before the start is a mistake.
  if (end && toMinutes(end)! <= toMinutes(start)! && !(toMinutes(start)! >= 18 * 60 && toMinutes(end)! < 6 * 60)) end = ''
  return {
    key: nextKey(),
    kind: 'event',
    on: true,
    title,
    date,
    start,
    end,
    location: str(o.location, 120),
    notes: text(o.notes, 2000),
    weekly: o.repeatWeekly === true,
  }
}

const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])

/** A brain dump's tasks, events, ideas and emails. */
export function parseDump(raw: unknown, today: string): Draft[] {
  const o = (raw ?? {}) as Record<string, unknown>
  const out: Draft[] = []
  for (const x of list(o.tasks).slice(0, 40)) {
    const d = taskDraft(x, today)
    if (d) out.push(d)
  }
  for (const e of list(o.events).slice(0, 20)) {
    const d = eventDraft(e, today)
    if (d) out.push(d)
  }
  for (const i of list(o.ideas).slice(0, 20)) {
    const idea = text(i.text, 2000)
    if (idea) out.push({ key: nextKey(), kind: 'idea', on: true, text: idea })
  }
  for (const m of list(o.emails).slice(0, 10)) {
    const notes = text(m.notes, 4000)
    if (!notes) continue
    const to = str(m.to, 200)
    const toName = str(m.toName, 80)
    out.push({
      key: nextKey(),
      kind: 'email',
      on: true,
      to: EMAIL.test(to) ? to : '',
      subject: str(m.subject, 200),
      // Named but no address: Write it properly matches the name to a contact.
      notes: toName && !EMAIL.test(to) ? t('To {name}: {notes}', { name: toName, notes }) : notes,
    })
  }
  return out
}

/** Events and tasks read from a photo. */
export function parseSnap(raw: unknown, today: string): { items: Draft[]; note: string } {
  const o = (raw ?? {}) as Record<string, unknown>
  const items: Draft[] = []
  for (const e of list(o.events).slice(0, 30)) {
    const d = eventDraft(e, today)
    if (d) items.push(d)
  }
  for (const x of list(o.tasks).slice(0, 20)) {
    const d = taskDraft({ ...x, priority: 0 }, today)
    if (d) items.push(d)
  }
  return { items, note: str(o.note, 300) }
}

/* ---------- Receipts ---------- */

export interface ReceiptDraft {
  isReceipt: boolean
  amount: string
  currency: string
  merchant: string
  date: string
  category: string
}

/**
 * A receipt as an editable expense: amount as text for the input, currency a 3-letter
 * code (else the main one), the date (not in the future; else today), and a category
 * that's one of the user's.
 */
export function parseReceipt(raw: unknown, opts: { categories: string[]; currency: string; today: string; fallbackCategory: string }): ReceiptDraft {
  const o = (raw ?? {}) as Record<string, unknown>
  const amount = typeof o.amount === 'number' && Number.isFinite(o.amount) && o.amount > 0 ? Math.round(o.amount * 1000) / 1000 : null
  const code = typeof o.currency === 'string' ? o.currency.trim().toUpperCase() : ''
  let date = cleanDate(o.date, opts.today, 400, 0)
  if (!date) date = opts.today
  const cat = typeof o.category === 'string' ? opts.categories.find((c) => c.toLowerCase() === o.category!.toString().trim().toLowerCase()) : undefined
  return {
    isReceipt: o.isReceipt !== false,
    amount: amount === null ? '' : String(amount),
    currency: /^[A-Z]{3}$/.test(code) ? code : opts.currency,
    merchant: str(o.merchant, 80),
    date,
    category: cat ?? opts.fallbackCategory,
  }
}

/** A typed amount ("12.40", "1,234.5", "12,40", "١٢٫٥٠") as a positive number, or null ("12+5", "10k"). */
export function readAmount(s: string): number | null {
  const n = parseTyped(s)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null
}

/** Is every ticked draft complete enough to save (and is anything ticked)? */
export function draftsReady(drafts: Draft[]): boolean {
  const on = drafts.filter((d) => d.on)
  const filled = (d: Draft) => (d.kind === 'task' ? !!d.title.trim() : d.kind === 'event' ? !!d.title.trim() && !!d.date : d.kind === 'idea' ? !!d.text.trim() : !!d.notes.trim())
  return on.length > 0 && on.every(filled)
}

/* ---------- Counting what was added ---------- */

/** "3 tasks, 1 event and an idea" */
export function addedWords(counts: { task?: number; event?: number; idea?: number; email?: number }): string {
  const parts: string[] = []
  if (counts.task) parts.push(tn(counts.task, '{n} task', '{n} tasks'))
  if (counts.event) parts.push(tn(counts.event, '{n} event', '{n} events'))
  if (counts.idea) parts.push(tn(counts.idea, 'an idea', '{n} ideas'))
  if (counts.email) parts.push(tn(counts.email, 'an email draft', '{n} email drafts'))
  if (parts.length <= 1) return parts[0] ?? t('nothing')
  return t('{a} and {b}', { a: parts.slice(0, -1).join(t(', ')), b: parts[parts.length - 1] })
}
