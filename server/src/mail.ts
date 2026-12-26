/**
 * Email: the server keeps your Gmail and Outlook (Microsoft 365) sign-ins and talks
 * to their APIs, so Hub can show your inbox and send what you write from any device.
 *
 * Gmail needs a Google Cloud OAuth client: secrets GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
 * redirect URL https://<this worker>/mail/google/callback.
 * Outlook needs an app registration (Microsoft Entra): MS_CLIENT_ID, MS_CLIENT_SECRET and
 * MS_TENANT_ID, redirect URL https://<this worker>/mail/microsoft/callback.
 */
import { keyStatus } from './aikeys'
import { providerOpen, requireProvider } from './providers'
import { parkSignIn, rootEnv, signInReturn, stateUser, type Claimed } from './users'
import { HttpError, MINUTE, getJson, json, putJson, randomToken, sha256hex, type Env } from './util'

export type Provider = 'google' | 'microsoft'
export const PROVIDERS: Provider[] = ['google', 'microsoft']

interface Tokens {
  access: string
  refresh: string
  expiresAt: number
  email?: string
  name?: string
  /** When the refresh token was last used (ms); Microsoft's lapse after 90 idle days. */
  refreshedAt?: number
  /** Google: the scopes granted, space-separated. Missing on sign-ins saved before Hub kept them (those were for Gmail). */
  scopes?: string
  /** Google: you stopped Hub using your calendar (Google can't take back one permission on its own). */
  calendarOff?: boolean
}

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

export interface MailMessage extends MailSummary {
  to: Address[]
  cc: Address[]
  /** The Reply-To header: where replies should go instead of From (lists, Moodle, no-reply senders). */
  replyToAddresses: Address[]
  text: string
  html?: string
  webLink?: string
}

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token'
const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.modify'
const GOOGLE_SCOPES = `openid email profile ${GMAIL_SCOPE}`
/** Google Calendar, asked for on top of Gmail (incremental consent): see the calendars, change events. */
export const GCAL_READ_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'
export const GCAL_EVENTS_SCOPE = 'https://www.googleapis.com/auth/calendar.events'
const GCAL_FULL_SCOPE = 'https://www.googleapis.com/auth/calendar'
const GOOGLE_CAL_SCOPES = `openid email profile ${GCAL_EVENTS_SCOPE} ${GCAL_READ_SCOPE}`
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me'

const MS_SCOPES = 'openid email profile offline_access User.Read Mail.ReadWrite Mail.Send'
const GRAPH = 'https://graph.microsoft.com/v1.0'

const PAGE = 20
const MAX_HTML = 400_000
const MAX_TEXT = 100_000

const NAMES: Record<Provider, string> = { google: 'Gmail', microsoft: 'Outlook' }

export function isProvider(p: string | undefined): p is Provider {
  return p === 'google' || p === 'microsoft'
}

export function mailConfigured(env: Env, p: Provider): boolean {
  return p === 'google' ? !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) : !!(env.MS_CLIENT_ID && env.MS_CLIENT_SECRET && env.MS_TENANT_ID)
}

function msBase(env: Env): string {
  return `https://login.microsoftonline.com/${encodeURIComponent(env.MS_TENANT_ID ?? 'organizations')}/oauth2/v2.0`
}

const key = (p: Provider) => `mail:${p}`

/** What a Google sign-in is for: email (the default), or adding Google Calendar to it. */
export type GooglePurpose = 'mail' | 'calendar'

const scopeList = (s: string | undefined) => (s ?? '').split(/\s+/).filter(Boolean)

/** Gmail works with this sign-in (ones saved before Hub kept the scopes were Gmail sign-ins). */
export function hasGmail(t: Pick<Tokens, 'scopes'>): boolean {
  return t.scopes === undefined || scopeList(t.scopes).includes(GMAIL_SCOPE)
}

/** What Hub may do with Google Calendar through this sign-in: nothing, look, or look and change events. */
export function calendarAccess(t: Pick<Tokens, 'scopes' | 'calendarOff'> | null): 'none' | 'read' | 'full' {
  if (!t || t.calendarOff) return 'none'
  const s = scopeList(t.scopes)
  if (s.includes(GCAL_FULL_SCOPE)) return 'full'
  if (!s.includes(GCAL_READ_SCOPE)) return 'none'
  return s.includes(GCAL_EVENTS_SCOPE) ? 'full' : 'read'
}

