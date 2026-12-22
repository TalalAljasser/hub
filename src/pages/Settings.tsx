import { Bell, ChevronRight, Cloud, CloudOff, Download, ExternalLink, HardDrive, Lock, Palette, RefreshCw, ScanFace, Share, Trash2, Upload } from 'lucide-react'
import { useObservable } from 'dexie-react-hooks'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { APP_NAME, PRIVACY_URL } from '../config'
import { SYNC_URL, db, eraseEverything, exportBackup, getSetting, importBackup } from '../db'
import { Button, Card, Field, Sheet, Toggle, cx } from '../components/ui'
import { LOCALE, formatNumber, msg, t, tn } from '../i18n'
import { tx } from '../i18n/react'
import { crashReportsAvailable } from '../lib/crash'
import { formatClock } from '../lib/dates'
import { useOnline, useSetting, type Go, type Theme } from '../lib/hooks'
import { FaithRemindersCard } from '../features/faith/settings'
import { EmailCard } from '../features/mail/settings'
import { DeleteAccountCard } from '../features/account/DeleteAccountCard'
import { AiCard } from '../features/ai/settings'
import { GoogleCalendarCard } from '../features/calendar/settings'
import { SchoolHealthSettings } from '../features/health/settings'
import { LifeAlertsCard } from '../features/life/settings'
import { FeelCard } from '../features/hub/settings'
import { CalendarLinksCard, HubTilesCard, MusicCard, ReminderTimesCard, SiriCard, WhoopCard, useFocusCard } from '../features/connect/settings'
import { AboutCard } from '../features/profile/About'
import { CrashReportsCard } from '../features/profile/CrashReportsCard'
import { useFeatures } from '../features/profile/hooks'
import { LanguageCard } from '../features/profile/LanguageCard'
import { LocationCard } from '../features/profile/LocationCard'
import { WhatsInHubCard, YouCard } from '../features/profile/ProfileCards'
import { ServerGated, ServerNote, ServerUnavailableCard } from '../features/profile/ServerNote'
import { noteServerError, resetServerAccess, serverErrorMessage, useServerAccess } from '../features/profile/serverAccess'
import { ThemePicker } from '../features/profile/ThemePicker'
import type { PaletteId } from '../lib/palette'
import { SETTINGS_BREAKS, SETTINGS_PAGES, settingsPageFor, type SettingsPageId } from './settingsPages'
import { DEFAULT_LOCK, biometricsAvailable, canUseCrypto, hashPin, newSalt, registerBiometric, type LockConfig } from '../lib/lock'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from '../lib/prayer'
import {
  DEFAULT_PUSH,
  PUSH_CONFIGURED,
  PUSH_URL,
  deviceName,
  listDevices,
  rememberDeviceOwner,
  sendTest,
  setPrayerReminders,
  turnOff,
  turnOn,
  type DeviceInfo,
  type PushState,
} from '../lib/push'
import { biometricName, platform } from '../platform'

interface SettingsProps {
  theme: Theme
  setTheme: (t: Theme) => void
  palette: PaletteId
  setPalette: (p: PaletteId) => void
  go: Go
  params: URLSearchParams
}

/**
 * Settings: a short list of pages (You, Appearance, Notifications…), each a few cards.
 * The pages and the links into them are in settingsPages.ts; the panel's title and its
 * "‹ Settings" back button come from App.
 *
 * Adding a feature's settings: put one line on the page that fits (look for "add one
 * line" below), rendering a card from the feature's own folder inside a <Spot id="…">
 * (add the id to FOCUS_PAGE in settingsPages.ts so ?focus=… finds it). A card that needs
 * the Hub server goes in Connections, wrapped in <ServerGated>, so accounts that can't
 * use the server see one calm note instead.
 */
