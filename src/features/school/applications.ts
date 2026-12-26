import { differenceInCalendarDays } from 'date-fns'
import { formatDateFns, msg, t, tn } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { Reminder } from '../../lib/reminders'
import type { Urgency } from './schedule'

/*
 * School → Applications: universities (any country: UCAS, Common App, a university's own
 * site…), jobs, scholarships and anything else you apply for, with deadlines and where
 * each one is up to. Stored in the 'applications' table (synced, random ids).
 */

export type ApplicationKind = 'university' | 'job' | 'scholarship' | 'other'

export type ApplicationStatus = 'planning' | 'applied' | 'interview' | 'offer' | 'conditional' | 'rejected' | 'accepted' | 'declined'

export interface Application {
  id: string
  /** The university, company or organisation */
  name: string
  kind: ApplicationKind
  /** The course, programme or role */
  programme?: string
  /** Where it's sent, e.g. UCAS, Common App, a careers site */
  via?: string
  /** Last day to apply, yyyy-MM-dd */
  deadline?: string
  status: ApplicationStatus
  /** When a decision is expected (or came), yyyy-MM-dd */
  decisionDate?: string
  notes?: string
  /** The portal, course page, job advert… (http and https only) */
  links: string[]
  createdAt: number
  updatedAt: number
}

export const KINDS: ApplicationKind[] = ['university', 'job', 'scholarship', 'other']

export const KIND_LABELS: Record<ApplicationKind, string> = {
  university: msg('University'),
  job: msg('Job'),
  scholarship: msg('Scholarship'),
  other: msg('Other'),
}

/** From the first step to the last; groups on the page follow this order. */
export const STATUS_ORDER: ApplicationStatus[] = ['planning', 'applied', 'interview', 'conditional', 'offer', 'accepted', 'declined', 'rejected']

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  planning: msg('Planning'),
  applied: msg('Applied'),
  interview: msg('Interview'),
  conditional: msg('Conditional offer'),
  offer: msg('Offer'),
  accepted: msg('Accepted'),
  declined: msg('Declined'),
  rejected: msg('Rejected'),
}

/** Finished with: these go under "Closed". */
export function isClosed(status: ApplicationStatus): boolean {
  return status === 'rejected' || status === 'declined'
}

/* ---------- Saving ---------- */

export type ApplicationDraft = Pick<Application, 'name' | 'kind' | 'programme' | 'via' | 'deadline' | 'status' | 'decisionDate' | 'notes' | 'links'>

const DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * A web address someone typed, made safe to link to: "ucas.com" → "https://ucas.com/".
 * Anything that isn't http or https (javascript:, file:…) is refused (null).
 */
