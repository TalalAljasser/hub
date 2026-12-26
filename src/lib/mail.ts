import { useCallback, useEffect, useRef, useState } from 'react'
import { APP_NAME } from '../config'
import { db, newId } from '../db'
import { t } from '../i18n'
import { useSetting } from './hooks'
import { getPref, setPref, usePref } from './prefs'
import { noteServerError, serverErrorMessage } from '../features/profile/serverAccess'
import { aiContext, friendlyAiError } from './ai'
import { ApiError, PUSH_CONFIGURED, serverApi } from './push'

/**
 * Email through the Hub server: it keeps the Gmail and school Outlook sign-ins, reads the
 * inboxes, sends, and has Claude polish drafts. The inbox list is kept on this device
 * (not synced) so it still shows offline; drafts sync between your devices.
 */

export type Provider = 'google' | 'microsoft'
export const PROVIDERS: Provider[] = ['google', 'microsoft']
export const PROVIDER_NAME: Record<Provider, string> = { google: 'Gmail', microsoft: 'Outlook' }

export interface Address {
  name: string
  email: string
}

export interface MailSummary {
  id: string
  threadId: string
  from: Address
  subject: string
  snippet: string
  /** ISO time */
  date: string
  unread: boolean
}

export interface MailItem extends MailSummary {
  provider: Provider
}

export interface MailMessage extends MailSummary {
  to: Address[]
  cc: Address[]
  /** The Reply-To header: where replies should go instead of From (mailing lists, Moodle, no-reply senders). */
  replyToAddresses?: Address[]
  text: string
  html?: string
  webLink?: string
}

export interface AccountStatus {
  configured: boolean
  connected: boolean
  email: string
  name: string
}

export interface MailStatus {
  google: AccountStatus
  microsoft: AccountStatus
  /** Claude is set up on the server for polishing. */
  ai: boolean
  updatedAt: number
}

const NO_ACCOUNT: AccountStatus = { configured: false, connected: false, email: '', name: '' }
export const EMPTY_STATUS: MailStatus = { google: NO_ACCOUNT, microsoft: NO_ACCOUNT, ai: false, updatedAt: 0 }

export interface Draft {
  id: string
  provider: Provider
  to: string
  cc?: string
  subject: string
  body: string
  /** Replying to this message (in the same account). */
  replyTo?: { id: string; from: string; subject: string }
  updatedAt: number
}

export interface DraftPrefs {
  list: Draft[]
}

export interface MailPrefs {
  /** Name to sign emails with. */
  signName: string
}

export const DEFAULT_DRAFTS: DraftPrefs = { list: [] }
export const DEFAULT_MAIL: MailPrefs = { signName: '' }

const STATUS_KEY = 'mail-status'
const inboxKey = (p: Provider) => `mail-inbox:${p}`
const STALE = 3 * 60_000

interface InboxCache {
  messages: MailSummary[]
  next?: string
  updatedAt: number
  error?: string
  /** When "Older emails" last added a page: a refresh keeps those for a while. */
  olderAt?: number
}

const EMPTY_INBOX: InboxCache = { messages: [], updatedAt: 0 }

/* ---------- Accounts ---------- */

export async function fetchMailStatus(): Promise<MailStatus> {
  const data = await serverApi<Omit<MailStatus, 'updatedAt'>>('/mail/status')
  const status = { ...data, updatedAt: Date.now() }
  await db.kv.put({ key: STATUS_KEY, value: status })
  return status
}

/** Which accounts are connected (cached, refreshed when older than a few minutes). */
export function useMailStatus(): { status: MailStatus; refresh: () => Promise<void>; error: string } {
  const [status] = useSetting<MailStatus>(STATUS_KEY, EMPTY_STATUS)
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    if (!PUSH_CONFIGURED || !navigator.onLine) return
    try {
      await fetchMailStatus()
      setError('')
    } catch (e) {
      noteServerError(e)
      setError(serverErrorMessage(e, t('Couldn’t check your email accounts.')))
    }
  }, [])
  const stale = Date.now() - status.updatedAt > STALE
  useEffect(() => {
    if (stale) void refresh()
  }, [stale, refresh])
  return { status, refresh, error }
}