/** The Google sign-in, for Google Calendar. */
export function googleTokens(env: Env): Promise<Tokens | null> {
  return getJson<Tokens>(env, key('google'))
}

export async function patchGoogleTokens(env: Env, patch: Partial<Tokens>): Promise<void> {
  const t = await googleTokens(env)
  if (t) await putJson(env, key('google'), { ...t, ...patch } satisfies Tokens)
}

/** A working Google access token (refreshed when needed). */
export function googleAccessToken(env: Env, force = false): Promise<string> {
  return accessToken(env, 'google', force)
}

/** Forgets the Google sign-in and hands its access back to Google (Gmail and Calendar together). */
export async function forgetGoogle(env: Env): Promise<void> {
  await mailDisconnect(env, 'google')
}

/* ---------- Connecting ---------- */

/** What's connected, for the app's Email screen and Settings. */
export async function mailStatus(env: Env): Promise<Response> {
  const out: Record<string, unknown> = {}
  for (const p of PROVIDERS) {
    const t = await getJson<Tokens>(env, key(p))
    // A Google sign-in made only for the calendar isn't an email account.
    const connected = !!t && (p !== 'google' || hasGmail(t))
    // Not open to this user yet (providers.ts): shown as not set up, so the app offers no Connect.
    const configured = mailConfigured(env, p) && (providerOpen(env, p === 'google' ? 'gmail' : 'outlook') || connected)
    out[p] = { configured, connected, email: t?.email ?? '', name: t?.name ?? '' }
  }
  // AI writing: on once this user's AI has a key (their own, or the server's for the owner).
  out.ai = !!(await keyStatus(env)).key
  return json(out)
}

/**
 * Starts connecting: returns the provider's sign-in page for the app to open. For Google,
 * `purpose` 'calendar' asks for calendar access on top of what's already allowed.
 */
export async function mailStart(env: Env, origin: string, p: Provider, body: Record<string, unknown>, purpose: GooglePurpose = 'mail'): Promise<Response> {
  if (!mailConfigured(env, p)) throw new HttpError(503, `${NAMES[p]} isn’t set up on the Hub server yet.`)
  const calendar = p === 'google' && purpose === 'calendar'
  requireProvider(env, calendar ? 'gcal' : p === 'google' ? 'gmail' : 'outlook')
  const returnTo = signInReturn(env, body.returnTo)
  const state = randomToken(16)
  // Kept with the state: the provider sends you back without a device sign-in, so this says whose account it is.
  await putJson(rootEnv(env), `mail-state:${state}`, { returnTo, p, ...(calendar ? { purpose } : {}), ...stateUser(env) }, { expirationTtl: 3600 })
  const redirect = `${origin}/mail/${p}/callback`
  if (p === 'google') {
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: env.GOOGLE_CLIENT_ID!,
      redirect_uri: redirect,
      scope: calendar ? GOOGLE_CAL_SCOPES : GOOGLE_SCOPES,
      access_type: 'offline',
      // Always ask, so Google hands out a refresh token even when you connect again.
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    })
    // Calendar goes on the account that's already connected, so suggest that one.
    const current = calendar ? await getJson<Tokens>(env, key('google')) : null
    if (current?.email) q.set('login_hint', current.email)
    return json({ url: `${GOOGLE_AUTH}?${q}` })
  }
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: env.MS_CLIENT_ID!,
    redirect_uri: redirect,
    response_mode: 'query',
    scope: MS_SCOPES,
    prompt: 'select_account',
    state,
  })
  return json({ url: `${msBase(env)}/authorize?${q}` })
}

/** What the provider sent back, kept until the app claims it. */
export interface MailSignIn {
  p: Provider
  calendar: boolean
  code: string
  /** The scopes Google says were allowed. */
  granted: string
  redirect: string
}

/** Allowing calendar access comes back to the Calendar; connecting email, to Email. */
const page = (p: Provider, calendar: boolean, result: string) => (calendar ? `#/calendar?gcal=${result}` : `#/mail?link=${p}-${result}`)