export function cleanLink(text: string): string | null {
  const s = text.trim()
  if (!s || /\s/.test(s)) return null
  // "ucas.com:443/…" is an address with a port, not a scheme.
  const withScheme = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) ? s : `https://${s}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null
    return url.href
  } catch {
    return null
  }
}

/** A short name for a link: "ucas.com/apply" (no https://, no www.). */
export function linkLabel(href: string): string {
  try {
    const url = new URL(href)
    const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '')
    const short = `${url.hostname.replace(/^www\./, '')}${path}`
    return short.length > 40 ? `${short.slice(0, 39)}…` : short
  } catch {
    return href
  }
}

/** A draft tidied for saving: trimmed, empty fields dropped, bad dates and links left out. */
export function cleanDraft(d: ApplicationDraft): ApplicationDraft {
  const text = (s: string | undefined) => s?.trim() || undefined
  const date = (s: string | undefined) => (s && DATE.test(s) ? s : undefined)
  const links = [...new Set((d.links ?? []).map(cleanLink).filter((l): l is string => !!l))]
  const out: ApplicationDraft = {
    name: d.name.trim(),
    kind: KINDS.includes(d.kind) ? d.kind : 'other',
    status: STATUS_ORDER.includes(d.status) ? d.status : 'planning',
    programme: text(d.programme),
    via: text(d.via),
    deadline: date(d.deadline),
    decisionDate: date(d.decisionDate),
    notes: text(d.notes),
    links,
  }
  for (const k of ['programme', 'via', 'deadline', 'decisionDate', 'notes'] as const) if (out[k] === undefined) delete out[k]
  return out
}

/* ---------- Showing ---------- */

/** "Due in 5 days" and how urgent that is; only while still planning (a sent one has no deadline to meet). */
export function deadlineInfo(a: Pick<Application, 'deadline' | 'status'>, today: string): { text: string; urgency: Urgency } | null {
  if (!a.deadline || a.status !== 'planning') return null
  const days = differenceInCalendarDays(fromKey(a.deadline), fromKey(today))
  if (Number.isNaN(days)) return null
  if (days < 0) return { text: t('Deadline passed'), urgency: 'past' }
  if (days === 0) return { text: t('Due today'), urgency: 'now' }
  if (days === 1) return { text: t('Due tomorrow'), urgency: 'now' }
  const inDays = tn(days, 'Due in {n} day', 'Due in {n} days')
  if (days <= 3) return { text: inDays, urgency: 'soon' }
  if (days <= 7) return { text: inDays, urgency: 'week' }
  if (days < 14) return { text: inDays, urgency: 'later' }
  if (days < 60) return { text: tn(Math.floor(days / 7), 'Due in {n} week', 'Due in {n} weeks'), urgency: 'later' }
  return { text: tn(Math.floor(days / 30), 'Due in {n} month', 'Due in {n} months'), urgency: 'later' }
}

/** "Decision expected 12 Mar" or "Decision on 12 Mar", for one that's been sent. */
export function decisionText(a: Pick<Application, 'decisionDate' | 'status'>, today: string): string | null {
  if (!a.decisionDate || a.status === 'planning') return null
  const d = fromKey(a.decisionDate)
  if (Number.isNaN(d.getTime())) return null
  const when = formatDateFns(d, a.decisionDate.slice(0, 4) === today.slice(0, 4) ? 'd MMM' : 'd MMM yyyy')
  const waiting = a.status === 'applied' || a.status === 'interview'
  return waiting && a.decisionDate >= today ? t('Decision expected {date}', { date: when }) : t('Decision on {date}', { date: when })
}

const NO_DATE = '9999-12-31'

/** Within a group: soonest deadline (planning) or decision first; closed ones latest first. */
function compare(status: ApplicationStatus) {
  return (a: Application, b: Application): number => {
    if (isClosed(status)) return b.updatedAt - a.updatedAt
    const key = (x: Application) => (status === 'planning' ? x.deadline : x.decisionDate) ?? NO_DATE
    return key(a).localeCompare(key(b)) || a.name.localeCompare(b.name)
  }
}

export interface ApplicationGroup {
  status: ApplicationStatus
  items: Application[]
}

/** Applications grouped by status, in STATUS_ORDER, leaving out empty groups. */
export function groupByStatus(apps: Application[]): ApplicationGroup[] {
  return STATUS_ORDER.map((status) => ({ status, items: apps.filter((a) => a.status === status).sort(compare(status)) })).filter((g) => g.items.length > 0)
}

/** The next deadline still to meet (planning only, today or later), if any. */
export function nextDeadline(apps: Application[], today: string): Application | undefined {
  return apps
    .filter((a) => a.status === 'planning' && a.deadline && a.deadline >= today)
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!))[0]
}

/** The line under the tab's title. */
export function applicationsSummary(apps: Application[], today: string): string {
  if (apps.length === 0) return t('Universities, jobs and scholarships in one place')
  const next = nextDeadline(apps, today)
  if (next) {
    const info = deadlineInfo(next, today)
    return info ? t('Next deadline: {name}. {due}', { name: next.name, due: info.text }) : t('Next deadline: {name}.', { name: next.name })
  }
  const offers = apps.filter((a) => a.status === 'offer' || a.status === 'conditional' || a.status === 'accepted').length
  if (offers) return tn(offers, '{n} offer so far', '{n} offers so far')
  const open = apps.filter((a) => !isClosed(a.status)).length
  return tn(open, '{n} application in progress', '{n} applications in progress')
}

/* ---------- Reminders ---------- */

function at(key: string, time: string): number {
  const d = fromKey(key)
  const [h, m] = time.split(':').map(Number)
  d.setHours(h || 0, m || 0, 0, 0)
  return d.getTime()
}

/**
 * Deadline reminders for applications still being planned: a week before, the day before
 * and on the day, each at the morning summary time. Only those from `now` for `days` days.
 */
export function applicationReminders(apps: Application[], now: Date, days: number, morning: string): Reminder[] {
  const from = now.getTime() - 2 * 60_000
  const until = now.getTime() + days * 24 * 60 * 60_000
  const out: Reminder[] = []
  for (const a of apps) {
    if (a.status !== 'planning' || !a.deadline || !DATE.test(a.deadline)) continue
    const due = fromKey(a.deadline)
    const body = [a.programme, formatDateFns(due, 'EEEE d MMM')].filter(Boolean).join(' · ')
    const url = '#/school?tab=applications'
    const steps: [number, string, string][] = [
      [7, t('Deadline in a week: {name}', { name: a.name }), `app7-${a.id}`],
      [1, t('Deadline tomorrow: {name}', { name: a.name }), `app1-${a.id}`],
      [0, t('Deadline today: {name}', { name: a.name }), `app0-${a.id}`],
    ]
    for (const [before, title, tag] of steps) {
      const when = at(toKey(new Date(due.getFullYear(), due.getMonth(), due.getDate() - before)), morning)
      if (when >= from && when <= until) out.push({ at: when, title, body, url, tag })
    }
  }
  return out.sort((x, y) => x.at - y.at)
}
