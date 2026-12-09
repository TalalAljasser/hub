import { useObservable } from 'dexie-react-hooks'
import { Activity, AlarmClock, CalendarPlus, Check, Copy, LayoutGrid, Mic, Music, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { db, newId } from '../../db'
import { Button, Card, IconButton, Segmented, Toggle, cx } from '../../components/ui'
import { EditHubSheet } from '../../hubTiles'
import { createCaptureLink, removeCaptureLink, syncFeed, updateFeed, addFeed, removeFeed, type CapturePrefs } from '../../lib/connect'
import { formatClock, formatTime } from '../../lib/dates'
import { DEFAULT_FEEDS, type Feed, type FeedPrefs } from '../../lib/feeds'
import { useOnline, useSetting, type Go } from '../../lib/hooks'
import { DEFAULT_REMINDER_PREFS, usePref, type ReminderPrefs } from '../../lib/prefs'
import { t } from '../../i18n'
import { useProfile } from '../../lib/profile'
import { PUSH_CONFIGURED, PUSH_URL } from '../../lib/push'
import { useWhoop } from '../../lib/whoop'
import { platform } from '../../platform'
import { DEFAULT_SLEEP_PREFS, SLEEP_PREFS_ID, windDownMode, type SleepPrefs } from '../health/sleep'
import { useProviderAvailable } from '../profile/providers'
import { noteServerError, serverErrorMessage } from '../profile/serverAccess'
import { COPY_LINK_HELP, EXAMPLE_LINK, MUSIC_SERVICES, SERVICE_NAME, cleanPlaylistUrl, detectMusicService, type MusicService } from './music'
import { DEFAULT_MUSIC, type MusicPrefs } from './tiles'

/* Settings for the connected bits: reminder times, Siri, calendar links, music, Whoop, hub tiles. */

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
    <Card title="Reminder times" icon={<AlarmClock size={16} className="text-rose-500" />}>
      <p className="mb-1 text-sm text-slate-500 dark:text-slate-400">Same on all your devices.</p>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <Row
          title="Morning summary"
          desc={p.morning ? 'Your day: tasks, events, exams, birthdays.' : 'Off'}
          control={
            <div className="flex items-center gap-2">
              {p.morning && (
                <input type="time" aria-label="Morning summary time" value={p.morning} onChange={(e) => e.target.value && void setP({ morning: e.target.value })} className={cx(input, 'w-28')} />
              )}
              <Toggle label="Morning summary" checked={!!p.morning} onChange={(on) => void setP({ morning: on ? '08:00' : '' })} />
            </div>
          }
        />
        <Row
          title="Before events"
          desc="How early to remind you."
          control={
            <select aria-label="Minutes before events" value={p.eventLead} onChange={(e) => void setP({ eventLead: Number(e.target.value) })} className={cx(input, 'w-32')}>
              {[0, 5, 10, 15, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? 'At the start' : m === 60 ? '1 hour' : `${m} min`}
                </option>
              ))}
            </select>
          }
        />
        <BedtimeRow p={p} go={go} />
        <Row title="Exams" desc="A week, a day and an hour before." control={<Toggle label="Exam reminders" checked={p.exams} onChange={(v) => void setP({ exams: v })} />} />
        <Row title="Subscription renewals" desc="Before each one renews." control={<Toggle label="Renewal reminders" checked={p.renewals} onChange={(v) => void setP({ renewals: v })} />} />
        <Row title="Expiring documents" desc="ID, passport, licence, insurance…" control={<Toggle label="Expiry reminders" checked={p.expiries} onChange={(v) => void setP({ expiries: v })} />} />
        <Row title="Birthdays" desc="3 days before and on the day." control={<Toggle label="Birthday reminders" checked={p.birthdays} onChange={(v) => void setP({ birthdays: v })} />} />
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
  const lead = p.bedtimeLead ? `, wind-down ${p.bedtimeLead} min before` : ''
  const desc = mode === 'fixed' ? `Bed at ${formatTime(p.bedtime)}${lead}.` : mode === 'smart' ? `Smart: fits your sleep need each night${lead}.` : 'Off'
  return <Row title="Bedtime" desc={desc} control={<Button size="sm" onClick={() => go('health', { tab: 'today' })}>Set in Health</Button>} />
}

