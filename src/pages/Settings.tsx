import { Bell, Cloud, CloudOff, Download, HardDrive, Lock, Palette, RefreshCw, ScanFace, Share, Trash2, Upload } from 'lucide-react'
import { useObservable } from 'dexie-react-hooks'
import { Children, useEffect, useRef, useState, type ReactNode } from 'react'
import { SYNC_URL, db, eraseEverything, exportBackup, getSetting, importBackup } from '../db'
import { Button, Card, Field, Sheet, Toggle, cx } from '../components/ui'
import { formatClock } from '../lib/dates'
import { useOnline, useSetting, type Go, type Theme } from '../lib/hooks'
import { FaithRemindersCard } from '../features/faith/settings'
import { EmailCard } from '../features/mail/settings'
import { AiCard } from '../features/ai/settings'
import { GoogleCalendarCard } from '../features/calendar/settings'
import { SchoolHealthSettings } from '../features/health/settings'
import { LifeAlertsCard } from '../features/life/settings'
import { FeelCard } from '../features/hub/settings'
import { CalendarLinksCard, HubTilesCard, MusicCard, ReminderTimesCard, SiriCard, WhoopCard, useFocusCard } from '../features/connect/settings'
import { AboutCard } from '../features/profile/About'
import { useFeatures } from '../features/profile/hooks'
import { LocationCard } from '../features/profile/LocationCard'
import { WhatsInHubCard, YouCard } from '../features/profile/ProfileCards'
import { ServerGated, ServerUnavailableCard } from '../features/profile/ServerNote'
import { noteServerError, resetServerAccess, serverErrorMessage, useServerAccess } from '../features/profile/serverAccess'
import { ThemePicker } from '../features/profile/ThemePicker'
import type { PaletteId } from '../lib/palette'
import { DEFAULT_LOCK, biometricsAvailable, canUseCrypto, hashPin, newSalt, registerBiometric, type LockConfig } from '../lib/lock'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from '../lib/prayer'
import {
  DEFAULT_PUSH,
  PUSH_CONFIGURED,
  PUSH_URL,
  deviceName,
  listDevices,
  sendTest,
  setPrayerReminders,
  turnOff,
  turnOn,
  type DeviceInfo,
  type PushState,
} from '../lib/push'
import { biometricName, platform } from '../platform'

/**
 * Settings, in groups. Adding a feature's settings: put one line in the group that
 * fits (look for "add one line" below), rendering a card from the feature's own
 * folder. A card that needs the Hub server goes in Connections, wrapped in
 * <ServerGated>, so accounts that can't use the server see one calm note instead.
 */
export function SettingsPage({
  theme,
  setTheme,
  palette,
  setPalette,
  go,
  params,
}: {
  theme: Theme
  setTheme: (t: Theme) => void
  palette: PaletteId
  setPalette: (p: PaletteId) => void
  go: Go
  params: URLSearchParams
}) {
  useFocusCard(params.get('focus'))
  const features = useFeatures()
  const access = useServerAccess()
  const serverClosed = !!PUSH_URL && access === 'owner-only'

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex flex-col gap-7">
        <Group title="You" id="profile">
          <YouCard />
          <WhatsInHubCard />
        </Group>

        <Group title="Look and feel" id="appearance">
          <Card title="Appearance" icon={<Palette size={16} className="text-accent-500" />}>
            <ThemePicker theme={theme} setTheme={setTheme} palette={palette} setPalette={setPalette} />
          </Card>
          <HubTilesCard />
          <FeelCard />
          {/* Look and feel: add one line per feature here. */}
        </Group>

        <Group title="Sync and server" id="sync">
          {SYNC_URL && <SyncCard />}
          {serverClosed && <ServerUnavailableCard />}
        </Group>

        {PUSH_CONFIGURED && !serverClosed && (
          <Group title="Reminders" id="reminders">
            <RemindersCard prayers={features.faith} />
            <ReminderTimesCard go={go} />
            {/* Reminders: add one line per feature here (e.g. a feature's own reminder switches). */}
          </Group>
        )}

        <Group title="Location" id="location">
          <LocationCard />
        </Group>

        <Group title="Connections" id="connections">
          <ServerGated>
            <EmailCard />
          </ServerGated>
          <ServerGated>
            <CalendarLinksCard />
          </ServerGated>
          <ServerGated>
            <SiriCard />
          </ServerGated>
          {features.whoop && (
            <ServerGated>
              <WhoopCard go={go} />
            </ServerGated>
          )}
          <div id="settings-music" className="scroll-mt-4">
            <MusicCard />
          </div>
          {PUSH_URL && (
            <ServerGated>
              <AiCard />
            </ServerGated>
          )}
          {PUSH_URL && (
            <ServerGated>
              <GoogleCalendarCard />
            </ServerGated>
          )}
          {/* Connections: add one line per feature here; wrap server ones in <ServerGated>. */}
        </Group>

        <Group title="More" id="more">
          <SchoolHealthSettings />
          <LifeAlertsCard />
          {PUSH_CONFIGURED && <FaithRemindersCard go={go} />}
          {/* Feature settings: add one line per feature here, e.g. <BriefSettingsCard />. */}
        </Group>

        <Group title="Privacy and data" id="data">
          <LockSettingsCard />
          <DataCard />
        </Group>

        <Group title="About" id="about">
          <InstallCard />
          <AboutCard />
        </Group>
      </div>
    </div>
  )
}