/** Opens Google's or Microsoft's sign-in page; it comes back to Hub's Email when done. */
export async function connectMail(p: Provider): Promise<void> {
  const { url } = await serverApi<{ url: string }>(`/mail/${p}/start`, 'POST', { returnTo: location.origin + location.pathname })
  await db.kv.put({ key: STATUS_KEY, value: EMPTY_STATUS })
  location.href = url
}

export async function disconnectMail(p: Provider): Promise<void> {
  await serverApi(`/mail/${p}`, 'DELETE')
  await db.kv.put({ key: inboxKey(p), value: EMPTY_INBOX })
  await fetchMailStatus()
}

export function connectedProviders(s: MailStatus): Provider[] {
  return PROVIDERS.filter((p) => s[p].connected)
}

/** The account new drafts start in: the first connected one (as last checked), else Gmail. */
export async function preferredProvider(): Promise<Provider> {
  const status = ((await db.kv.get(STATUS_KEY))?.value as MailStatus | undefined) ?? EMPTY_STATUS
  return connectedProviders(status)[0] ?? 'google'
}

/** The saved inboxes of connected accounts (no network), e.g. for the morning brief's unread count. */
export async function savedInbox(): Promise<{ items: MailItem[]; updatedAt: number }> {
  const status = ((await db.kv.get(STATUS_KEY))?.value as MailStatus | undefined) ?? EMPTY_STATUS
  const providers = connectedProviders(status)
  const caches = await Promise.all(providers.map(async (p) => ({ p, c: ((await db.kv.get(inboxKey(p)))?.value as InboxCache | undefined) ?? EMPTY_INBOX })))
  return {
    items: caches.flatMap(({ p, c }) => c.messages.map((m) => ({ ...m, provider: p }))),
    updatedAt: caches.length ? Math.min(...caches.map(({ c }) => c.updatedAt)) : 0,
  }
}

/* ---------- Inbox ---------- */

/** How long older pages survive refreshes; then the list starts again from the newest. */
const KEEP_OLDER = 60 * 60_000

/** The saved inbox after fetching the newest page, keeping older pages that were loaded. */
export function refreshedInbox(cur: InboxCache | undefined, page: { messages: MailSummary[]; next?: string }, now: number): InboxCache {
  const fresh: InboxCache = { messages: page.messages, next: page.next, updatedAt: now }
  if (!cur?.olderAt || now - cur.olderAt > KEEP_OLDER || !page.next) return fresh
  const ids = new Set(page.messages.map((m) => m.id))
  // Nothing in common (more than a page of new mail, or another account): the old ones would leave a hole.
  if (!cur.messages.some((m) => ids.has(m.id))) return fresh
  const oldest = page.messages.reduce((a, m) => (m.date < a ? m.date : a), page.messages[0].date)
  const older = cur.messages.filter((m) => !ids.has(m.id) && m.date <= oldest)
  if (!older.length) return fresh
  return { ...fresh, messages: [...page.messages, ...older], next: cur.next, olderAt: cur.olderAt }
}

async function fetchInbox(p: Provider): Promise<void> {
  try {
    const data = await serverApi<{ messages: MailSummary[]; next?: string }>(`/mail/${p}/list`)
    await db.transaction('rw', db.kv, async () => {
      const cur = (await db.kv.get(inboxKey(p)))?.value as InboxCache | undefined
      await db.kv.put({ key: inboxKey(p), value: refreshedInbox(cur, data, Date.now()) })
    })
  } catch (e) {
    const cur = ((await db.kv.get(inboxKey(p)))?.value as InboxCache | undefined) ?? EMPTY_INBOX
    noteServerError(e)
    // A dropped sign-in may come back as another account: don't keep this one's older pages.
    const olderAt = e instanceof ApiError && e.status === 409 ? undefined : cur.olderAt
    await db.kv.put({ key: inboxKey(p), value: { ...cur, olderAt, error: serverErrorMessage(e, t('Couldn’t load emails.')) } })
    // The server dropped a sign-in it can't use: show Connect again.
    if (e instanceof ApiError && e.status === 409) await fetchMailStatus().catch(() => {})
    throw e
  }
}