/* ---------- Siri ---------- */

export function SiriCard() {
  const [capture] = usePref<CapturePrefs>('capture', { on: false })
  const [saved, setSaved] = useSetting<{ url?: string }>('capture-link', {})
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
      await setSaved({ url })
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
    if (!saved.url) return
    if (!(await platform.copy(saved.url))) {
      setErr('Couldn’t copy the link. Press and hold to copy it instead.')
      return
    }
    platform.haptic('success')
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Card title="Siri: “Add to Hub”" icon={<Mic size={16} className="text-fuchsia-500" />}>
      <div className="space-y-3">
        <Note>Say “Hey Siri, add to Hub”, speak a task (“call the dentist Friday 5pm”), and it lands in your tasks.</Note>
        {!user?.isLoggedIn ? (
          <Note>Sign in to sync first.</Note>
        ) : !capture.on || !saved.url ? (
          <>
            {capture.on && !saved.url && <Note>Siri is set up from another device. Make a new link here to set it up again (the old one stops working).</Note>}
            <Button variant="primary" size="sm" disabled={busy || !online} onClick={() => void make()}>
              <Mic size={14} /> {capture.on ? 'Make a new link' : 'Set up Siri'}
            </Button>
          </>
        ) : (
          <>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
              <li>
                <button onClick={() => void copy()} className="inline-flex items-center gap-1 font-semibold text-accent-700 dark:text-accent-300">
                  {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy your link'}
                </button>{' '}
                (keep it private).
              </li>
              <li>
                On iPhone open <b>Shortcuts</b> → <b>+</b> → add <b>Dictate Text</b>.
              </li>
              <li>
                Add <b>Get Contents of URL</b>, paste the link. Tap the arrow: Method <b>POST</b>, Request Body <b>JSON</b>, add a <b>Text</b> field named <b>text</b> set to <b>Dictated Text</b>.
              </li>
              <li>
                Name the shortcut <b>Add to Hub</b>. Done: “Hey Siri, add to Hub”.
              </li>
            </ol>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" disabled={busy || !online} onClick={() => void make()}>
                New link
              </Button>
              <Button size="sm" variant="danger" disabled={busy || !online} onClick={() => void off()}>
                Turn off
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
    <Card title="Calendar links" icon={<CalendarPlus size={16} className="text-sky-500" />}>
      <div className="space-y-3">
        <Note>Calendars from Google, Outlook, iCloud or your workplace show in your calendar. Deadlines from course sites like Moodle become tasks. Hub checks them every 30 minutes.</Note>
        {prefs.list.length > 0 && (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {prefs.list.map((f) => (
              <FeedRow key={f.id} feed={f} busy={busy === f.id} onSync={() => void run(f.id, () => syncFeed(f))} onRemove={() => void run(f.id, () => removeFeed(f.id))} />
            ))}
          </ul>
        )}
        {!user?.isLoggedIn ? (
          <Note>Sign in to sync first: the Hub server fetches calendar links for you.</Note>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (url.trim()) void run('add', () => addFeed(url).then(() => setUrl('')))
            }}
          >
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a calendar link (https:// or webcal://)" aria-label="Calendar link" className={input} />
            <Button type="submit" variant="primary" disabled={!url.trim() || busy === 'add' || !online}>
              <Plus size={14} /> Add
            </Button>
          </form>
        )}
        {err && <Note error>{err}</Note>}
        <details className="text-xs text-slate-500 dark:text-slate-400">
          <summary className="cursor-pointer font-medium">Where do I find the link?</summary>
          <ul className="mt-2 list-disc space-y-1 ps-5">
            <li>
              <b>Google:</b> Calendar settings → your calendar → <i>Secret address in iCal format</i>.
            </li>
            <li>
              <b>Outlook:</b> outlook.com → Settings → Calendar → Shared calendars → <i>Publish a calendar</i> → copy the ICS link.
            </li>
            <li>
              <b>iCloud:</b> Calendar app → right-click (or tap ⓘ by) the calendar → <i>Public Calendar</i> → copy the link.
            </li>
            <li>
              <b>Course sites:</b> look for a calendar export or subscribe link. In Moodle, for example: Calendar → <i>Import or export calendars</i> → <i>Export calendar</i> → All courses, Recent and next 60 days → <i>Get calendar URL</i>.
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
                ? `${feed.count ?? 0} ${feed.kind === 'tasks' ? 'deadlines' : 'events'} · updated ${formatClock(new Date(feed.lastSync))}`
                : 'Not synced yet'}
          </p>
        </div>
        <IconButton label={`Update ${feed.name} now`} onClick={onSync} disabled={busy}>
          <RefreshCw size={16} className={cx(busy && 'animate-spin')} />
        </IconButton>
        <IconButton label={`Remove ${feed.name}`} onClick={() => confirm(`Remove ${feed.name}? Its events and unfinished tasks are removed from Hub.`) && onRemove()}>
          <Trash2 size={16} />
        </IconButton>
      </div>
      <div className="mt-1.5">
        <Segmented
          value={feed.kind}
          onChange={(kind) => void updateFeed(feed.id, { kind, lastSync: undefined }).then(() => syncFeed({ ...feed, kind }).catch(() => {}))}
          options={[
            { value: 'tasks', label: 'As tasks' },
            { value: 'events', label: 'As events' },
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
    <Card title="Music" icon={<Music size={16} className="text-red-500" />}>
      <div className="space-y-3">
        <Note>One-tap playlists on the hub. Each opens in the app it’s from: YouTube Music, Spotify or Apple Music.</Note>
        {profile.music === 'none' && music.playlists.length > 0 && <Note>Playlist buttons are hidden. Choose a music app under What’s in Hub to show them.</Note>}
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
                    label={`Remove ${p.name}`}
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
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (Gym)" aria-label="Playlist name" className={input} />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={EXAMPLE_LINK[help]}
            aria-label="Playlist link"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            className={input}
          />
          <Button type="submit" variant="primary" disabled={!name.trim() || !clean}>
            <Plus size={14} /> Add
          </Button>
        </form>
        {url.trim() && !detected && <Note error>That isn’t a YouTube Music, Spotify or Apple Music link. Copy it from the app’s Share menu.</Note>}
        {detected && (
          <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
            <Check size={13} /> {SERVICE_NAME[detected]} link: it opens in {SERVICE_NAME[detected]}.
          </p>
        )}
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
          <p className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">How to copy a playlist link</p>
          <Segmented value={help} onChange={setHelpFor} options={MUSIC_SERVICES.map((s) => ({ value: s, label: SERVICE_NAME[s] }))} />
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{COPY_LINK_HELP[help]} Then paste it above.</p>
        </div>
      </div>
    </Card>
  )
}

/* ---------- Whoop ---------- */

export function WhoopCard({ go }: { go: Go }) {
  const { data, available } = useWhoop()
  const open = useProviderAvailable('whoop')
  const status = !available ? 'Needs the Hub server.' : !open && !data.connected ? t('Coming soon.') : !data.configured ? 'Not set up on the Hub server yet.' : data.connected ? 'Connected.' : 'Not connected.'
  return (
    <Card title="Whoop" icon={<Activity size={16} className="text-rose-500" />}>
      <Row
        title={status}
        desc="Recovery, sleep, strain and workouts. Whoop only lets apps read data, so workouts are logged in Hub."
        control={
          <Button size="sm" onClick={() => go('health', { tab: 'whoop' })}>
            Open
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
    <Card title="Hub" icon={<LayoutGrid size={16} className="text-accent-500" />}>
      <Row
        title="Choose and order sections"
        desc="Show what matters on this device's hub."
        control={
          <Button size="sm" onClick={() => setOpen(true)}>
            Edit hub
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
    const t = setTimeout(() => document.getElementById(`settings-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    return () => clearTimeout(t)
  }, [focus])
}

export const CONNECT_READY = PUSH_CONFIGURED && !!PUSH_URL