/** A heading and its cards; nothing at all when it has no cards. */
function Group({ title, id, children }: { title: string; id: string; children?: ReactNode }) {
  if (Children.toArray(children).length === 0) return null
  return (
    <section id={`settings-${id}`} className="scroll-mt-4" aria-label={title}>
      <h2 className="mb-2 px-1 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{title}</h2>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  )
}

/* ---------- Sync ---------- */

const PHASE_LABEL: Record<string, string> = {
  initial: 'Getting ready…',
  'not-in-sync': 'Waiting to sync…',
  pushing: 'Sending changes…',
  pulling: 'Getting changes…',
  'in-sync': 'Up to date',
  error: 'Sync problem',
  offline: 'Offline: changes will sync when you’re back online',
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
      const text = e instanceof Error ? e.message : 'Something went wrong.'
      if (!/cancel/i.test(text)) setMsg(text) // closing the sign-in window isn't an error
    } finally {
      setBusy(false)
    }
  }

  const signedIn = !!user?.isLoggedIn
  const lic = user?.license
  return (
    <Card title="Sync" icon={<Cloud size={16} className="text-accent-500" />}>
      {!signedIn ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Sign in with your email to keep Hub the same on all your devices. Everything still works offline and syncs when you’re back online.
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
            <Cloud size={14} /> Sign in to sync
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <Row
            title={user?.email ?? 'Signed in'}
            desc={state?.error ? `Sync problem: ${state.error.message}` : PHASE_LABEL[state?.phase ?? 'initial'] ?? state?.phase}
            control={
              state?.phase === 'offline' ? (
                <CloudOff size={18} className="text-amber-500" />
              ) : (
                <Button size="sm" disabled={busy} onClick={() => run(() => db.cloud.sync({ wait: true, purpose: 'pull' }), 'Synced.')}>
                  <RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> Sync now
                </Button>
              )
            }
          />
          {lic && lic.type === 'eval' && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Trial account{typeof lic.evalDaysLeft === 'number' ? `: ${lic.evalDaysLeft} days left` : ''}. It needs to be switched to a free production seat before then.
            </p>
          )}
          {lic && lic.status !== 'ok' && <p className="text-xs text-rose-600 dark:text-rose-400">Sync is paused: the account’s licence is {lic.status}.</p>}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (confirm('Sign out on this device? Synced items are removed from this device but stay in your account. Reminders stop on this device.')) {
                void run(signOut)
              }
            }}
          >
            Sign out
          </Button>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-accent-700 dark:text-accent-400">{msg}</p>}
      <p className="mt-3 text-xs text-slate-400">This device’s location, app lock and theme stay separate on each device.</p>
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
    <Card title="Reminders" icon={<Bell size={16} className="text-rose-500" />}>
      <div className="space-y-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Notifications for tasks, events, renewals and more, even when Hub is closed. Choose the times under Reminder times.
        </p>
        {!signedIn
          ? note('Sign in to sync above first. Reminders use it so a task you add on one device can remind you on the other.')
          : support === 'install'
            ? note('On iPhone and iPad, reminders work in the Home Screen app: open Hub from your Home Screen and turn them on there.')
            : support === 'unsupported'
              ? note('This browser can’t show notifications. Use Hub installed on your phone or computer.')
              : support === 'denied'
                ? note('Notifications are blocked for Hub. On iPhone: Settings → Notifications → Hub. On a Mac: System Settings → Notifications. In a browser: the site settings next to the address.')
                : !st.on
                  ? (
                    <Button variant="primary" size="sm" disabled={busy || !online} onClick={() => run(() => turnOn(reg), 'Reminders are on. A test notification is on its way.')}>
                      <Bell size={14} /> Turn on reminders
                    </Button>
                  )
                  : (
                    <>
                      <Row
                        title="Reminders on this device"
                        desc={`Notifications come to this ${deviceName()}.`}
                        control={<Toggle label="Reminders on this device" checked disabled={busy || !online} onChange={(on) => !on && run(turnOff, 'Reminders are off on this device.')} />}
                      />
                      {prayers && (
                        <Row
                          title="Prayer times"
                          desc={located ? `A reminder at each prayer${prayer.place ? ` in ${prayer.place}` : ''}.` : 'Set this device’s location under Location first.'}
                          control={
                            <Toggle
                              label="Prayer time reminders"
                              checked={st.prayers && located}
                              disabled={busy || !online || !located}
                              onChange={(on) => run(() => setPrayerReminders(on), on ? 'Prayer reminders are on.' : 'Prayer reminders are off.')}
                            />
                          }
                        />
                      )}
                      <Button size="sm" disabled={busy || !online} onClick={() => run(sendTest, 'Test sent. It should arrive in a few seconds.')}>
                        Send a test
                      </Button>
                    </>
                  )}
        {signedIn && !online && note('You’re offline. Turning reminders on or off needs a connection.')}
        {msg && <p className={cx('text-sm', msg.error ? 'text-rose-600 dark:text-rose-400' : 'text-accent-700 dark:text-accent-400')}>{msg.text}</p>}
        {(others.length > 0 || st.scheduleAt) && (
          <p className="text-xs text-slate-400">
            {others.length > 0 && <>Also on: {others.join(', ')}. </>}
            {st.scheduleAt && <>Planned two weeks ahead, updated {formatClock(new Date(st.scheduleAt))}.</>}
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
      setMsg(`${Bio} is on.`)
    } catch (e) {
      setMsg(e instanceof Error && e.name === 'NotAllowedError' ? 'Setup was cancelled.' : `Couldn’t set up ${bio} on this device.`)
    }
  }

  return (
    <Card title="App lock" icon={<Lock size={16} className="text-slate-500" />}>
      {!secure ? (
        <p className="text-sm text-slate-500">The lock needs the app to be opened over a secure (https) address.</p>
      ) : (
        <div className="space-y-4">
          <Row
            title="Lock Hub"
            desc={`Ask for ${bio} or your PIN when opening the app.`}
            control={
              <Toggle
                label="Lock Hub"
                checked={cfg.enabled}
                onChange={(on) => {
                  platform.haptic()
                  if (on) setPinSheet(true)
                  else if (confirm('Turn off the app lock?')) void setCfg({ ...DEFAULT_LOCK, pinHash: undefined, salt: undefined, pinLength: undefined, credentialId: undefined })
                }}
              />
            }
          />
          {cfg.enabled && (
            <>
              <Row
                title={Bio}
                desc={bioOk ? 'Unlock with your face or fingerprint. Your PIN still works as a backup.' : 'Not available in this browser or device.'}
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
                title="Lock after"
                desc="Time in the background before it locks again."
                control={
                  <select className="field w-auto py-1.5" value={cfg.autoLockMinutes} onChange={(e) => setCfg({ autoLockMinutes: Number(e.target.value) })}>
                    <option value={0}>Right away</option>
                    <option value={1}>1 minute</option>
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes</option>
                    <option value={60}>1 hour</option>
                  </select>
                }
              />
              <Button size="sm" onClick={() => setPinSheet(true)}>
                Change PIN
              </Button>
            </>
          )}
          {msg && <p className="text-sm text-accent-700 dark:text-accent-400">{msg}</p>}
          <p className="flex items-start gap-1.5 text-xs text-slate-400">
            <ScanFace size={14} className="mt-px shrink-0" />
            This keeps people who pick up your phone or laptop out of Hub. It isn’t encryption of the data stored on the device.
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
            if (!cfg.enabled && bioOk && !cfg.credentialId) setMsg(`PIN set. Turn on ${bio} below for faster unlocking.`)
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
      title="Set a PIN"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!valid || !match} onClick={() => onSave(pin)}>
            Save PIN
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">4 to 6 digits. You’ll use it if {biometricName(platform.device)} doesn’t work.</p>
        <Field label="PIN">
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
        <Field label="Repeat PIN" hint={again && !match ? 'PINs don’t match' : undefined}>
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
      if (bytes !== null) setUsage(`${(bytes / 1024 / 1024).toFixed(1)} MB used`)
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
          ? `Backup restored, apart from ${vaultSkipped} vault ${vaultSkipped === 1 ? 'item' : 'items'}: ${vaultSkipped === 1 ? 'it uses' : 'they use'} a different passphrase from the vault here, so the vault was left as it is.`
          : 'Backup restored.',
      )
    } catch (e) {
      setMsg(e instanceof SyntaxError ? 'That file isn’t a Hub backup.' : e instanceof Error ? e.message : 'Couldn’t read that file.')
    }
  }

  return (
    <Card title="Data and offline" icon={<HardDrive size={16} className="text-sky-500" />}>
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Everything is saved on this device, so Hub opens and works with no internet.
          {usage && ` ${usage}.`}
        </p>
        <Row
          title="Keep data safe from clean-up"
          desc={persisted ? 'On: the device won’t clear Hub’s data when space runs low.' : 'Ask the device not to clear Hub’s data when space runs low.'}
          control={
            persisted ? (
              <span className="text-sm font-medium text-accent-700 dark:text-accent-400">On</span>
            ) : (
              <Button
                size="sm"
                onClick={async () => {
                  platform.haptic()
                  const ok = await platform.storage.persist()
                  setPersisted(ok)
                  if (!ok) setMsg('The browser said no for now. Installing Hub (see Install below) usually lets it keep data safe.')
                }}
              >
                Turn on
              </Button>
            )
          }
        />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={download}>
            <Download size={14} /> Export backup
          </Button>
          <Button size="sm" onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> Restore backup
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
              const where = synced ? 'on ALL your synced devices' : 'on this device'
              if (confirm(`Erase everything in Hub ${where} (tasks, calendar, ideas, school, money, health, life, faith and settings)? This can’t be undone. Export a backup first if you want to keep them.`)) {
                platform.haptic('warning')
                await eraseEverything()
                setMsg('Everything was erased.')
              }
            }}
          >
            <Trash2 size={14} /> Erase everything
          </Button>
        </div>
        {msg && <p className="text-sm text-accent-700 dark:text-accent-400">{msg}</p>}
      </div>
    </Card>
  )
}