/** The provider sends you here after you allow (or deny) access; then back to the app, which claims it. */
export async function mailCallback(req: Request, env: Env, p: Provider): Promise<Response> {
  const url = new URL(req.url)
  const state = url.searchParams.get('state') ?? ''
  const root = rootEnv(env)
  const saved = state ? await getJson<{ returnTo: string; p: Provider; purpose?: GooglePurpose; uid?: string }>(root, `mail-state:${state}`) : null
  const calendar = p === 'google' && saved?.purpose === 'calendar'
  const back = (to: string, result: string) => Response.redirect(`${to}${page(p, calendar, result)}`, 302)
  if (!saved || saved.p !== p) return back(env.APP_URL, 'expired')
  await root.HUB.delete(`mail-state:${state}`)
  const code = url.searchParams.get('code')
  const error = url.searchParams.get('error') ?? ''
  if (!code || error) {
    const desc = `${error} ${url.searchParams.get('error_description') ?? ''}`
    console.warn(`${p} mail connect refused`, desc.slice(0, 300))
    // Microsoft: the school only lets its IT team approve apps that read mail.
    return back(saved.returnTo, /admin|consent_required|AADSTS90094|AADSTS65001/i.test(desc) ? 'admin' : 'denied')
  }
  // Google lets you untick boxes on its screen; a sign-in without Gmail can't read mail, and
  // one without seeing your calendars can't show them.
  const granted = url.searchParams.get('scope') ?? ''
  if (calendar ? !scopeList(granted).some((s) => s === GCAL_READ_SCOPE || s === GCAL_FULL_SCOPE) : p === 'google' && !granted.includes('gmail.modify')) {
    return back(saved.returnTo, 'scopes')
  }
  return parkSignIn(env, saved, 'mail', calendar ? '#/calendar' : '#/mail', { p, calendar, code, granted, redirect: `${url.origin}/mail/${p}/callback` } satisfies MailSignIn)
}

/** Finishes an email (or Google Calendar) sign-in the app claimed (users.ts): `env` is the user who started it. */
export async function mailClaim(env: Env, s: MailSignIn): Promise<Claimed> {
  const { p, calendar, granted } = s
  const done = (result: string): Claimed => ({ result, hash: page(p, calendar, result) })
  try {
    const t = await tokenRequest(env, p, { grant_type: 'authorization_code', code: s.code, redirect_uri: s.redirect })
    const who = await whoAmI(p, t.access)
    const prev = p === 'google' ? await getJson<Tokens>(env, key(p)) : null
    if (calendar && prev && hasGmail(prev) && prev.email && who.email && prev.email.toLowerCase() !== who.email.toLowerCase()) {
      // Another Google account than your Gmail: saving it would swap your email over, so hand it back.
      await revokeToken(t.refresh || t.access)
      return done('account')
    }
    const sameAccount = !!prev?.email && prev.email.toLowerCase() === who.email.toLowerCase()
    const next: Tokens = {
      ...t,
      ...who,
      // Google normally sends a new refresh token (we always ask again); if not, the old one still works.
      refresh: t.refresh || (sameAccount ? prev!.refresh : ''),
      scopes: p === 'google' ? (t.scopes ?? (granted || undefined)) : undefined,
      refreshedAt: Date.now(),
    }
    // Reconnecting Gmail keeps a "stop using my calendar" choice; allowing the calendar clears it.
    if (!calendar && prev?.calendarOff) next.calendarOff = true
    await putJson(env, key(p), next satisfies Tokens)
    if (calendar) return done(calendarAccess(next) === 'full' ? 'connected' : 'readonly')
    return done('connected')
  } catch (e) {
    console.warn(`${p} mail connect failed`, e instanceof Error ? e.message : e)
    return done('error')
  }
}

export async function mailDisconnect(env: Env, p: Provider): Promise<Response> {
  const t = await getJson<Tokens>(env, key(p))
  await env.HUB.delete(key(p))
  // Google lets an app hand its access back; Microsoft's is removed in your account settings.
  if (t && p === 'google') await revokeToken(t.refresh || t.access)
  return json({ ok: true })
}

/** Hands a Google sign-in back (in the body, not the URL, so the token doesn't end up in request logs). */
async function revokeToken(token: string): Promise<void> {
  await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
  }).catch(() => {})
}