export function SettingsPage(props: SettingsProps) {
  const page = settingsPageFor(props.params)
  const focus = props.params.get('focus')
  useFocusCard(focus)
  return (
    <FocusContext value={focus}>
      <div className="mx-auto max-w-2xl">{page ? <SettingsPageBody page={page.id} {...props} /> : <SettingsIndex go={props.go} />}</div>
    </FocusContext>
  )
}

/** The list of pages. */
function SettingsIndex({ go }: { go: Go }) {
  // Split into the groups the list shows, with a gap between them.
  const groups: (typeof SETTINGS_PAGES)[] = []
  for (const p of SETTINGS_PAGES) {
    if (groups.length === 0 || SETTINGS_BREAKS.has(p.id)) groups.push([])
    groups[groups.length - 1].push(p)
  }
  return (
    <nav aria-label={t('Settings')} className="flex flex-col gap-5">
      {groups.map((group) => (
        <ul key={group[0].id} className="card divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
          {group.map((p) => {
            const Icon = p.icon
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    platform.haptic()
                    go('settings', { tab: p.id })
                  }}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-start transition hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/50 dark:active:bg-slate-800"
                >
                  <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white', p.tone)}>
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">{t(p.title)}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{t(p.desc, { app: APP_NAME })}</span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
                </button>
              </li>
            )
          })}
        </ul>
      ))}
      <p className="text-center text-xs text-slate-500 dark:text-slate-400">{t('{app} version {version}', { app: APP_NAME, version: __APP_VERSION__ })}</p>
    </nav>
  )
}

/** The card a ?focus= link points at, if any. */
const FocusContext = createContext<string | null>(null)

/**
 * One card, reachable with ?focus=<id>: Settings scrolls to it (useFocusCard) and
 * outlines it for a moment. Add new ids to FOCUS_PAGE in settingsPages.ts.
 */
function Spot({ id, children }: { id: string; children: ReactNode }) {
  const focus = useContext(FocusContext)
  return (
    <div id={`settings-${id}`} className={cx('scroll-mt-4', focus === id && 'spot-flash')}>
      {children}
    </div>
  )
}