/* ---------- Install ---------- */

const INSTALL_STEPS: Record<string, { device: string; how: ReactNode }> = {
  ios: {
    device: 'iPhone and iPad',
    how: (
      <>
        open Hub in Safari, tap <Share size={13} className="inline" /> Share, then <b>Add to Home Screen</b>.
      </>
    ),
  },
  'mac-safari': { device: 'Mac (Safari)', how: <>choose <b>File → Add to Dock</b>.</> },
  'desktop-chromium': { device: 'Computer (Chrome or Edge)', how: <>click the install icon at the right of the address bar, or the menu → <b>Install Hub</b>.</> },
  android: { device: 'Android', how: <>open the browser menu (⋮) → <b>Install app</b> or <b>Add to Home screen</b>.</> },
}

function InstallCard() {
  const help = platform.installHelp()
  const here = INSTALL_STEPS[help]
  return (
    <Card title="Install on your devices" icon={<Download size={16} className="text-slate-500" />}>
      {platform.installed() ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">You’re using the installed app. 🎉</p>
      ) : here ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          <b>On this {here.device}:</b> {here.how}
        </p>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-300">This browser can’t install apps. Open Hub in Safari, Chrome or Edge to install it.</p>
      )}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-slate-500 dark:text-slate-400">Other devices</summary>
        <ul className="mt-2 space-y-1.5 text-slate-600 dark:text-slate-300">
          {Object.entries(INSTALL_STEPS)
            .filter(([k]) => k !== help)
            .map(([k, s]) => (
              <li key={k}>
                <b>{s.device}:</b> {s.how}
              </li>
            ))}
        </ul>
      </details>
      <p className="mt-3 text-xs text-slate-400">Hub v{__APP_VERSION__} · works offline</p>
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