async function tokenRequest(env: Env, p: Provider, params: Record<string, string>): Promise<Tokens> {
  const creds: Record<string, string> =
    p === 'google'
      ? { client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET! }
      : { client_id: env.MS_CLIENT_ID!, client_secret: env.MS_CLIENT_SECRET!, scope: MS_SCOPES }
  const res = await fetch(p === 'google' ? GOOGLE_TOKEN : `${msBase(env)}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, ...creds }),
  })
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; scope?: string }
  if (!res.ok || !data.access_token) {
    throw new HttpError(data.error === 'invalid_grant' || res.status === 401 ? 401 : 502, `${NAMES[p]} sign-in failed (${res.status} ${data.error ?? ''})`)
  }
  return {
    access: data.access_token,
    refresh: data.refresh_token ?? params.refresh_token ?? '',
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    // Google says which permissions the token carries (only set when it does, so a refresh keeps what's known).
    ...(p === 'google' && data.scope ? { scopes: data.scope } : {}),
  }
}

async function whoAmI(p: Provider, access: string): Promise<{ email: string; name: string }> {
  const headers = { Authorization: `Bearer ${access}` }
  if (p === 'google') {
    const r = (await (await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers })).json().catch(() => ({}))) as { email?: string; name?: string }
    return { email: r.email ?? '', name: r.name ?? '' }
  }
  const r = (await (await fetch(`${GRAPH}/me?$select=displayName,mail,userPrincipalName`, { headers })).json().catch(() => ({}))) as {
    displayName?: string
    mail?: string
    userPrincipalName?: string
  }
  return { email: r.mail || r.userPrincipalName || '', name: r.displayName ?? '' }
}

/** A working access token, refreshed when needed. */
async function accessToken(env: Env, p: Provider, force = false): Promise<string> {
  const t = await getJson<Tokens>(env, key(p))
  if (!t) throw new HttpError(409, `${NAMES[p]} isn’t connected.`)
  if (!force && t.expiresAt - 2 * MINUTE > Date.now()) return t.access
  if (!t.refresh) throw new HttpError(409, `Connect ${NAMES[p]} again.`)
  try {
    const next = await tokenRequest(env, p, { grant_type: 'refresh_token', refresh_token: t.refresh })
    // The new token works even if saving it fails (KV allows one write a second per key and
    // side-by-side requests can all refresh), so don't fail this request over it.
    await putJson(env, key(p), { ...t, ...next, refreshedAt: Date.now() } satisfies Tokens).catch((e) => console.warn(`${p} token save failed`, e instanceof Error ? e.message : e))
    return next.access
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) {
      // Another request may have just refreshed (Microsoft hands out a new refresh token each time).
      const cur = await getJson<Tokens>(env, key(p))
      if (cur && cur.refresh !== t.refresh && cur.expiresAt - MINUTE > Date.now()) return cur.access
      // Access was removed, or the sign-in lapsed: connect again.
      await env.HUB.delete(key(p))
      throw new HttpError(409, `${NAMES[p]} needs connecting again.`)
    }
    throw e
  }
}

/** Cron: keeps Outlook's sign-in from lapsing when Hub isn't opened for a while. */
export async function mailKeepAlive(env: Env): Promise<void> {
  if (!mailConfigured(env, 'microsoft')) return
  const t = await getJson<Tokens>(env, key('microsoft'))
  if (t && Date.now() - (t.refreshedAt ?? 0) > 24 * 60 * MINUTE) await accessToken(env, 'microsoft', true).catch((e) => console.warn('outlook refresh failed', e))
}

/** Calls the provider's API, refreshing the sign-in once if it has just expired. */
async function api<T>(env: Env, p: Provider, url: string, init: RequestInit = {}): Promise<T> {
  let token = await accessToken(env, p)
  const call = () => fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } })
  let res = await call()
  if (res.status === 401) {
    token = await accessToken(env, p, true)
    res = await call()
  }
  if (res.status === 204 || res.status === 202) return {} as T
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: string } | string }
  if (!res.ok) {
    const err = typeof data.error === 'object' ? data.error?.message || data.error?.code : data.error
    console.warn(`${p} api ${res.status}`, String(err ?? '').slice(0, 200))
    if (res.status === 403 && /insufficient.*scope|scope.*insufficient|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(String(err ?? ''))) {
      // Connected without the mail permission: forget it so the app offers Connect again
      // (a Google sign-in that Calendar still uses stays, just without Gmail).
      const t = p === 'google' ? await getJson<Tokens>(env, key(p)) : null
      if (t && calendarAccess(t) !== 'none') {
        await putJson(env, key(p), { ...t, scopes: scopeList(t.scopes).filter((s) => s !== GMAIL_SCOPE).join(' ') } satisfies Tokens)
        throw new HttpError(409, `${NAMES[p]} needs connecting again, with the box that lets Hub read and send email ticked.`)
      }
      await env.HUB.delete(key(p))
      throw new HttpError(409, `${NAMES[p]} needs connecting again, with the box that lets Hub read and send email ticked.`)
    }
    if (res.status === 403) throw new HttpError(403, `${NAMES[p]} didn’t allow that. ${err ?? ''}`.trim())
    if (res.status === 404) throw new HttpError(404, 'That email is gone (moved or deleted).')
    throw new HttpError(502, `${NAMES[p]} answered ${res.status}. Try again in a moment.`)
  }
  return data
}

/* ---------- Reading ---------- */

export async function mailList(env: Env, p: Provider, page: string | null): Promise<Response> {
  return json(p === 'google' ? await gmailList(env, page) : await graphList(env, page))
}

export async function mailMessage(env: Env, p: Provider, id: string): Promise<Response> {
  return json(p === 'google' ? await gmailMessage(env, id) : await graphMessage(env, id))
}

interface GmailHeader {
  name: string
  value: string
}
interface GmailPart {
  mimeType?: string
  filename?: string
  headers?: GmailHeader[]
  body?: { data?: string; size?: number }
  parts?: GmailPart[]
}
interface GmailMsg {
  id: string
  threadId: string
  snippet?: string
  labelIds?: string[]
  internalDate?: string
  payload?: GmailPart
}

async function gmailList(env: Env, page: string | null): Promise<{ messages: MailSummary[]; next?: string }> {
  const q = new URLSearchParams({ labelIds: 'INBOX', maxResults: String(PAGE) })
  if (page) q.set('pageToken', page)
  const list = await api<{ messages?: { id: string }[]; nextPageToken?: string }>(env, 'google', `${GMAIL}/messages?${q}`)
  const meta = 'format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date'
  const msgs = await Promise.all((list.messages ?? []).map((m) => api<GmailMsg>(env, 'google', `${GMAIL}/messages/${encodeURIComponent(m.id)}?${meta}`).catch(() => null)))
  return { messages: msgs.filter((m): m is GmailMsg => !!m).map(gmailSummary), next: list.nextPageToken }
}

function gmailSummary(m: GmailMsg): MailSummary {
  const h = headerMap(m.payload?.headers)
  return {
    id: m.id,
    threadId: m.threadId,
    from: parseAddress(h.from ?? ''),
    subject: decodeWords(h.subject ?? ''),
    snippet: decodeEntities(m.snippet ?? ''),
    date: new Date(Number(m.internalDate) || Date.parse(h.date ?? '') || Date.now()).toISOString(),
    unread: !!m.labelIds?.includes('UNREAD'),
  }
}

async function gmailMessage(env: Env, id: string): Promise<MailMessage> {
  const m = await api<GmailMsg>(env, 'google', `${GMAIL}/messages/${encodeURIComponent(id)}?format=full`)
  const h = headerMap(m.payload?.headers)
  const bodies: { text?: string; html?: string } = {}
  collectBodies(m.payload, bodies)
  const html = bodies.html && bodies.html.length <= MAX_HTML ? bodies.html : undefined
  return {
    ...gmailSummary(m),
    to: parseAddressList(h.to ?? ''),
    cc: parseAddressList(h.cc ?? ''),
    replyToAddresses: parseAddressList(h['reply-to'] ?? ''),
    text: (bodies.text ?? (bodies.html ? htmlToText(bodies.html) : m.snippet ?? '')).slice(0, MAX_TEXT),
    html,
    webLink: `https://mail.google.com/mail/u/0/#all/${m.threadId}`,
  }
}