function Cards({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4">{children}</div>
}

/** A short line on a page, for when its usual cards can't show. */
function PageNote({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-slate-100 px-4 py-3 text-sm text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">{children}</p>
}

function SettingsPageBody({ page, theme, setTheme, palette, setPalette, go }: SettingsProps & { page: SettingsPageId }) {
  const features = useFeatures()
  const access = useServerAccess()
  const serverClosed = !!PUSH_URL && access === 'owner-only'

  switch (page) {
    case 'you':
      return (
        <Cards>
          <Spot id="you">
            <YouCard />
          </Spot>
          <Spot id="location">
            <LocationCard />
          </Spot>
          <Spot id="profile">
            <WhatsInHubCard />
          </Spot>
          {/* You: add one line per feature here. */}
        </Cards>
      )

    case 'appearance':
      return (
        <Cards>
          <Spot id="language">
            <LanguageCard />
          </Spot>
          <Spot id="appearance">
            <Card title={t('Theme')} icon={<Palette size={16} className="text-accent-500" />}>
              <ThemePicker theme={theme} setTheme={setTheme} palette={palette} setPalette={setPalette} />
            </Card>
          </Spot>
          <Spot id="feel">
            <FeelCard />
          </Spot>
          <Spot id="edit-hub">
            <HubTilesCard />
          </Spot>
          {/* Appearance: add one line per feature here. */}
        </Cards>
      )

    case 'notifications':
      return (
        <Cards>
          {PUSH_CONFIGURED && !serverClosed ? (
            <>
              <Spot id="reminders">
                <RemindersCard prayers={features.faith} />
              </Spot>
              <Spot id="reminder-times">
                <ReminderTimesCard go={go} />
              </Spot>
            </>
          ) : (
            <PageNote>
              {serverClosed
                ? t('Reminders on your phone or computer need the {app} server, which your account can’t use yet. The alerts below are saved and start working once it can.', { app: APP_NAME })
                : t('This copy of {app} can’t send reminders to your devices. The alerts below are saved for when it can.', { app: APP_NAME })}
            </PageNote>
          )}
          {PUSH_CONFIGURED && (
            <Spot id="faith-reminders">
              <FaithRemindersCard go={go} />
            </Spot>
          )}
          <Spot id="life-alerts">
            <LifeAlertsCard />
          </Spot>
          <Spot id="school-health">
            <SchoolHealthSettings />
          </Spot>
          {/* Notifications: add one line per feature here (e.g. a feature's own reminder switches). */}
        </Cards>
      )

    case 'sync':
      return (
        <Cards>
          {SYNC_URL ? (
            <Spot id="sync">
              <SyncCard />
            </Spot>
          ) : (
            <PageNote>{t('This copy of {app} doesn’t sync. Everything is saved on this device, and Export backup under Privacy & data copies it to another.', { app: APP_NAME })}</PageNote>
          )}
          {serverClosed && (
            <Spot id="server">
              <ServerUnavailableCard />
            </Spot>
          )}
          <Spot id="delete-account">
            <DeleteAccountCard />
          </Spot>
        </Cards>
      )

    case 'connections':
      return (
        <Cards>
          <ServerNote />
          <ServerGated>
            <Spot id="email">
              <EmailCard />
            </Spot>
          </ServerGated>
          <ServerGated>
            <Spot id="calendar-links">
              <CalendarLinksCard />
            </Spot>
          </ServerGated>
          <ServerGated>
            <Spot id="siri">
              <SiriCard />
            </Spot>
          </ServerGated>
          {features.whoop && (
            <ServerGated>
              <Spot id="whoop">
                <WhoopCard go={go} />
              </Spot>
            </ServerGated>
          )}
          <Spot id="music">
            <MusicCard />
          </Spot>
          {PUSH_URL && (
            <ServerGated>
              <Spot id="ai">
                <AiCard />
              </Spot>
            </ServerGated>
          )}
          {PUSH_URL && (
            <ServerGated>
              <Spot id="google-calendar">
                <GoogleCalendarCard />
              </Spot>
            </ServerGated>
          )}
          {/* Connections: add one line per feature here; wrap server ones in <ServerGated>. */}
        </Cards>
      )

    case 'privacy':
      return (
        <Cards>
          <Spot id="lock">
            <LockSettingsCard />
          </Spot>
          <Spot id="data">
            <DataCard />
          </Spot>
          {crashReportsAvailable() && (
            <Spot id="crash">
              <CrashReportsCard />
            </Spot>
          )}
          <a
            className="inline-flex items-center gap-1.5 self-start px-1 text-sm font-medium text-accent-700 underline-offset-2 hover:underline dark:text-accent-400"
            href={PRIVACY_URL}
            target="_blank"
            rel="noreferrer"
          >
            {t('Read the privacy policy')} <ExternalLink size={14} className="rtl:-scale-x-100" />
          </a>
        </Cards>
      )

    case 'about':
      return (
        <Cards>
          <Spot id="about">
            <AboutCard />
          </Spot>
          <Spot id="install">
            <InstallCard />
          </Spot>
        </Cards>
      )
  }
}

/* ---------- Sync ---------- */

const PHASE_LABEL: Record<string, string> = {
  initial: msg('Getting ready…'),
  'not-in-sync': msg('Waiting to sync…'),
  pushing: msg('Sending changes…'),
  pulling: msg('Getting changes…'),
  'in-sync': msg('Up to date'),
  error: msg('Sync problem'),
  offline: msg('Offline: changes will sync when you’re back online'),
}

function SyncCard() {
  const user = useObservable(db.cloud.currentUser)
  const state = useObservable(db.cloud.syncState)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true)
    setMsg('')
    try {
      await fn()
      if (done) setMsg(done)
    } catch (e) {
      const text = e instanceof Error ? e.message : t('Something went wrong.')
      if (!/cancel/i.test(text)) setMsg(text) // closing the sign-in window isn't an error
    } finally {
      setBusy(false)
    }
  }

  const signedIn = !!user?.isLoggedIn
  const lic = user?.license
  const phase = PHASE_LABEL[state?.phase ?? 'initial']
  return (
    <Card title={t('Sync')} icon={<Cloud size={16} className="text-accent-500" />}>
      {!signedIn ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('Sign in with your email to keep {app} the same on all your devices. Everything still works offline and syncs when you’re back online.', { app: APP_NAME })}
          </p>
          <Button
            variant="primary"
            size="sm"
            disabled={busy}
            onClick={() => {
              platform.haptic()
              void run(async () => {
                await db.cloud.login()
                resetServerAccess()
              })
            }}
          >
            <Cloud size={14} /> {t('Sign in to sync')}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <Row
            title={user?.email ?? t('Signed in')}
            desc={state?.error ? t('Sync problem: {error}', { error: state.error.message }) : phase ? t(phase) : state?.phase}
            control={
              state?.phase === 'offline' ? (
                <CloudOff size={18} className="text-amber-500" />
              ) : (
                <Button size="sm" disabled={busy} onClick={() => run(() => db.cloud.sync({ wait: true, purpose: 'pull' }), t('Synced.'))}>
                  <RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> {t('Sync now')}
                </Button>
              )
            }
          />
          {lic && lic.type === 'eval' && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              {typeof lic.evalDaysLeft === 'number'
                ? tn(
                    lic.evalDaysLeft,
                    'Trial account: {n} day left. It needs to be switched to a free production seat before then.',
                    'Trial account: {n} days left. It needs to be switched to a free production seat before then.',
                  )
                : t('Trial account. It needs to be switched to a free production seat before then.')}
            </p>
          )}
          {lic && lic.status !== 'ok' && <p className="text-xs text-rose-600 dark:text-rose-400">{t('Sync is paused: the account’s licence is {status}.', { status: lic.status })}</p>}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (confirm(t('Sign out on this device? Synced items are removed from this device but stay in your account. Reminders stop on this device.'))) {
                void run(signOut)
              }
            }}
          >
            {t('Sign out')}
          </Button>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-accent-700 dark:text-accent-400">{msg}</p>}
      <p className="mt-3 text-xs text-slate-400">{t('This device’s location, app lock and theme stay separate on each device.')}</p>
    </Card>
  )
}