/** Loads the next page for one account (older emails). */
export async function loadMore(p: Provider): Promise<void> {
  const cur = ((await db.kv.get(inboxKey(p)))?.value as InboxCache | undefined) ?? EMPTY_INBOX
  if (!cur.next) return
  const data = await serverApi<{ messages: MailSummary[]; next?: string }>(`/mail/${p}/list?page=${encodeURIComponent(cur.next)}`)
  // Read again: an email may have been archived or read while the page was coming.
  await db.transaction('rw', db.kv, async () => {
    const latest = (await db.kv.get(inboxKey(p)))?.value as InboxCache | undefined
    // Refreshed or disconnected meanwhile: this page no longer follows on.
    if (!latest || latest.next !== cur.next) return
    const seen = new Set(latest.messages.map((m) => m.id))
    const messages = [...latest.messages, ...data.messages.filter((m) => !seen.has(m.id))]
    await db.kv.put({ key: inboxKey(p), value: { ...latest, messages, next: data.next, olderAt: Date.now() } satisfies InboxCache })
  })
}

/**
 * Both inboxes merged, newest first: the saved copy straight away, refreshed from the
 * server when it's a few minutes old (and on refresh()).
 */
export function useInbox(providers: Provider[], auto = true) {
  const [google] = useSetting<InboxCache>(inboxKey('google'), EMPTY_INBOX)
  const [microsoft] = useSetting<InboxCache>(inboxKey('microsoft'), EMPTY_INBOX)
  const caches: Record<Provider, InboxCache> = { google, microsoft }
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const key = providers.join(',')

  const refresh = useCallback(async () => {
    if (!PUSH_CONFIGURED || !navigator.onLine || !key) return
    setLoading(true)
    setError('')
    const results = await Promise.allSettled((key.split(',') as Provider[]).map((p) => fetchInbox(p)))
    const failed = results.find((r) => r.status === 'rejected')
    if (failed) setError(serverErrorMessage(failed.reason, t('Couldn’t load emails.')))
    setLoading(false)
  }, [key])

  const oldest = Math.min(...providers.map((p) => caches[p].updatedAt), Infinity)
  const stale = providers.length > 0 && Date.now() - oldest > STALE
  const started = useRef(false)
  useEffect(() => {
    if (!auto || !stale || started.current) return
    started.current = true
    void refresh().finally(() => (started.current = false))
  }, [auto, stale, refresh])

  const items: MailItem[] = providers
    .flatMap((p) => caches[p].messages.map((m) => ({ ...m, provider: p })))
    .sort((a, b) => b.date.localeCompare(a.date))
  const more = providers.filter((p) => !!caches[p].next)
  return { items, loading, error, refresh, more, updatedAt: oldest === Infinity ? 0 : oldest }
}

/** Changes one email in the saved inbox straight away (the server is told separately). */
async function patchCached(p: Provider, id: string, change: Partial<MailSummary> | 'remove'): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const cur = (await db.kv.get(inboxKey(p)))?.value as InboxCache | undefined
    if (!cur) return
    const messages = change === 'remove' ? cur.messages.filter((m) => m.id !== id) : cur.messages.map((m) => (m.id === id ? { ...m, ...change } : m))
    await db.kv.put({ key: inboxKey(p), value: { ...cur, messages } })
  })
}

async function restoreCached(p: Provider, m: MailSummary): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const cur = (await db.kv.get(inboxKey(p)))?.value as InboxCache | undefined
    if (cur) await db.kv.put({ key: inboxKey(p), value: { ...cur, messages: [...cur.messages.filter((x) => x.id !== m.id), m] } })
  })
}

export async function getMessage(p: Provider, id: string): Promise<MailMessage> {
  return serverApi<MailMessage>(`/mail/${p}/message/${encodeURIComponent(id)}`)
}

export type MailAction = 'archive' | 'read' | 'unread' | 'trash'