function collectBodies(part: GmailPart | undefined, out: { text?: string; html?: string }) {
  if (!part) return
  // Attachments that happen to be text aren't the message.
  if (part.filename) return
  const data = part.body?.data
  // Gmail gives the part's bytes in its own charset (often windows-1252 / ISO-8859-1 in older systems).
  const charset = /charset\s*=\s*"?([\w.:-]+)/i.exec(headerMap(part.headers)['content-type'] ?? '')?.[1]
  if (data && part.mimeType === 'text/plain' && out.text === undefined) out.text = decodeB64u(data, charset)
  if (data && part.mimeType === 'text/html' && out.html === undefined) out.html = decodeB64u(data, charset)
  for (const p of part.parts ?? []) collectBodies(p, out)
}

interface GraphAddress {
  emailAddress?: { name?: string; address?: string }
}
interface GraphMsg {
  id: string
  conversationId?: string
  subject?: string
  from?: GraphAddress
  toRecipients?: GraphAddress[]
  ccRecipients?: GraphAddress[]
  replyTo?: GraphAddress[]
  receivedDateTime?: string
  bodyPreview?: string
  isRead?: boolean
  body?: { contentType?: string; content?: string }
  webLink?: string
}

const graphAddr = (a?: GraphAddress): Address => ({ name: a?.emailAddress?.name ?? '', email: a?.emailAddress?.address ?? '' })