/**
 * Dexie Cloud's sign-out empties every table on the device, the per-device kv too. Put the
 * device's own settings back (app lock, location, hub layout, and its reminder
 * registration: without it signing in again registers a second device and every reminder
 * arrives twice), then stop this device's reminders, as a signed-out device can't keep them
 * current. Account things (secret links, Whoop data) stay cleared.
 */
const KEEP_ON_SIGN_OUT = ['lock', 'push', 'push-once', 'prayer', 'auto-located', 'hub-grid']

async function signOut() {
  await rememberDeviceOwner()
  const kept = await db.kv.where('key').anyOf(KEEP_ON_SIGN_OUT).toArray()
  try {
    await db.cloud.logout()
  } finally {
    await db.kv.bulkPut(kept)
    resetServerAccess()
  }
  if (PUSH_CONFIGURED && (await getSetting<PushState>('push', DEFAULT_PUSH)).on) await turnOff().catch(() => {})
}

/* ---------- Reminders ---------- */

/** "iPhone, Mac" in the app's language. */
const DEVICE_LIST = new Intl.ListFormat(LOCALE, { type: 'unit', style: 'short' })

function RemindersCard({ prayers }: { prayers: boolean }) {
  const user = useObservable(db.cloud.currentUser)
  const [st] = useSetting<PushState>('push', DEFAULT_PUSH)
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [devices, setDevices] = useState<DeviceInfo[]>([])
  const support = platform.notifications.state()
  const signedIn = !!user?.isLoggedIn
  const located = hasLocation(prayer)
  // Fetched ahead of the tap: subscribing has to start the moment the button is tapped.
  const [reg, setReg] = useState<ServiceWorkerRegistration | null>(null)
  const canAsk = support === 'granted' || support === 'prompt'

  useEffect(() => {
    if (!canAsk) return
    let live = true
    void navigator.serviceWorker.ready.then((r) => live && setReg(r))
    return () => {
      live = false
    }
  }, [canAsk])

  useEffect(() => {
    if (!signedIn || !online || !st.deviceId) return
    let live = true
    listDevices()
      .then((d) => live && setDevices(d))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [signedIn, online, st.deviceId, st.on, st.prayers])

  // Called straight from the tap, so the iPhone shows its "Allow notifications" prompt.
  function run(fn: () => Promise<void>, done: string) {
    platform.haptic()
    setBusy(true)
    setMsg(null)
    fn()
      .then(() => {
        platform.haptic('success')
        setMsg({ text: done })
      })
      .catch((e: unknown) => {
        noteServerError(e)
        setMsg({ text: serverErrorMessage(e), error: true })
      })
      .finally(() => setBusy(false))
  }

  const others = devices.filter((d) => d.subscribed && !d.me).map((d) => d.name)
  const note = (text: string) => <p className="text-sm text-slate-500 dark:text-slate-400">{text}</p>

  return (
    <Card title={t('Reminders')} icon={<Bell size={16} className="text-rose-500" />}>
      <div className="space-y-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('Notifications for tasks, events, renewals and more, even when {app} is closed. Choose the times under Reminder times.', { app: APP_NAME })}
        </p>
        {!signedIn
          ? note(t('Sign in under Sync & account first. Reminders use it so a task you add on one device can remind you on the other.'))
          : support === 'install'
            ? note(t('On iPhone and iPad, reminders work in the Home Screen app: open {app} from your Home Screen and turn them on there.', { app: APP_NAME }))
            : support === 'unsupported'
              ? note(t('This browser can’t show notifications. Use {app} installed on your phone or computer.', { app: APP_NAME }))
              : support === 'denied'
                ? note(
                    t('Notifications are blocked for {app}. On iPhone: Settings → Notifications → {app}. On a Mac: System Settings → Notifications. In a browser: the site settings next to the address.', {
                      app: APP_NAME,
                    }),
                  )
                : !st.on
                  ? (
                    <Button variant="primary" size="sm" disabled={busy || !online} onClick={() => run(() => turnOn(reg), t('Reminders are on. A test notification is on its way.'))}>
                      <Bell size={14} /> {t('Turn on reminders')}
                    </Button>
                  )
                  : (
                    <>
                      <Row
                        title={t('Reminders on this device')}
                        desc={t('Notifications come to this {device}.', { device: deviceName() })}
                        control={<Toggle label={t('Reminders on this device')} checked disabled={busy || !online} onChange={(on) => !on && run(turnOff, t('Reminders are off on this device.'))} />}
                      />
                      {prayers && (
                        <Row
                          title={t('Prayer times')}
                          desc={located ? (prayer.place ? t('A reminder at each prayer in {place}.', { place: prayer.place }) : t('A reminder at each prayer.')) : t('Set this device’s location under You first.')}
                          control={
                            <Toggle
                              label={t('Prayer time reminders')}
                              checked={st.prayers && located}
                              disabled={busy || !online || !located}
                              onChange={(on) => run(() => setPrayerReminders(on), on ? t('Prayer reminders are on.') : t('Prayer reminders are off.'))}
                            />
                          }
                        />
                      )}
                      <Button size="sm" disabled={busy || !online} onClick={() => run(sendTest, t('Test sent. It should arrive in a few seconds.'))}>
                        {t('Send a test')}
                      </Button>
                    </>
                  )}
        {signedIn && !online && note(t('You’re offline. Turning reminders on or off needs a connection.'))}
        {msg && <p className={cx('text-sm', msg.error ? 'text-rose-600 dark:text-rose-400' : 'text-accent-700 dark:text-accent-400')}>{msg.text}</p>}
        {(others.length > 0 || st.scheduleAt) && (
          <p className="text-xs text-slate-400">
            {others.length > 0 && <>{t('Also on: {devices}.', { devices: DEVICE_LIST.format(others) })} </>}
            {st.scheduleAt && t('Planned two weeks ahead, updated {time}.', { time: formatClock(new Date(st.scheduleAt)) })}
          </p>
        )}
      </div>
    </Card>
  )
}

/* ---------- Lock ---------- */

function LockSettingsCard() {
  const [cfg, setCfg] = useSetting<LockConfig>('lock', DEFAULT_LOCK)
  const [pinSheet, setPinSheet] = useState(false)
  const [bioOk, setBioOk] = useState(false)
  const [msg, setMsg] = useState('')
  const secure = canUseCrypto()
  const bio = biometricName(platform.device)
  const Bio = bio.charAt(0).toUpperCase() + bio.slice(1)

  useEffect(() => {
    void biometricsAvailable().then(setBioOk)
  }, [])

  async function enableBiometric() {
    setMsg('')
    try {
      const credentialId = await registerBiometric()
      await setCfg({ credentialId })
      platform.haptic('success')
      setMsg(t('{method} is on.', { method: Bio }))
    } catch (e) {
      setMsg(e instanceof Error && e.name === 'NotAllowedError' ? t('Setup was cancelled.') : t('Couldn’t set up {method} on this device.', { method: bio }))
    }
  }

  return (
    <Card title={t('App lock')} icon={<Lock size={16} className="text-slate-500" />}>
      {!secure ? (
        <p className="text-sm text-slate-500">{t('The lock needs the app to be opened over a secure (https) address.')}</p>
      ) : (
        <div className="space-y-4">
          <Row
            title={t('Lock {app}', { app: APP_NAME })}
            desc={t('Ask for {method} or your PIN when opening the app.', { method: bio })}
            control={
              <Toggle
                label={t('Lock {app}', { app: APP_NAME })}
                checked={cfg.enabled}
                onChange={(on) => {
                  platform.haptic()
                  if (on) setPinSheet(true)
                  else if (confirm(t('Turn off the app lock?'))) void setCfg({ ...DEFAULT_LOCK, pinHash: undefined, salt: undefined, pinLength: undefined, credentialId: undefined })
                }}
              />
            }
          />
          {cfg.enabled && (
            <>
              <Row
                title={Bio}
                desc={bioOk ? t('Unlock with your face or fingerprint. Your PIN still works as a backup.') : t('Not available in this browser or device.')}
                control={
                  <Toggle
                    label={Bio}
                    disabled={!bioOk}
                    checked={!!cfg.credentialId}
                    onChange={(on) => (on ? void enableBiometric() : void setCfg({ credentialId: undefined }))}
                  />
                }
              />
              <Row
                title={t('Lock after')}
                desc={t('Time in the background before it locks again.')}
                control={
                  <select className="field w-auto py-1.5" value={cfg.autoLockMinutes} onChange={(e) => setCfg({ autoLockMinutes: Number(e.target.value) })}>
                    <option value={0}>{t('Right away')}</option>
                    <option value={1}>{tn(1, '{n} minute', '{n} minutes')}</option>
                    <option value={5}>{tn(5, '{n} minute', '{n} minutes')}</option>
                    <option value={15}>{tn(15, '{n} minute', '{n} minutes')}</option>
                    <option value={60}>{tn(1, '{n} hour', '{n} hours')}</option>
                  </select>
                }
              />
              <Button size="sm" onClick={() => setPinSheet(true)}>
                {t('Change PIN')}
              </Button>
            </>
          )}
          {msg && <p className="text-sm text-accent-700 dark:text-accent-400">{msg}</p>}
          <p className="flex items-start gap-1.5 text-xs text-slate-400">
            <ScanFace size={14} className="mt-px shrink-0" />
            {t('This keeps people who pick up your phone or laptop out of {app}. It isn’t encryption of the data stored on the device.', { app: APP_NAME })}
          </p>
        </div>
      )}
      {pinSheet && (
        <PinSheet
          onClose={() => setPinSheet(false)}
          onSave={async (pin) => {
            const salt = newSalt()
            const pinHash = await hashPin(pin, salt)
            await setCfg({ enabled: true, salt, pinHash, pinLength: pin.length })
            platform.haptic('success')
            setPinSheet(false)
            if (!cfg.enabled && bioOk && !cfg.credentialId) setMsg(t('PIN set. Turn on {method} below for faster unlocking.', { method: bio }))
          }}
        />
      )}
    </Card>
  )
}

function PinSheet({ onClose, onSave }: { onClose: () => void; onSave: (pin: string) => Promise<void> }) {
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const valid = /^\d{4,6}$/.test(pin)
  const match = pin === again
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Set a PIN')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" disabled={!valid || !match} onClick={() => onSave(pin)}>
            {t('Save PIN')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('{min} to {max} digits. You’ll use it if {method} doesn’t work.', { min: 4, max: 6, method: biometricName(platform.device) })}
        </p>
        <Field label={t('PIN')}>
          <input
            className="field tracking-[0.5em]"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            value={pin}
            autoFocus
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
        <Field label={t('Repeat PIN')} hint={again && !match ? t('PINs don’t match') : undefined}>
          <input
            className="field tracking-[0.5em]"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            value={again}
            onChange={(e) => setAgain(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
      </div>
    </Sheet>
  )
}

/* ---------- Data ---------- */

function DataCard() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [usage, setUsage] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    void platform.storage.persisted().then(setPersisted)
    void platform.storage.usage().then((bytes) => {
      if (bytes !== null) setUsage(formatNumber(bytes / 1024 / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }))
    })
  }, [])

  async function download() {
    platform.haptic()
    const data = await exportBackup()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `hub-backup-${data.exportedAt.slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  async function restore(file: File) {
    try {
      const { vaultSkipped } = await importBackup(JSON.parse(await file.text()))
      platform.haptic('success')
      setMsg(
        vaultSkipped
          ? tn(
              vaultSkipped,
              'Backup restored, apart from {n} vault item: it uses a different passphrase from the vault here, so the vault was left as it is.',
              'Backup restored, apart from {n} vault items: they use a different passphrase from the vault here, so the vault was left as it is.',
            )
          : t('Backup restored.'),
      )
    } catch (e) {
      setMsg(e instanceof SyntaxError ? t('That file isn’t a {app} backup.', { app: APP_NAME }) : e instanceof Error ? e.message : t('Couldn’t read that file.'))
    }
  }

  return (
    <Card title={t('Data and offline')} icon={<HardDrive size={16} className="text-sky-500" />}>
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('Everything is saved on this device, so {app} opens and works with no internet.', { app: APP_NAME })}
          {usage && ` ${t('{size} MB used.', { size: usage })}`}
        </p>
        <Row
          title={t('Keep data safe from clean-up')}
          desc={
            persisted
              ? t('On: the device won’t clear {app}’s data when space runs low.', { app: APP_NAME })
              : t('Ask the device not to clear {app}’s data when space runs low.', { app: APP_NAME })
          }
          control={
            persisted ? (
              <span className="text-sm font-medium text-accent-700 dark:text-accent-400">{t('On')}</span>
            ) : (
              <Button
                size="sm"
                onClick={async () => {
                  platform.haptic()
                  const ok = await platform.storage.persist()
                  setPersisted(ok)
                  if (!ok) setMsg(t('The browser said no for now. Installing {app} usually lets it keep data safe: see Install under About in Settings.', { app: APP_NAME }))
                }}
              >
                {t('Turn on')}
              </Button>
            )
          }
        />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={download}>
            <Download size={14} /> {t('Export backup')}
          </Button>
          <Button size="sm" onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> {t('Restore backup')}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void restore(f)
              e.target.value = ''
            }}
          />
          <Button
            size="sm"
            variant="danger"
            onClick={async () => {
              const synced = SYNC_URL && db.cloud.currentUser.value.isLoggedIn
              const question = synced
                ? t('Erase everything in {app} on ALL your synced devices (tasks, calendar, ideas, school, money, health, life, faith and settings)? This can’t be undone. Export a backup first if you want to keep them.', { app: APP_NAME })
                : t('Erase everything in {app} on this device (tasks, calendar, ideas, school, money, health, life, faith and settings)? This can’t be undone. Export a backup first if you want to keep them.', { app: APP_NAME })
              if (confirm(question)) {
                platform.haptic('warning')
                await eraseEverything()
                setMsg(t('Everything was erased.'))
              }
            }}
          >
            <Trash2 size={14} /> {t('Erase everything')}
          </Button>
        </div>
        {msg && <p className="text-sm text-accent-700 dark:text-accent-400">{msg}</p>}
      </div>
    </Card>
  )
}

/* ---------- Install ---------- */

/** How to install on each kind of device. Made when shown, so it's in the app's language. */
function installSteps(): Record<string, { device: string; how: ReactNode }> {
  return {
    ios: {
      device: t('iPhone and iPad'),
      how: tx('open {app} in Safari, tap {share} Share, then {add}.', { share: <Share size={13} className="inline" />, add: <b>{t('Add to Home Screen')}</b> }, { app: APP_NAME }),
    },
    'mac-safari': { device: t('Mac (Safari)'), how: tx('choose {menu}.', { menu: <b>{t('File → Add to Dock')}</b> }) },
    'desktop-chromium': {
      device: t('Computer (Chrome or Edge)'),
      how: tx('click the install icon at the right of the address bar, or the menu → {install}.', { install: <b>{t('Install {app}', { app: APP_NAME })}</b> }),
    },
    android: { device: 'Android', how: tx('open the browser menu (⋮) → {install} or {add}.', { install: <b>{t('Install app')}</b>, add: <b>{t('Add to Home screen')}</b> }) },
  }
}

function InstallCard() {
  const help = platform.installHelp()
  const steps = installSteps()
  const here = steps[help]
  return (
    <Card title={t('Install on your devices')} icon={<Download size={16} className="text-slate-500" />}>
      {platform.installed() ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('You’re using the installed app. 🎉')}</p>
      ) : here ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          <b>{t('On this {device}:', { device: here.device })}</b> {here.how}
        </p>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-300">{t('This browser can’t install apps. Open {app} in Safari, Chrome or Edge to install it.', { app: APP_NAME })}</p>
      )}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-slate-500 dark:text-slate-400">{t('Other devices')}</summary>
        <ul className="mt-2 space-y-1.5 text-slate-600 dark:text-slate-300">
          {Object.entries(steps)
            .filter(([k]) => k !== help)
            .map(([k, s]) => (
              <li key={k}>
                <b>{s.device}:</b> {s.how}
              </li>
            ))}
        </ul>
      </details>
      <p className="mt-3 text-xs text-slate-400">{t('{app} v{version} · works offline', { app: APP_NAME, version: __APP_VERSION__ })}</p>
    </Card>
  )
}

function Row({ title, desc, control }: { title: string; desc?: string; control: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {desc && <p className="text-xs text-slate-500 dark:text-slate-400">{desc}</p>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}
