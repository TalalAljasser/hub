import { useObservable } from 'dexie-react-hooks'
import { Activity, AlarmClock, CalendarPlus, Check, Copy, LayoutGrid, Mic, Music, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { db, newId } from '../../db'
import { Button, Card, IconButton, Segmented, Toggle, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { EditHubSheet } from '../../hubTiles'
import { createCaptureLink, removeCaptureLink, syncFeed, updateFeed, addFeed, removeFeed, type CapturePrefs } from '../../lib/connect'
import { formatClock, formatTime } from '../../lib/dates'
import { DEFAULT_FEEDS, type Feed, type FeedPrefs } from '../../lib/feeds'
import { useOnline, useSetting, type Go } from '../../lib/hooks'
import { DEFAULT_REMINDER_PREFS, setPref, usePref, type ReminderPrefs } from '../../lib/prefs'
import { t, tn } from '../../i18n'
import { tx } from '../../i18n/react'
import { useProfile } from '../../lib/profile'
import { PUSH_CONFIGURED, PUSH_URL } from '../../lib/push'
import { useWhoop } from '../../lib/whoop'
import { platform } from '../../platform'
import { DEFAULT_SLEEP_PREFS, SLEEP_PREFS_ID, windDownMode, type SleepPrefs } from '../health/sleep'
import { useProviderAvailable } from '../profile/providers'
import { noteServerError, serverErrorMessage } from '../profile/serverAccess'
import { currentLink } from './linkCopy'
import { COPY_LINK_HELP, EXAMPLE_LINK, MUSIC_SERVICES, SERVICE_NAME, cleanPlaylistUrl, detectMusicService, type MusicService } from './music'
import { DEFAULT_MUSIC, type MusicPrefs } from './tiles'

/* Settings for the connected bits: reminder times, Siri, calendar links, music, Whoop, hub tiles. */

const app = { app: APP_NAME }

// 16px on phones: iOS zooms the page into any smaller input when it's tapped.
const input =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-none md:text-sm focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20 dark:border-slate-700 dark:bg-slate-900'

function Row({ title, desc, control }: { title: string; desc?: ReactNode; control: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {desc && <p className="text-xs text-slate-500 dark:text-slate-400">{desc}</p>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}

function Note({ children, error }: { children: ReactNode; error?: boolean }) {
  return <p className={cx('text-sm', error ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>{children}</p>
}

/** A failed server call's message: the calm one when this account can't use the server yet. */
const errText = (e: unknown) => {
  noteServerError(e)
  return serverErrorMessage(e)
}

/* ---------- Reminder times ---------- */

export function ReminderTimesCard({ go }: { go: Go }) {
  const [p, setP] = usePref<ReminderPrefs>('reminders', DEFAULT_REMINDER_PREFS)
  return (
    <Card title={t('Reminder times')} icon={<AlarmClock size={16} className="text-rose-500" />}>
      <p className="mb-1 text-sm text-slate-500 dark:text-slate-400">{t('Same on all your devices.')}</p>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <Row
          title={t('Morning summary')}
          desc={p.morning ? t('Your day: tasks, events, exams, birthdays.') : t('Off')}
          control={
            <div className="flex items-center gap-2">
              {p.morning && (
                <input type="time" aria-label={t('Morning summary time')} value={p.morning} onChange={(e) => e.target.value && void setP({ morning: e.target.value })} className={cx(input, 'w-28')} />
              )}
              <Toggle label={t('Morning summary')} checked={!!p.morning} onChange={(on) => void setP({ morning: on ? '08:00' : '' })} />
            </div>
          }
        />
        <Row
          title={t('Before events')}
          desc={t('How early to remind you.')}
          control={
            <select aria-label={t('Minutes before events')} value={p.eventLead} onChange={(e) => void setP({ eventLead: Number(e.target.value) })} className={cx(input, 'w-32')}>
              {[0, 5, 10, 15, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? t('At the start') : m === 60 ? t('1 hour') : t('{minutes} min', { minutes: m })}
                </option>
              ))}
            </select>
          }
        />
        <BedtimeRow p={p} go={go} />
        <Row title={t('Exams')} desc={t('A week, a day and an hour before.')} control={<Toggle label={t('Exam reminders')} checked={p.exams} onChange={(v) => void setP({ exams: v })} />} />
        <Row title={t('Subscription renewals')} desc={t('Before each one renews.')} control={<Toggle label={t('Renewal reminders')} checked={p.renewals} onChange={(v) => void setP({ renewals: v })} />} />
        <Row title={t('Expiring documents')} desc={t('ID, passport, licence, insurance…')} control={<Toggle label={t('Expiry reminders')} checked={p.expiries} onChange={(v) => void setP({ expiries: v })} />} />
        <Row title={t('Birthdays')} desc={t('{n} days before and on the day.', { n: 3 })} control={<Toggle label={t('Birthday reminders')} checked={p.birthdays} onChange={(v) => void setP({ birthdays: v })} />} />
      </div>
    </Card>
  )
}

/**
 * The wind-down reminder is set in Health → Today (fixed time, smart or off; a fixed
 * time wins, so there's never two). Here it only says which is on.
 */
function BedtimeRow({ p, go }: { p: ReminderPrefs; go: Go }) {
  const [sleep] = usePref<SleepPrefs>(SLEEP_PREFS_ID, DEFAULT_SLEEP_PREFS)
  const mode = windDownMode(p.bedtime, sleep.smart)
  const lead = p.bedtimeLead
  const desc =
    mode === 'fixed'
      ? lead
        ? t('Bed at {time}, wind-down {minutes} min before.', { time: formatTime(p.bedtime), minutes: lead })
        : t('Bed at {time}.', { time: formatTime(p.bedtime) })
      : mode === 'smart'
        ? lead
          ? t('Smart: fits your sleep need each night, wind-down {minutes} min before.', { minutes: lead })
          : t('Smart: fits your sleep need each night.')
        : t('Off')
  return <Row title={t('Bedtime')} desc={desc} control={<Button size="sm" onClick={() => go('health', { tab: 'today' })}>{t('Set in Health')}</Button>} />
}

/* ---------- Siri ---------- */

export function SiriCard() {
  const [capture] = usePref<CapturePrefs & { made?: number }>('capture', { on: false })
  const [saved, setSaved] = useSetting<{ url?: string; made?: number }>('capture-link', {})
  const link = currentLink(saved, capture)
  const user = useObservable(db.cloud.currentUser)
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)

  async function make() {
    platform.haptic()
    setBusy(true)
    setErr('')
    try {
      const url = await createCaptureLink()
      const made = Date.now()
      await setSaved({ url, made })
      // Synced, so a device holding an older link stops offering it.
      await setPref('capture', { made })
      platform.haptic('success')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }
  async function off() {
    setBusy(true)
    try {
      await removeCaptureLink()
      await setSaved({ url: undefined })
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }
  async function copy() {
    if (!link) return
    if (!(await platform.copy(link))) {
      setErr(t('Couldn’t copy the link. Press and hold to copy it instead.'))
      return
    }
    platform.haptic('success')
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Card title={t('Siri: “{phrase}”', { phrase: t('Add to {app}', app) })} icon={<Mic size={16} className="text-fuchsia-500" />}>
      <div className="space-y-3">
        <Note>{t('Say “Hey Siri, add to {app}”, speak a task (“call the dentist Friday 5pm”), and it lands in your tasks.', app)}</Note>
        {!user?.isLoggedIn ? (
          <Note>{t('Sign in to sync first.')}</Note>
        ) : !link ? (
          <>
            {capture.on && <Note>{t('Siri is set up from another device. Make a new link here to set it up again (the old one stops working).')}</Note>}
            <Button variant="primary" size="sm" disabled={busy || !online} onClick={() => void make()}>
              <Mic size={14} /> {capture.on ? t('Make a new link') : t('Set up Siri')}
            </Button>
          </>
        ) : (
          <>
            <ol className="list-decimal space-y-1.5 ps-5 text-sm text-slate-600 dark:text-slate-300">
              <li>
                {tx('{copy} (keep it private).', {
                  copy: (
                    <button onClick={() => void copy()} className="inline-flex items-center gap-1 font-semibold text-accent-700 dark:text-accent-300">
                      {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t('Copied') : t('Copy your link')}
                    </button>
                  ),
                })}
              </li>
              <li>{tx('On iPhone open {shortcuts} → {plus} → add {dictate}.', { shortcuts: <b>{t('Shortcuts')}</b>, plus: <b>+</b>, dictate: <b>{t('Dictate Text')}</b> })}</li>
              <li>
                {tx('Add {getContents}, paste the link. Tap the arrow: {method} {post}, {body} {json}, add a {text} field named {name} set to {dictated}.', {
                  getContents: <b>{t('Get Contents of URL')}</b>,
                  method: t('Method'),
                  post: <b>POST</b>,
                  body: t('Request Body'),
                  json: <b>JSON</b>,
                  text: <b>{t('Text')}</b>,
                  name: <b>text</b>,
                  dictated: <b>{t('Dictated Text')}</b>,
                })}
              </li>
              <li>{tx('Name the shortcut {name}. Done: “Hey Siri, add to {app}”.', { name: <b>{t('Add to {app}', app)}</b> }, app)}</li>
            </ol>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" disabled={busy || !online} onClick={() => void make()}>
                {t('New link')}
              </Button>
              <Button size="sm" variant="danger" disabled={busy || !online} onClick={() => void off()}>
                {t('Turn off')}
              </Button>
            </div>
          </>
        )}
        {err && <Note error>{err}</Note>}
      </div>
    </Card>
  )
}

/* ---------- Calendar links ---------- */

export function CalendarLinksCard() {
  const [prefs] = usePref<FeedPrefs>('feeds', DEFAULT_FEEDS)
  const user = useObservable(db.cloud.currentUser)
  const online = useOnline()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState('')

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key)
    setErr('')
    try {
      await fn()
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card title={t('Calendar links')} icon={<CalendarPlus size={16} className="text-sky-500" />}>
      <div className="space-y-3">
        <Note>{t('Calendars from Google, Outlook, iCloud or your workplace show in your calendar. Deadlines from course sites like Moodle become tasks. {app} checks them every {n} minutes.', { ...app, n: 30 })}</Note>
        {prefs.list.length > 0 && (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {prefs.list.map((f) => (
              <FeedRow key={f.id} feed={f} busy={busy === f.id} onSync={() => void run(f.id, () => syncFeed(f))} onRemove={() => void run(f.id, () => removeFeed(f.id))} />
            ))}
          </ul>
        )}
        {!user?.isLoggedIn ? (
          <Note>{t('Sign in to sync first: the {app} server fetches calendar links for you.', app)}</Note>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (url.trim()) void run('add', () => addFeed(url).then(() => setUrl('')))
            }}
          >
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t('Paste a calendar link (https:// or webcal://)')} aria-label={t('Calendar link')} className={input} />
            <Button type="submit" variant="primary" disabled={!url.trim() || busy === 'add' || !online}>
              <Plus size={14} /> {t('Add')}
            </Button>
          </form>
        )}
        {err && <Note error>{err}</Note>}
        <details className="text-xs text-slate-500 dark:text-slate-400">
          <summary className="cursor-pointer font-medium">{t('Where do I find the link?')}</summary>
          <ul className="mt-2 list-disc space-y-1 ps-5">
            <li>{tx('{google} Calendar settings → your calendar → {secret}.', { google: <b>Google:</b>, secret: <i>{t('Secret address in iCal format')}</i> })}</li>
            <li>
              {tx('{outlook} outlook.com → Settings → Calendar → Shared calendars → {publish} → copy the ICS link.', { outlook: <b>Outlook:</b>, publish: <i>{t('Publish a calendar')}</i> })}
            </li>
            <li>
              {tx('{icloud} Calendar app → right-click (or tap ⓘ by) the calendar → {public} → copy the link.', { icloud: <b>iCloud:</b>, public: <i>{t('Public Calendar')}</i> })}
            </li>
            <li>
              {tx('{sites} look for a calendar export or subscribe link. In Moodle, for example: Calendar → {importExport} → {export} → All courses, Recent and next {n} days → {getUrl}.', {
                sites: <b>{t('Course sites:')}</b>,
                importExport: <i>{t('Import or export calendars')}</i>,
                export: <i>{t('Export calendar')}</i>,
                getUrl: <i>{t('Get calendar URL')}</i>,
              }, { n: 60 })}
            </li>
          </ul>
        </details>
      </div>
    </Card>
  )
}

function FeedRow({ feed, busy, onSync, onRemove }: { feed: Feed; busy: boolean; onSync: () => void; onRemove: () => void }) {
  return (
    <li className="py-2.5">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{feed.name}</p>
          <p className={cx('truncate text-xs', feed.lastError ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>
            {feed.lastError
              ? feed.lastError
              : feed.lastSync
                ? feed.kind === 'tasks'
                  ? tn(feed.count ?? 0, '{n} deadline · updated {time}', '{n} deadlines · updated {time}', { time: formatClock(new Date(feed.lastSync)) })
                  : tn(feed.count ?? 0, '{n} event · updated {time}', '{n} events · updated {time}', { time: formatClock(new Date(feed.lastSync)) })
                : t('Not synced yet')}
          </p>
        </div>
        <IconButton label={t('Update {name} now', { name: feed.name })} onClick={onSync} disabled={busy}>
          <RefreshCw size={16} className={cx(busy && 'animate-spin')} />
        </IconButton>
        <IconButton label={t('Remove {name}', { name: feed.name })} onClick={() => confirm(t('Remove {name}? Its events and unfinished tasks are removed from {app}.', { name: feed.name, ...app })) && onRemove()}>
          <Trash2 size={16} />
        </IconButton>
      </div>
      <div className="mt-1.5">
        <Segmented
          value={feed.kind}
          onChange={(kind) => void updateFeed(feed.id, { kind, lastSync: undefined }).then(() => syncFeed({ ...feed, kind }).catch(() => {}))}
          options={[
            { value: 'tasks', label: t('As tasks') },
            { value: 'events', label: t('As events') },
          ]}
        />
      </div>
    </li>
  )
}

/* ---------- Music ---------- */

export function MusicCard() {
  const [music, setMusic] = usePref<MusicPrefs>('music', DEFAULT_MUSIC)
  const [profile] = useProfile()
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [helpFor, setHelpFor] = useState<MusicService | null>(null)
  const detected = detectMusicService(url)
  const preferred: MusicService = profile.music === 'none' ? 'youtube' : profile.music
  const help = helpFor ?? detected ?? preferred
  const clean = cleanPlaylistUrl(url)

  function add() {
    if (!name.trim() || !clean) return
    platform.haptic('success')
    void setMusic({ playlists: [...music.playlists, { id: newId(), name: name.trim(), url: clean }] })
    setName('')
    setUrl('')
  }

  return (
    <Card title={t('Music')} icon={<Music size={16} className="text-red-500" />}>
      <div className="space-y-3">
        <Note>{t('One-tap playlists on the hub. Each opens in the app it’s from: YouTube Music, Spotify or Apple Music.')}</Note>
        {profile.music === 'none' && music.playlists.length > 0 && <Note>{t('Playlist buttons are hidden. Choose a music app under What’s in {app} to show them.', app)}</Note>}
        {music.playlists.length > 0 && (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {music.playlists.map((p) => {
              const service = detectMusicService(p.url)
              return (
                <li key={p.id} className="flex items-center gap-2 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    {service && <span className="block text-xs text-slate-500 dark:text-slate-400">{SERVICE_NAME[service]}</span>}
                  </span>
                  <IconButton
                    label={t('Remove {name}', { name: p.name })}
                    onClick={() => {
                      platform.haptic('warning')
                      void setMusic({ playlists: music.playlists.filter((x) => x.id !== p.id) })
                    }}
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </li>
              )
            })}
          </ul>
        )}
        <form
          className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name (Gym)')} aria-label={t('Playlist name')} className={input} />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={EXAMPLE_LINK[help]}
            aria-label={t('Playlist link')}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            className={input}
          />
          <Button type="submit" variant="primary" disabled={!name.trim() || !clean}>
            <Plus size={14} /> {t('Add')}
          </Button>
        </form>
        {url.trim() && !detected && <Note error>{t('That isn’t a YouTube Music, Spotify or Apple Music link. Copy it from the app’s Share menu.')}</Note>}
        {detected && (
          <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
            <Check size={13} /> {t('{service} link: it opens in {service}.', { service: SERVICE_NAME[detected] })}
          </p>
        )}
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
          <p className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">{t('How to copy a playlist link')}</p>
          <Segmented value={help} onChange={setHelpFor} options={MUSIC_SERVICES.map((s) => ({ value: s, label: SERVICE_NAME[s] }))} />
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t('{steps} Then paste it above.', { steps: t(COPY_LINK_HELP[help]) })}</p>
        </div>
      </div>
    </Card>
  )
}

/* ---------- Whoop ---------- */

export function WhoopCard({ go }: { go: Go }) {
  const { data, available } = useWhoop()
  const open = useProviderAvailable('whoop')
  const status = !available
    ? t('Needs the {app} server.', app)
    : !open && !data.connected
      ? t('Coming soon.')
      : !data.configured
        ? t('Not set up on the {app} server yet.', app)
        : data.connected
          ? t('Connected.')
          : t('Not connected.')
  return (
    <Card title="Whoop" icon={<Activity size={16} className="text-rose-500" />}>
      <Row
        title={status}
        desc={t('Recovery, sleep, strain and workouts. Whoop only lets apps read data, so workouts are logged in {app}.', app)}
        control={
          <Button size="sm" onClick={() => go('health', { tab: 'whoop' })}>
            {t('Open')}
          </Button>
        }
      />
    </Card>
  )
}

/* ---------- Hub tiles ---------- */

export function HubTilesCard() {
  const [open, setOpen] = useState(false)
  return (
    <Card title={t('Hub')} icon={<LayoutGrid size={16} className="text-accent-500" />}>
      <Row
        title={t('Choose and order sections')}
        desc={t('Show what matters on this device’s hub.')}
        control={
          <Button size="sm" onClick={() => setOpen(true)}>
            {t('Edit hub')}
          </Button>
        }
      />
      <EditHubSheet open={open} onClose={() => setOpen(false)} />
    </Card>
  )
}

/** Scrolls a settings card into view when opened with ?focus=… (e.g. from the music tile). */
export function useFocusCard(focus: string | null) {
  useEffect(() => {
    if (!focus) return
    const timer = setTimeout(() => document.getElementById(`settings-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    return () => clearTimeout(timer)
  }, [focus])
}

export const CONNECT_READY = PUSH_CONFIGURED && !!PUSH_URL