function graphSummary(m: GraphMsg): MailSummary {
  return {
    id: m.id,
    threadId: m.conversationId ?? m.id,
    from: graphAddr(m.from),
    subject: m.subject ?? '',
    snippet: m.bodyPreview ?? '',
    date: m.receivedDateTime ?? new Date().toISOString(),
    unread: m.isRead === false,
  }
}

async function graphList(env: Env, page: string | null): Promise<{ messages: MailSummary[]; next?: string }> {
  let url: string
  if (page) {
    // Only ever follow Microsoft's own "next page" links.
    if (!page.startsWith(`${GRAPH}/me/`)) throw new HttpError(400, 'Bad page')
    url = page
  } else {
    const q = new URLSearchParams({
      $top: String(PAGE),
      $select: 'id,conversationId,subject,from,receivedDateTime,bodyPreview,isRead',
      $orderby: 'receivedDateTime desc',
    })
    url = `${GRAPH}/me/mailFolders/inbox/messages?${q}`
  }
  const data = await api<{ value?: GraphMsg[]; '@odata.nextLink'?: string }>(env, 'microsoft', url)
  return { messages: (data.value ?? []).map(graphSummary), next: data['@odata.nextLink'] }
}

async function graphMessage(env: Env, id: string): Promise<MailMessage> {
  const q = new URLSearchParams({ $select: 'id,conversationId,subject,from,toRecipients,ccRecipients,replyTo,receivedDateTime,bodyPreview,isRead,body,webLink' })
  const m = await api<GraphMsg>(env, 'microsoft', `${GRAPH}/me/messages/${encodeURIComponent(id)}?${q}`)
  const content = m.body?.content ?? ''
  const isHtml = m.body?.contentType?.toLowerCase() === 'html'
  return {
    ...graphSummary(m),
    to: (m.toRecipients ?? []).map(graphAddr),
    cc: (m.ccRecipients ?? []).map(graphAddr),
    replyToAddresses: (m.replyTo ?? []).map(graphAddr).filter((a) => a.email),
    text: (isHtml ? htmlToText(content) : content).slice(0, MAX_TEXT),
    html: isHtml && content.length <= MAX_HTML ? content : undefined,
    webLink: m.webLink,
  }
}

/* ---------- Archive, read, delete ---------- */

export type MailAction = 'archive' | 'read' | 'unread' | 'trash'
export const MAIL_ACTIONS: MailAction[] = ['archive', 'read', 'unread', 'trash']