export async function mailAction(item: { provider: Provider; id: string }, action: MailAction): Promise<void> {
  const { provider: p, id } = item
  const before = ((await db.kv.get(inboxKey(p)))?.value as InboxCache | undefined)?.messages.find((m) => m.id === id)
  await patchCached(p, id, action === 'read' ? { unread: false } : action === 'unread' ? { unread: true } : 'remove')
  try {
    await serverApi(`/mail/${p}/message/${encodeURIComponent(id)}/${action}`, 'POST')
  } catch (e) {
    // Put it back as it was (a reload alone keeps older pages as saved here), then reload.
    if (before) await restoreCached(p, before)
    void fetchInbox(p).catch(() => {})
    throw e
  }
}

/* ---------- Writing ---------- */

export function splitAddresses(s: string): string[] {
  return s
    // ، and ؛ are what an Arabic keyboard types.
    .split(/[,;،؛\s]+/)
    .map((a) => a.trim().replace(/^<|>$/g, ''))
    .filter(Boolean)
}

export const isEmail = (s: string) => /^[^\s@<>(),;:"،؛]+@[^\s@<>(),;:"،؛]+\.[^\s@<>(),;:"،؛]+$/.test(s)

/** Where a reply goes: the Reply-To addresses when the email has them, else the sender. */
export function replyRecipients(m: Pick<MailMessage, 'from' | 'replyToAddresses'>): string {
  const list = (m.replyToAddresses ?? []).filter((a) => isEmail(a.email))
  return (list.length ? list : [m.from]).map((a) => a.email).join(', ')
}

export async function sendMail(d: Draft): Promise<void> {
  await serverApi(`/mail/${d.provider}/send`, 'POST', {
    to: splitAddresses(d.to),
    cc: splitAddresses(d.cc ?? ''),
    subject: d.subject,
    body: d.body,
    replyTo: d.replyTo?.id,
    // Lets the server spot a second tap on Send after the first one went through.
    key: d.id,
  })
  // It's sent: tidying up mustn't fail the send (the draft would stay and invite sending it twice).
  await rememberContacts(splitAddresses(d.to)).catch(() => {})
  await deleteDraft(d.id).catch(() => {})
}

export interface Polished {
  to: string[]
  subject: string
  body: string
}

/** Has Claude write the email from notes, or change the current draft, in the app's language. Throws an Error with a message fit to show. */
export async function polish(input: {
  provider: Provider
  notes: string
  current?: { to: string; subject: string; body: string }
  change?: string
  replyTo?: { from: string; subject: string; text: string }
  contacts: Address[]
  name: string
}): Promise<Polished> {
  try {
    return await serverApi<Polished>('/ai/draft', 'POST', {
      ...aiContext(),
      notes: input.notes,
      current: input.current,
      change: input.change,
      replyTo: input.replyTo,
      contacts: input.contacts.slice(0, 80),
      name: input.name,
      school: input.provider === 'microsoft',
    })
  } catch (e) {
    throw friendlyAiError(e)
  }
}

/* ---------- Drafts (synced) ---------- */

export function useDrafts(): Draft[] {
  const [prefs] = usePref<DraftPrefs>('mail-drafts', DEFAULT_DRAFTS)
  return [...prefs.list].sort((a, b) => b.updatedAt - a.updatedAt)
}

export function newDraft(provider: Provider, init: Partial<Draft> = {}): Draft {
  return { id: newId(), provider, to: '', subject: '', body: '', ...init, updatedAt: Date.now() }
}

export async function saveDraft(d: Draft): Promise<void> {
  const { list } = await getPref<DraftPrefs>('mail-drafts', DEFAULT_DRAFTS)
  const next = { ...d, updatedAt: Date.now() }
  await setPref<DraftPrefs>('mail-drafts', { list: [next, ...list.filter((x) => x.id !== d.id)].slice(0, 50) })
}

export async function deleteDraft(id: string): Promise<void> {
  const { list } = await getPref<DraftPrefs>('mail-drafts', DEFAULT_DRAFTS)
  if (list.some((d) => d.id === id)) await setPref<DraftPrefs>('mail-drafts', { list: list.filter((d) => d.id !== id) })
}

/** Starts a draft from quick add on the hub (text you typed or dictated). */
export async function draftFromText(text: string, provider: Provider): Promise<string> {
  const d = newDraft(provider, { body: text.trim() })
  await saveDraft(d)
  return d.id
}

/* ---------- Contacts ---------- */

interface ContactPrefs {
  list: (Address & { used: number })[]
}

/** People you've written to (synced), for suggestions and so Claude can fill in "to". */
async function rememberContacts(emails: string[]): Promise<void> {
  const { list } = await getPref<ContactPrefs>('mail-contacts', { list: [] })
  const now = Date.now()
  const byEmail = new Map(list.map((c) => [c.email.toLowerCase(), c]))
  for (const e of emails) byEmail.set(e.toLowerCase(), { name: byEmail.get(e.toLowerCase())?.name ?? '', email: e, used: now })
  await setPref<ContactPrefs>('mail-contacts', { list: [...byEmail.values()].sort((a, b) => b.used - a.used).slice(0, 200) })
}

/** Everyone you've written to, then everyone who wrote to you, most recent first. */
export function useContacts(items: MailItem[]): Address[] {
  const [prefs] = usePref<ContactPrefs>('mail-contacts', { list: [] })
  const out = new Map<string, Address>()
  for (const c of prefs.list) out.set(c.email.toLowerCase(), { name: c.name, email: c.email })
  for (const m of items) {
    const k = m.from.email.toLowerCase()
    if (!k || /no-?reply|notifications?@|mailer-daemon/i.test(k)) continue
    const known = out.get(k)
    if (!known) out.set(k, m.from)
    else if (!known.name && m.from.name) out.set(k, { ...known, name: m.from.name })
  }
  return [...out.values()]
}

/* ---------- Voice ---------- */

interface SpeechResultList {
  length: number
  [i: number]: { isFinal: boolean; 0: { transcript: string } }
}
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: { resultIndex: number; results: SpeechResultList }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
  start(): void
  stop(): void
  abort(): void
}

