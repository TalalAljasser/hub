import { isThisWeek, isThisYear, isToday } from 'date-fns'
import {
  Archive,
  ArrowUpRight,
  Check,
  ListPlus,
  Loader2,
  Mail,
  MailOpen,
  Mic,
  PenLine,
  RefreshCw,
  Reply,
  Send,
  Sparkles,
  Square as StopIcon,
  Trash2,
  Undo2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, Card, Empty, IconButton, PageHeader, Segmented, Sheet, cx } from '../components/ui'
import { APP_NAME } from '../config'
import { msg, t, tn } from '../i18n'
import type { Go } from '../lib/hooks'
import { useOnline } from '../lib/hooks'
import { formatClock, formatDate, weekStart } from '../lib/dates'
import {
  DEFAULT_MAIL,
  PROVIDERS,
  PROVIDER_NAME,
  connectMail,
  connectedProviders,
  deleteDraft,
  displayName,
  getMessage,
  isEmail,
  loadMore,
  mailAction,
  newDraft,
  polish,
  preferredProvider,
  replyRecipients,
  saveDraft,
  sendMail,
  splitAddresses,
  useContacts,
  useDictation,
  useDrafts,
  useInbox,
  useMailStatus,
  type Address,
  type Draft,
  type MailItem,
  type MailMessage,
  type MailPrefs,
  type MailStatus,
  type Provider,
} from '../lib/mail'
import { usePref } from '../lib/prefs'
import { PUSH_CONFIGURED } from '../lib/push'
import { addTask } from '../store'
import { AiNotReady } from '../features/ai/parts'
import { useAiState } from '../features/ai/status'
import { EmailInsight } from '../features/mail/Insight'
import { TriageBar, TriagePicker, TriageTag, type TriageFilter } from '../features/mail/TriageBar'
import { mailKey, triageCounts, type Triage } from '../features/mail/triage'
import { setTriage, useTriage } from '../features/mail/useTriage'
import { noteServerError, serverErrorMessage, useServerAccess } from '../features/profile/serverAccess'
import { ServerNote } from '../features/profile/ServerNote'

/** The message for a failed server call (the calm one when the server isn't open to this account). */
function errText(e: unknown): string {
  noteServerError(e)
  return serverErrorMessage(e)
}

/** What happened when you came back from Google's or Microsoft's sign-in page (English, msg: shown with t()). */
const LINK_RESULT: Record<string, { text: string; ok?: boolean }> = {
  connected: { text: msg('Connected. Loading your inbox…'), ok: true },
  denied: { text: msg('Not connected: you cancelled or didn’t allow access.') },
  admin: { text: msg('Your organisation only lets its IT team approve apps that read email, so Outlook can’t connect. Outlook emails you write here open in Outlook to send.') },
  scopes: { text: msg('Not connected: {app} needs the box that lets it read, compose and send email ticked on Google’s screen. Connect again and tick it.') },
  error: { text: msg('Couldn’t finish connecting. Try again.') },
  expired: { text: msg('That took too long. Try connecting again.') },
}

type Filter = 'all' | Provider

export function MailPage({ go, params }: { go: Go; params: URLSearchParams }) {
  const access = useServerAccess()
  if (!PUSH_CONFIGURED) return <Empty icon={<Mail size={28} />} title={t('Email needs the {app} server', { app: APP_NAME })} />
  // Not open to this account yet: one calm note rather than an error from every call.
  if (access === 'owner-only') return <ServerNote />
  return <Inbox go={go} params={params} />
}