export async function mailAct(env: Env, p: Provider, id: string, action: MailAction): Promise<Response> {
  const enc = encodeURIComponent(id)
  const post = (url: string, body?: unknown) =>
    api(env, p, url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  if (p === 'google') {
    if (action === 'trash') await post(`${GMAIL}/messages/${enc}/trash`)
    else {
      const change = action === 'archive' ? { removeLabelIds: ['INBOX'] } : action === 'read' ? { removeLabelIds: ['UNREAD'] } : { addLabelIds: ['UNREAD'] }
      await post(`${GMAIL}/messages/${enc}/modify`, change)
    }
  } else if (action === 'archive' || action === 'trash') {
    await post(`${GRAPH}/me/messages/${enc}/move`, { destinationId: action === 'archive' ? 'archive' : 'deleteditems' })
  } else {
    await api(env, p, `${GRAPH}/me/messages/${enc}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isRead: action === 'read' }) })
  }
  return json({ ok: true })
}

/* ---------- Sending ---------- */

const EMAIL = /^[^\s@<>(),;،؛:"[\]]+@[^\s@<>(),;،؛:"[\]]+\.[^\s@<>(),;،؛:"[\]]+$/

function addressList(v: unknown, field: string, required: boolean): string[] {
  const list = (Array.isArray(v) ? v : []).map((s) => String(s).trim()).filter(Boolean)
  if (required && list.length === 0) throw new HttpError(400, 'Add who it’s to.')
  if (list.length > 50) throw new HttpError(400, `Too many addresses in ${field}.`)
  for (const a of list) if (!EMAIL.test(a)) throw new HttpError(400, `“${a.slice(0, 80)}” isn’t an email address.`)
  return list
}

/** Sends an email (or a reply, when `replyTo` is the id of a message in this account). */
export async function mailSend(env: Env, p: Provider, body: Record<string, unknown>): Promise<Response> {
  const to = addressList(body.to, 'To', true)
  const cc = addressList(body.cc, 'Cc', false)
  // Cut by characters, not UTF-16 units, so an emoji at the end isn't split in half.
  const subject = Array.from(String(body.subject ?? '').replace(/[\r\n]+/g, ' ').trim()).slice(0, 300).join('')
  const text = String(body.body ?? '').slice(0, 50_000)
  if (!text.trim()) throw new HttpError(400, 'The email is empty.')
  const replyTo = typeof body.replyTo === 'string' && body.replyTo ? body.replyTo : undefined

  // The app sends its draft id as `key`: if the answer to a send that worked got lost (phone
  // went to sleep, signal dropped) and you tap Send again, the same email isn't sent twice.
  const sentKey = typeof body.key === 'string' && body.key ? `mail-sent:${await sha256hex(JSON.stringify([p, body.key, to, cc, subject, text, replyTo ?? '']))}` : ''
  if (sentKey && (await env.HUB.get(sentKey))) return json({ ok: true, repeat: true })

  const id = p === 'google' ? await gmailSend(env, { to, cc, subject, text, replyTo }) : await graphSend(env, { to, cc, subject, text, replyTo })
  if (sentKey) await env.HUB.put(sentKey, '1', { expirationTtl: 86400 }).catch(() => {})
  return json({ ok: true, id })
}

interface Outgoing {
  to: string[]
  cc: string[]
  subject: string
  text: string
  replyTo?: string
}

const gone = (e: unknown) => e instanceof HttpError && e.status === 404

async function gmailSend(env: Env, m: Outgoing): Promise<string | undefined> {
  let threadId: string | undefined
  let inReplyTo: string | undefined
  let references: string | undefined
  if (m.replyTo) {
    // If the email being answered has since been deleted, send the reply on its own rather than not at all.
    const orig = await api<GmailMsg>(
      env,
      'google',
      `${GMAIL}/messages/${encodeURIComponent(m.replyTo)}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References`,
    ).catch((e) => {
      if (gone(e)) return null
      throw e
    })
    if (orig) {
      const h = headerMap(orig.payload?.headers)
      threadId = orig.threadId
      inReplyTo = h['message-id']
      references = [h.references, h['message-id']].filter(Boolean).join(' ')
    }
  }
  const raw = buildMime({ ...m, inReplyTo, references })
  const sent = await api<{ id?: string }>(env, 'google', `${GMAIL}/messages/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw, threadId }),
  })
  return sent.id
}