function recognitionClass(): (new () => Recognition) | undefined {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/**
 * Dictation with the browser's speech recognition (Safari and Chrome). `onText` gets
 * each finished phrase; `interim` is what's being heard right now.
 */
export function useDictation(onText: (text: string) => void) {
  const Rec = typeof window === 'undefined' ? undefined : recognitionClass()
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const rec = useRef<Recognition | null>(null)
  const onTextRef = useRef(onText)
  useEffect(() => {
    onTextRef.current = onText
  })

  const stop = useCallback(() => {
    rec.current?.stop()
  }, [])

  /** Stops and drops the words still being heard, for when what's there is already being used. */
  const cancel = useCallback(() => {
    const r = rec.current
    if (!r) return
    rec.current = null
    r.onresult = null
    r.abort()
    setListening(false)
    setInterim('')
  }, [])

  const start = useCallback(() => {
    if (!Rec) return
    setError('')
    const r = new Rec()
    r.lang = navigator.language || 'en-GB'
    r.continuous = true
    r.interimResults = true
    r.onresult = (e) => {
      let live = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) onTextRef.current(res[0].transcript.trim())
        else live += res[0].transcript
      }
      setInterim(live)
    }
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError(t('Allow the microphone for {app} to talk to it.', { app: APP_NAME }))
      else if (e.error !== 'no-speech' && e.error !== 'aborted') setError(t('Couldn’t hear that. Try again.'))
    }
    r.onend = () => {
      // An older one ending late mustn't switch off the one listening now.
      if (rec.current !== r) return
      setListening(false)
      setInterim('')
      rec.current = null
    }
    rec.current = r
    r.start()
    setListening(true)
  }, [Rec])

  useEffect(() => () => rec.current?.stop(), [])
  return { supported: !!Rec, listening, interim, error, start, stop, cancel }
}

export function displayName(a: Address): string {
  return a.name || a.email.split('@')[0] || t('Unknown')
}