function Inbox({ go, params }: { go: Go; params: URLSearchParams }) {
  const { status, refresh: refreshStatus, error: statusError } = useMailStatus()
  const providers = connectedProviders(status)
  const [filter, setFilter] = useState<Filter>('all')
  const shown = filter === 'all' ? providers : providers.filter((p) => p === filter)
  const inbox = useInbox(shown)
  const drafts = useDrafts()
  const contacts = useContacts(inbox.items)
  const online = useOnline()
  const [open, setOpen] = useState<MailItem | null>(null)
  const [compose, setCompose] = useState<{ draft: Draft; replyText?: string } | null>(null)
  const [note, setNote] = useState('')
  const link = params.get('link')
  const [linkWho, linkResult] = (link ?? '').split('-')
  // From the address bar: only known values (a made-up ?link= mustn't reach Object.prototype).
  const linkProvider = PROVIDERS.find((p) => p === linkWho)
  const banner = linkResult && Object.hasOwn(LINK_RESULT, linkResult) ? LINK_RESULT[linkResult] : undefined
  const defaultProvider: Provider = providers[0] ?? 'google'

  // Coming back from connecting: check what's connected now.
  useEffect(() => {
    if (link) void refreshStatus()
  }, [link, refreshStatus])

  // Opened with ?compose=1 (hub "Write") or ?draft=<id> (quick add).
  const draftParam = params.get('draft')
  const composeParam = params.get('compose')
  const handled = useRef('')
  useEffect(() => {
    const k = `${draftParam}|${composeParam}`
    if (handled.current === k) return
    if (draftParam) {
      const d = drafts.find((x) => x.id === draftParam)
      if (!d) return
      handled.current = k
      setCompose({ draft: d })
    } else if (composeParam) {
      handled.current = k
      // Read from what's saved: the connected accounts may not be loaded on this first render.
      void preferredProvider().then((p) => setCompose({ draft: newDraft(p) }))
    }
  }, [draftParam, composeParam, drafts])

  const flash = useCallback((text: string) => {
    setNote(text)
    setTimeout(() => setNote((n) => (n === text ? '' : n)), 3500)
  }, [])

  const [moreError, setMoreError] = useState('')
  const loadOlder = () => {
    setMoreError('')
    void Promise.all(inbox.more.map(loadMore)).catch((e) => setMoreError(errText(e)))
  }

  const unread = inbox.items.filter((m) => m.unread).length
  const triage = useTriage(inbox.items)
  const [group, setGroup] = useState<TriageFilter>('all')
  const grouped = triage.show && group !== 'all'
  const listed = grouped ? inbox.items.filter((m) => triage.cache[mailKey(m)]?.c === group) : inbox.items

  return (
    <div className="space-y-4">
      {banner && (
        <p
          className={cx(
            'rounded-xl px-3 py-2 text-sm',
            banner.ok ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-100',
          )}
        >
          {linkProvider && `${PROVIDER_NAME[linkProvider]}: `}
          {t(banner.text, { app: APP_NAME })}
        </p>
      )}
      {note && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
          <Check size={16} /> {note}
        </p>
      )}

      <PageHeader
        subtitle={providers.length ? (unread ? tn(unread, '{n} unread', '{n} unread') : t('All read')) : undefined}
        action={
          <div className="flex items-center gap-1">
            {providers.length > 0 && (
              <IconButton label={t('Check for new emails')} onClick={() => void inbox.refresh()} disabled={inbox.loading || !online}>
                <RefreshCw size={17} className={cx(inbox.loading && 'animate-spin')} />
              </IconButton>
            )}
            <Button variant="primary" onClick={() => setCompose({ draft: newDraft(defaultProvider) })}>
              <PenLine size={16} /> {t('Write')}
            </Button>
          </div>
        }
      />

      {providers.length === 0 && <ConnectCard status={status} error={statusError} />}

      {drafts.length > 0 && (
        <Card title={t('Drafts ({count})', { count: drafts.length })} icon={<PenLine size={15} className="text-slate-400" />}>
          <ul className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
            {drafts.slice(0, 5).map((d) => (
              <li key={d.id}>
                <button className="flex w-full items-baseline gap-2 py-2 text-start" onClick={() => setCompose({ draft: d })}>
                  <span className="min-w-0 flex-1 truncate text-sm">
                    <span className="font-medium">{d.subject || d.to || t('Untitled')}</span>
                    <span className="text-slate-500 dark:text-slate-400"> · {d.body.slice(0, 80) || t('Empty')}</span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">{shortDate(new Date(d.updatedAt).toISOString())}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {providers.length > 1 && (
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('All') },
            { value: 'google', label: 'Gmail' },
            { value: 'microsoft', label: 'Outlook' },
          ]}
        />
      )}

      {providers.length > 0 && triage.show && inbox.items.length > 0 && (
        <TriageBar value={group} onChange={setGroup} counts={triageCounts(inbox.items, triage.cache)} busy={triage.busy} error={triage.error} onRetry={triage.retry} />
      )}

      {providers.length > 0 && (
        <section className="card overflow-hidden">
          {!online && <p className="border-b border-slate-100 px-4 py-2 text-xs text-amber-700 dark:border-slate-800 dark:text-amber-300">{t('Offline: showing saved emails.')}</p>}
          {inbox.error && <p className="border-b border-slate-100 px-4 py-2 text-xs text-rose-600 dark:border-slate-800 dark:text-rose-400">{inbox.error}</p>}
          {listed.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {inbox.loading
                ? t('Loading your inbox…')
                : grouped && inbox.items.length > 0
                  ? triage.busy
                    ? t('Sorting your emails…')
                    : t('No emails in this group right now.')
                  : t('Nothing in your inbox. Nice.')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {listed.map((m) => (
                <MailRow
                  key={`${m.provider}:${m.id}`}
                  m={m}
                  tag={providers.length > 1 && filter === 'all'}
                  triage={triage.cache[mailKey(m)]?.c}
                  onOpen={() => setOpen(m)}
                />
              ))}
            </ul>
          )}
          {inbox.more.length > 0 && online && (
            <div className="border-t border-slate-100 p-2 text-center dark:border-slate-800">
              <Button size="sm" variant="ghost" onClick={loadOlder}>
                {t('Older emails')}
              </Button>
              {moreError && (
                <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {moreError}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {open && (
        <MessageSheet
          item={open}
          triage={triage.show ? (triage.cache[mailKey(open)]?.c ?? null) : undefined}
          onClose={() => setOpen(null)}
          onReply={(msg) => {
            setOpen(null)
            const subject = /^re:/i.test(msg.subject) ? msg.subject : `Re: ${msg.subject}`
            setCompose({
              draft: newDraft(open.provider, {
                to: replyRecipients(msg),
                subject,
                replyTo: { id: msg.id, from: `${displayName(msg.from)} <${msg.from.email}>`, subject: msg.subject },
              }),
              replyText: msg.text,
            })
          }}
          onDone={(text) => {
            setOpen(null)
            flash(text)
          }}
        />
      )}

      {compose && (
        <ComposeSheet
          key={compose.draft.id}
          initial={compose.draft}
          replyText={compose.replyText}
          status={status}
          contacts={contacts}
          onClose={(sent) => {
            setCompose(null)
            if (draftParam || composeParam) go('mail')
            if (sent) {
              flash(sent)
              void inbox.refresh()
            }
          }}
        />
      )}
    </div>
  )
}

/* ---------- Connecting ---------- */

function ConnectCard({ status, error }: { status: MailStatus; error: string }) {
  const [busy, setBusy] = useState<Provider | null>(null)
  const [err, setErr] = useState('')
  const online = useOnline()
  const any = status.google.configured || status.microsoft.configured
  async function connect(p: Provider) {
    setBusy(p)
    setErr('')
    try {
      await connectMail(p)
    } catch (e) {
      setErr(errText(e))
      setBusy(null)
    }
  }
  return (
    <Card title={t('Connect your email')} icon={<Mail size={16} className="text-cyan-600" />}>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        {t('See your inbox here, turn emails into tasks, and write emails by typing or talking. Claude tidies them up and {app} sends them.', { app: APP_NAME })}
      </p>
      {!any && status.updatedAt > 0 && <p className="mt-3 text-sm text-amber-800 dark:text-amber-200">{t('Almost ready: the {app} server still needs its email keys.', { app: APP_NAME })}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {(['google', 'microsoft'] as Provider[]).map(
          (p) =>
            status[p].configured && (
              <Button key={p} variant="primary" disabled={!!busy || !online} onClick={() => void connect(p)}>
                {busy === p ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />} {t('Connect {provider}', { provider: PROVIDER_NAME[p] })}
              </Button>
            ),
        )}
      </div>
      {(err || error) && <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{err || error}</p>}
    </Card>
  )
}

/* ---------- Inbox ---------- */

function shortDate(iso: string): string {
  const d = new Date(iso)
  if (isToday(d)) return formatClock(d)
  if (isThisWeek(d, { weekStartsOn: weekStart() })) return formatDate(d, { weekday: 'short' })
  return formatDate(d, isThisYear(d) ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })
}

function MailRow({ m, tag, triage, onOpen }: { m: MailItem; tag: boolean; triage?: Triage; onOpen: () => void }) {
  return (
    <li>
      <button onClick={onOpen} className="flex w-full gap-3 px-4 py-3 text-start transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
        <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', m.unread ? 'bg-accent-500' : 'bg-transparent')} aria-label={m.unread ? t('Unread') : undefined} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={cx('min-w-0 flex-1 truncate text-[15px]', m.unread ? 'font-semibold' : 'font-medium text-slate-700 dark:text-slate-200')}>
              {displayName(m.from)}
            </span>
            <TriageTag c={triage} />
            {tag &&<span className="shrink-0 text-xs font-semibold tracking-wide text-slate-400 uppercase">{m.provider === 'google' ? 'Gmail' : 'Outlook'}</span>}
            <span className="shrink-0 text-xs text-slate-400 tabular-nums">{shortDate(m.date)}</span>
          </span>
          <span className={cx('block truncate text-sm', m.unread ? 'font-medium' : 'text-slate-600 dark:text-slate-300')}>{m.subject || t('(no subject)')}</span>
          <span className="block truncate text-sm text-slate-500 dark:text-slate-400">{m.snippet}</span>
        </span>
      </button>
    </li>
  )
}

/* ---------- Reading ---------- */

function MessageSheet({
  item,
  triage,
  onClose,
  onReply,
  onDone,
}: {
  item: MailItem
  /** Its inbox group; null when not sorted yet, undefined when sorting is off */
  triage?: Triage | null
  onClose: () => void
  onReply: (m: MailMessage) => void
  onDone: (text: string) => void
}) {
  const [msg, setMsg] = useState<MailMessage | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    getMessage(item.provider, item.id)
      .then((m) => {
        if (!alive) return
        setMsg(m)
        if (item.unread) void mailAction(item, 'read').catch(() => {})
      })
      .catch((e) => alive && setErr(errText(e)))
    return () => {
      alive = false
    }
  }, [item])

  async function act(action: 'archive' | 'trash' | 'unread', done: string) {
    setBusy(true)
    try {
      await mailAction(item, action)
      onDone(done)
    } catch (e) {
      setErr(errText(e))
      setBusy(false)
    }
  }

  async function makeTask() {
    const from = displayName(item.from)
    await addTask({
      title: (item.subject || t('Email from {name}', { name: from })).slice(0, 140),
      notes: [t('From {name} <{email}>, {date}', { name: from, email: item.from.email, date: formatDate(new Date(item.date), { day: 'numeric', month: 'short', year: 'numeric' }) }), msg?.webLink]
        .filter(Boolean)
        .join('\n'),
      priority: 0,
    })
    onDone(t('Added to Tasks.'))
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={item.subject || t('(no subject)')}
      footer={
        <>
          <div className="flex items-center gap-0.5">
            <IconButton label={t('Archive')} onClick={() => void act('archive', t('Archived.'))} disabled={busy}>
              <Archive size={18} />
            </IconButton>
            <IconButton label={t('Delete')} onClick={() => void act('trash', t('Moved to the bin.'))} disabled={busy}>
              <Trash2 size={18} />
            </IconButton>
            <IconButton label={t('Mark as unread')} onClick={() => void act('unread', t('Marked as unread.'))} disabled={busy}>
              <MailOpen size={18} />
            </IconButton>
            {msg?.webLink && (
              <a
                href={msg.webLink}
                target="_blank"
                rel="noreferrer"
                aria-label={t('Open in {provider}', { provider: item.provider === 'google' ? 'Gmail' : 'Outlook' })}
                title={t('Open in {provider}', { provider: item.provider === 'google' ? 'Gmail' : 'Outlook' })}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <ArrowUpRight size={18} className="rtl:-scale-x-100" />
              </a>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => void makeTask()} disabled={busy}>
              <ListPlus size={16} /> {t('Task')}
            </Button>
            <Button variant="primary" onClick={() => msg && onReply(msg)} disabled={!msg || busy}>
              <Reply size={16} className="rtl:-scale-x-100" /> {t('Reply')}
            </Button>
          </div>
        </>
      }
    >
      <div className="mb-3 text-sm">
        <p className="font-semibold">
          {displayName(item.from)} <span className="font-normal text-slate-500 dark:text-slate-400">&lt;{item.from.email}&gt;</span>
        </p>
        {msg && msg.to.length > 0 && (
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {t('To {names}', { names: msg.to.map(displayName).join(t(', ')) })}
            {msg.cc.length > 0 && ` · ${t('Cc {names}', { names: msg.cc.map(displayName).join(t(', ')) })}`}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-400">{formatDate(new Date(item.date), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
          {triage !== undefined && <TriagePicker value={triage ?? undefined} onChange={(c) => void setTriage(item, c)} />}
        </div>
      </div>
      <EmailInsight item={item} msg={msg} />
      {err && <p className="mb-3 text-sm text-rose-600 dark:text-rose-400">{err}</p>}
      {!msg && !err && (
        <p className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" /> {t('Opening…')}
        </p>
      )}
      {msg && (msg.html ? <HtmlBody html={msg.html} /> : <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{msg.text}</p>)}
    </Sheet>
  )
}

/** An HTML email, shown in a locked-down frame: no scripts, and no outside images until you ask. */
function HtmlBody({ html }: { html: string }) {
  const [images, setImages] = useState(false)
  const remote = /<img[^>]+src=["']?https?:/i.test(html) || /url\(\s*["']?https?:/i.test(html)
  const csp = images
    ? "default-src 'none'; img-src https: data:; style-src 'unsafe-inline' https:; font-src https: data:"
    : "default-src 'none'; img-src data:; style-src 'unsafe-inline'"
  // The email's own <meta> and <base> go: a meta refresh would load the sender's page in the
  // frame (CSP doesn't cover navigation, so that's a read receipt even with pictures off).
  let body = html
  // Repeat so "<me<meta>ta …>" can't put one back together.
  for (let prev = ''; prev !== body; ) {
    prev = body
    body = body.replace(/<(meta|base)\b[^>]*>/gi, '')
  }
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:12px;font:14px/1.5 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;color:#0f172a;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%!important}</style></head><body>${body}</body></html>`
  return (
    <div>
      {remote && !images && (
        <button onClick={() => setImages(true)} className="mb-2 text-xs font-medium text-accent-700 dark:text-accent-300">
          {t('Show pictures (the sender can see you opened it)')}
        </button>
      )}
      <iframe
        title={t('Email')}
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        srcDoc={doc}
        className="h-[60dvh] w-full rounded-xl border border-slate-200 bg-white dark:border-slate-700"
      />
    </div>
  )
}

/* ---------- Writing ---------- */

/** Quick changes for Claude: sent in English (as the server expects), shown with t(). */
const CHANGES = [msg('Shorter'), msg('More formal'), msg('Friendlier'), msg('Fix my grammar only')]

function ComposeSheet({
  initial,
  replyText,
  status,
  contacts,
  onClose,
}: {
  initial: Draft
  replyText?: string
  status: MailStatus
  contacts: Address[]
  onClose: (sent?: string) => void
}) {
  const [d, setD] = useState<Draft>(initial)
  const [mailPrefs, setMailPrefs] = usePref<MailPrefs>('mail', DEFAULT_MAIL)
  const connected = connectedProviders(status)
  const online = useOnline()
  const [busy, setBusy] = useState<'polish' | 'send' | null>(null)
  const [err, setErr] = useState('')
  const [before, setBefore] = useState<Draft | null>(null)
  const [ask, setAsk] = useState('')
  const [confirm, setConfirm] = useState(false)
  const dirty = useRef(false)

  const update = (patch: Partial<Draft>) => {
    dirty.current = true
    setConfirm(false)
    setD((cur) => ({ ...cur, ...patch }))
  }

  // Keep the draft saved (and synced) as you write.
  useEffect(() => {
    if (!dirty.current) return
    const t = setTimeout(() => {
      // Not while it's being sent: a save landing after sendMail deletes the draft would bring it back.
      if (dirty.current && (d.body.trim() || d.subject.trim() || d.to.trim())) void saveDraft(d)
    }, 700)
    return () => clearTimeout(t)
  }, [d])

  const dictation = useDictation((text) => {
    dirty.current = true
    setD((cur) => ({ ...cur, body: cur.body ? `${cur.body.replace(/\s+$/, '')} ${text}` : text }))
  })

  const canSendHere = connected.includes(d.provider)
  const toList = splitAddresses(d.to)
  const badTo = toList.filter((a) => !isEmail(a))
  const name = mailPrefs.signName || status[d.provider].name.split(/\s+/)[0] || ''

  async function runPolish(change?: string) {
    // Tapping this right after talking is normal: stop listening, and keep what's still on its way (below).
    dictation.stop()
    const sentBody = d.body
    setBusy('polish')
    setErr('')
    try {
      let reply = d.replyTo ? { from: d.replyTo.from, subject: d.replyTo.subject, text: replyText ?? '' } : undefined
      // A reply draft opened later (or on another device) needs the original again.
      if (reply && !reply.text && d.replyTo) reply = { ...reply, text: (await getMessage(d.provider, d.replyTo.id).catch(() => null))?.text ?? '' }
      const res = await polish({
        provider: d.provider,
        notes: before || change ? '' : d.body,
        current: before || change ? { to: d.to, subject: d.subject, body: d.body } : undefined,
        change,
        replyTo: reply,
        contacts,
        name,
      })
      setBefore((b) => b ?? d)
      dirty.current = true
      setConfirm(false)
      setD((cur) => {
        // Words dictated after the notes went to Claude go under its version instead of being lost.
        const extra = cur.body.startsWith(sentBody) ? cur.body.slice(sentBody.length).trim() : ''
        return {
          ...cur,
          to: cur.to.trim() ? cur.to : res.to.join(', '),
          // A reply keeps its "Re: …" subject: Gmail only threads a reply whose subject matches.
          subject: cur.replyTo ? cur.subject || res.subject : res.subject || cur.subject,
          body: extra ? `${res.body}\n\n${extra}` : res.body,
        }
      })
      setAsk('')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(null)
    }
  }

  async function send() {
    if (!confirm) {
      setConfirm(true)
      return
    }
    setBusy('send')
    setErr('')
    dirty.current = false
    try {
      await sendMail(d)
      onClose(t('Sent to {names}.', { names: toList.join(t(', ')) }))
    } catch (e) {
      dirty.current = true
      setErr(errText(e))
      setConfirm(false)
      setBusy(null)
    }
  }

  function close() {
    dictation.stop()
    if (d.body.trim() || d.subject.trim() || d.to.trim()) void saveDraft(d)
    else void deleteDraft(d.id)
    onClose()
  }

  // No connected account to send from: hand it to the mail app instead.
  // Mail apps don't read the Arabic keyboard's ، and ؛ as separators.
  const linkTo = d.to.replace(/[،؛]/g, ',')
  const mailto = `mailto:${encodeURIComponent(linkTo)}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`
  const outlook = `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(linkTo)}&subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`

  const suggestions = useMemo(() => {
    const last = d.to.split(/[,;،؛]/).pop()?.trim().toLowerCase() ?? ''
    if (!last || isEmail(last)) return []
    return contacts.filter((c) => c.email.toLowerCase().includes(last) || c.name.toLowerCase().includes(last)).slice(0, 4)
  }, [d.to, contacts])

  const pick = (c: Address) => {
    const parts = d.to.split(/[,;،؛]/)
    parts[parts.length - 1] = ` ${c.email}`
    update({ to: `${parts.join(',').trim()}, ` })
  }

  return (
    <Sheet
      open
      onClose={close}
      title={d.replyTo ? t('Reply') : t('New email')}
      footer={
        <>
          <Button
            variant="danger"
            onClick={() => {
              dictation.stop()
              void deleteDraft(d.id)
              onClose()
            }}
          >
            <Trash2 size={16} /> {t('Discard')}
          </Button>
          {canSendHere ? (
            <Button variant="primary" disabled={!!busy || !online || toList.length === 0 || badTo.length > 0 || !d.body.trim()} onClick={() => void send()}>
              {busy === 'send' ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} className="rtl:-scale-x-100" />}
              {confirm
                ? toList.length === 1
                  ? t('Send to {name}?', { name: displayName({ name: '', email: toList[0] }) })
                  : tn(toList.length, 'Send to {n} people?', 'Send to {n} people?')
                : t('Send')}
            </Button>
          ) : (
            <a
              href={d.provider === 'microsoft' ? outlook : mailto}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-accent-700"
            >
              <ArrowUpRight size={16} className="rtl:-scale-x-100" /> {d.provider === 'microsoft' ? t('Open in {provider}', { provider: 'Outlook' }) : t('Open in Mail')}
            </a>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="w-12 shrink-0 text-xs font-medium text-slate-500">{t('From')}</span>
          {d.replyTo ? (
            <span className="text-sm">{status[d.provider].email || PROVIDER_NAME[d.provider]}</span>
          ) : (
            <Segmented
              value={d.provider}
              onChange={(provider) => update({ provider })}
              options={PROVIDERS.map((p) => ({ value: p, label: PROVIDER_NAME[p] }))}
            />
          )}
        </div>
        <div>
          <label className="flex items-center gap-2">
            <span className="w-12 shrink-0 text-xs font-medium text-slate-500">{t('To')}</span>
            <input
              className="field flex-1"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={d.to}
              onChange={(e) => update({ to: e.target.value })}
              placeholder={t('Name or email (Claude can fill this in)')}
            />
          </label>
          {suggestions.length > 0 && (
            <div className="mt-1.5 ms-14 flex flex-wrap gap-1.5">
              {suggestions.map((c) => (
                <button key={c.email} onClick={() => pick(c)} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {c.name ? `${c.name} · ` : ''}
                  {c.email}
                </button>
              ))}
            </div>
          )}
          {badTo.length > 0 && !suggestions.length && !/[,،]$/.test(d.to.trim()) && (
            <p className="mt-1 ms-14 text-xs text-slate-400">{t('Pick a suggestion or type a full email address.')}</p>
          )}
        </div>
        <label className="flex items-center gap-2">
          <span className="w-12 shrink-0 text-xs font-medium text-slate-500">{t('Subject')}</span>
          <input className="field flex-1" value={d.subject} onChange={(e) => update({ subject: e.target.value })} placeholder={before ? '' : t('Optional: Claude can write it')} />
        </label>

        <div className="relative">
          <textarea
            className="field min-h-48 w-full resize-y pb-12 leading-relaxed"
            value={d.body}
            readOnly={busy === 'polish'}
            onChange={(e) => update({ body: e.target.value })}
            placeholder={`${t('Type or tap the mic and say what you want, e.g.')}\n${t('“tell alex I’m running 15 minutes late for tomorrow’s meeting, ask if we can start at 10:15 instead”')}`}
          />
          {dictation.listening && dictation.interim && (
            <p className="pointer-events-none absolute start-3 bottom-12 end-3 truncate text-sm text-slate-400 italic">{dictation.interim}</p>
          )}
          {dictation.supported && (
            <button
              type="button"
              onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}
              aria-label={dictation.listening ? t('Stop listening') : t('Talk')}
              className={cx(
                'absolute end-2 bottom-2 inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition',
                dictation.listening ? 'animate-pulse bg-rose-500 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200',
              )}
            >
              {dictation.listening ? <StopIcon size={14} fill="currentColor" /> : <Mic size={16} />}
              {dictation.listening ? t('Done') : t('Talk')}
            </button>
          )}
        </div>
        {dictation.error && <p className="text-xs text-rose-600 dark:text-rose-400">{dictation.error}</p>}

        <PolishBar
          polished={!!before}
          busy={busy === 'polish'}
          disabled={!!busy || !online || !d.body.trim()}
          onPolish={() => void runPolish()}
          onChange={(c) => void runPolish(c)}
          onUndo={() => {
            if (before) update({ to: before.to, subject: before.subject, body: before.body })
            setBefore(null)
          }}
          ask={ask}
          setAsk={setAsk}
        />

        {!mailPrefs.signName && status[d.provider].name && before && (
          <p className="text-xs text-slate-400">
            {t('Signed as {name}.', { name })}{' '}
            <button className="underline" onClick={() => void setMailPrefs({ signName: name })}>
              {t('Keep it')}
            </button>
          </p>
        )}
        {!canSendHere && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {d.provider === 'microsoft'
              ? t('{provider} isn’t connected, so this opens in Outlook for you to send.', { provider: PROVIDER_NAME[d.provider] })
              : t('{provider} isn’t connected, so this opens in your mail app for you to send.', { provider: PROVIDER_NAME[d.provider] })}
          </p>
        )}
        {err && <p className="text-sm text-rose-600 dark:text-rose-400">{err}</p>}
      </div>
    </Sheet>
  )
}

function PolishBar({
  polished,
  busy,
  disabled,
  onPolish,
  onChange,
  onUndo,
  ask,
  setAsk,
}: {
  polished: boolean
  busy: boolean
  disabled: boolean
  onPolish: () => void
  onChange: (change: string) => void
  onUndo: () => void
  ask: string
  setAsk: (s: string) => void
}): ReactNode {
  const ai = useAiState()
  if (!polished && ai !== 'ready' && ai !== 'checking' && ai !== 'offline') return <AiNotReady state={ai} />
  if (!polished) {
    return (
      <Button variant="subtle" className="w-full" disabled={disabled} onClick={onPolish}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} className="text-violet-500" />} {busy ? t('Writing…') : t('Write it properly')}
      </Button>
    )
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {CHANGES.map((c) => (
          <button
            key={c}
            disabled={disabled}
            onClick={() => onChange(c)}
            className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700 disabled:opacity-50 dark:bg-violet-500/10 dark:text-violet-300"
          >
            {t(c)}
          </button>
        ))}
        <button disabled={busy} onClick={onUndo} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-slate-500 disabled:opacity-50">
          <Undo2 size={12} className="rtl:-scale-x-100" /> {t('Undo')}
        </button>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (ask.trim()) onChange(ask.trim())
        }}
      >
        <input className="field flex-1" value={ask} onChange={(e) => setAsk(e.target.value)} placeholder={t('Ask for a change: “mention the deadline”')} />
        <Button type="submit" disabled={disabled || !ask.trim()}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
        </Button>
      </form>
    </div>
  )
}