async function graphSend(env: Env, m: Outgoing): Promise<undefined> {
  const recipients = (list: string[]) => list.map((address) => ({ emailAddress: { address } }))
  const post = (url: string, body: unknown) => api(env, 'microsoft', url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (m.replyTo) {
    try {
      // Outlook adds the earlier messages below the reply, like replying in Outlook itself.
      await post(`${GRAPH}/me/messages/${encodeURIComponent(m.replyTo)}/reply`, {
        message: { ...(m.subject ? { subject: m.subject } : {}), toRecipients: recipients(m.to), ccRecipients: recipients(m.cc) },
        comment: textToHtml(m.text),
      })
      return
    } catch (e) {
      // The email being answered was deleted: send the reply as a new email instead.
      if (!gone(e)) throw e
    }
  }
  await post(`${GRAPH}/me/sendMail`, {
    message: { subject: m.subject, body: { contentType: 'Text', content: m.text }, toRecipients: recipients(m.to), ccRecipients: recipients(m.cc) },
    saveToSentItems: true,
  })
}

/** A plain-text email as base64url RFC 822, the way Gmail's API takes it. */
export function buildMime(m: { to: string[]; cc: string[]; subject: string; text: string; inReplyTo?: string; references?: string }): string {
  const lines = [`To: ${m.to.join(', ')}`]
  if (m.cc.length) lines.push(`Cc: ${m.cc.join(', ')}`)
  lines.push(`Subject: ${encodeWord(m.subject)}`)
  if (m.inReplyTo) lines.push(`In-Reply-To: ${oneLine(m.inReplyTo)}`)
  if (m.references) lines.push(`References: ${oneLine(m.references)}`)
  lines.push('MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '')
  const body = b64(new TextEncoder().encode(m.text.replace(/\r?\n/g, '\r\n')))
  lines.push(...(body.match(/.{1,76}/g) ?? []))
  return b64(new TextEncoder().encode(lines.join('\r\n'))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/* ---------- Helpers ---------- */

const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

function b64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function decodeB64u(data: string, charset = 'utf-8'): string {
  const bytes = Uint8Array.from(atob(data.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
  try {
    return new TextDecoder(charset).decode(bytes)
  } catch {
    // Unknown charset name: UTF-8 is the best guess.
    return new TextDecoder().decode(bytes)
  }
}

/**
 * Subject lines outside plain ASCII need RFC 2047 encoding: encoded words of at most 75
 * characters that never split a character, on folded lines (a 300-character Chinese or
 * Arabic subject as one word would pass the 998-character header line limit).
 */
export function encodeWord(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return s
  const enc = new TextEncoder()
  const words: string[] = []
  let chunk = ''
  for (const ch of s) {
    // 45 bytes is 60 base64 characters: 72 with the =?UTF-8?B?…?= around them.
    if (chunk && enc.encode(chunk + ch).length > 45) {
      words.push(chunk)
      chunk = ''
    }
    chunk += ch
  }
  if (chunk) words.push(chunk)
  return words.map((w) => `=?UTF-8?B?${b64(enc.encode(w))}?=`).join('\r\n ')
}

/** Decodes RFC 2047 words (=?UTF-8?B?…?= / =?…?Q?…?=) in headers. */
export function decodeWords(s: string): string {
  return s.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=(\s+(?==\?))?/g, (_, charset: string, enc: string, data: string) => {
    try {
      const bytes =
        enc.toUpperCase() === 'B'
          ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
          : Uint8Array.from(data.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16))), (c) => c.charCodeAt(0))
      return new TextDecoder(charset).decode(bytes)
    } catch {
      return data
    }
  })
}

function headerMap(headers: GmailHeader[] | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const h of headers ?? []) out[h.name.toLowerCase()] ??= h.value
  return out
}

/** "Name <a@b.c>" or "a@b.c" → { name, email } */
export function parseAddress(s: string): Address {
  const v = decodeWords(s).trim()
  const m = /^(.*?)\s*<([^>]+)>\s*$/.exec(v)
  if (m) return { name: m[1].replace(/^"|"$/g, '').trim(), email: m[2].trim() }
  return { name: '', email: v }
}

/** Splits a header address list on commas that aren't inside quotes. */
export function parseAddressList(s: string): Address[] {
  const parts: string[] = []
  let cur = ''
  let quoted = false
  for (const ch of s) {
    if (ch === '"') quoted = !quoted
    if (ch === ',' && !quoted) {
      parts.push(cur)
      cur = ''
    } else cur += ch
  }
  parts.push(cur)
  return parts.map((p) => p.trim()).filter(Boolean).map(parseAddress)
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

/** Rough plain text from an HTML email, for previews and the AI. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|tr|li|h[1-6]|blockquote)>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function textToHtml(text: string): string {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return `<div>${esc.replace(/\r?\n/g, '<br>')}</div>`
}
