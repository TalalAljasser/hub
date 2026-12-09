import {
  Bell,
  Cloud,
  CloudOff,
  RefreshCw,
  Download,
  HardDrive,
  LocateFixed,
  Lock,
  Monitor,
  Moon,
  Palette,
  ScanFace,
  Share,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react'
import { useObservable } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SYNC_URL, db, eraseEverything, exportBackup, getSetting, importBackup, requestPersistentStorage } from '../db'
import { Button, Card, Field, Segmented, Sheet, Toggle, cx } from '../components/ui'
import { formatClock } from '../lib/dates'
import { useOnline, useSetting, type Go, type Theme } from '../lib/hooks'
import { FaithRemindersCard } from '../features/faith/settings'
import { EmailCard } from '../features/mail/settings'
import { CalendarLinksCard, HubTilesCard, MusicCard, ReminderTimesCard, SiriCard, WhoopCard, useFocusCard } from '../features/connect/settings'
import { PALETTES, type PaletteId } from '../lib/palette'
import {
  DEFAULT_LOCK,
  biometricsAvailable,
  canUseCrypto,
  hashPin,
  newSalt,
  registerBiometric,
  type LockConfig,
} from '../lib/lock'
import { DEFAULT_PRAYER, METHODS, hasLocation, prayerTimesFor, type MethodKey, type PrayerSettings } from '../lib/prayer'
import {
  DEFAULT_PUSH,
  PUSH_CONFIGURED,
  PUSH_URL,
  deviceName,
  listDevices,
  pushSupport,
  sendTest,
  setPrayerReminders,
  turnOff,
  turnOn,
  type DeviceInfo,
  type PushState,
} from '../lib/push'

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
  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex flex-col gap-4">
        <Card title="Appearance" icon={<Palette size={16} className="text-accent-500" />}>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {PALETTES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPalette(p.id)}
                aria-pressed={palette === p.id}
                className={cx(
                  'rounded-xl border p-2 text-left transition',
                  palette === p.id
                    ? 'border-accent-500 ring-2 ring-accent-500/30'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600',
                )}
              >
                <span className="flex h-14 overflow-hidden rounded-lg">
                  <Swatch colors={p.light} />
                  <Swatch colors={p.dark} />
                </span>
                <span className="mt-1.5 block text-sm font-semibold">{p.name}</span>
                <span className="block text-xs leading-snug text-slate-500 dark:text-slate-400">{p.blurb}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-slate-600 dark:text-slate-300">Light or dark</span>
            <Segmented
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'system', label: <span className="flex items-center gap-1.5"><Monitor size={14} /> Auto</span> },
                { value: 'light', label: <span className="flex items-center gap-1.5"><Sun size={14} /> Light</span> },
                { value: 'dark', label: <span className="flex items-center gap-1.5"><Moon size={14} /> Dark</span> },
              ]}
            />
          </div>
        </Card>
        <HubTilesCard />
        {SYNC_URL && <SyncCard />}
        {PUSH_CONFIGURED && <RemindersCard />}
        {PUSH_CONFIGURED && <ReminderTimesCard />}
        <PrayerSettingsCard />
        {PUSH_CONFIGURED && <FaithRemindersCard go={go} />}
        {PUSH_URL && <SiriCard />}
        {PUSH_URL && <EmailCard />}
        {PUSH_URL && <CalendarLinksCard />}
        {PUSH_URL && <WhoopCard go={go} />}
        <div id="settings-music" className="scroll-mt-4">
          <MusicCard />
        </div>
        <LockSettingsCard />
        <DataCard />
        <InstallCard />
      </div>
    </div>
  )
}

/** Half of a palette preview: background, a card, and an accent dot. */
function Swatch({ colors: [bg, card, accent] }: { colors: [string, string, string] }) {
  return (
    <span className="flex flex-1 items-center justify-center" style={{ background: bg }}>
      <span className="flex h-7 w-9 items-center justify-center rounded-md shadow-sm" style={{ background: card }}>
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: accent }} />
      </span>
    </span>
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
            Sign in with your email to keep everything in Hub the same on your iPhone and laptop. Everything still works offline and syncs when you’re back online.
          </p>
          <Button variant="primary" size="sm" disabled={busy} onClick={() => run(() => db.cloud.login())}>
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
          {lic && lic.status !== 'ok' && (
            <p className="text-xs text-rose-600 dark:text-rose-400">Sync is paused: the account’s licence is {lic.status}.</p>
          )}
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
      <p className="mt-3 text-xs text-slate-400">Prayer location, app lock and theme stay separate on each device.</p>
    </Card>
  )
}

/**
 * Dexie Cloud's sign-out empties every table on the device, the per-device kv too. Put the
 * device's own settings back (app lock, prayer location, hub layout, and its reminder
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
  }
  if (PUSH_CONFIGURED && (await getSetting<PushState>('push', DEFAULT_PUSH)).on) await turnOff().catch(() => {})
}

/* ---------- Reminders ---------- */

function RemindersCard() {
  const user = useObservable(db.cloud.currentUser)
  const [st] = useSetting<PushState>('push', DEFAULT_PUSH)
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [devices, setDevices] = useState<DeviceInfo[]>([])
  const support = pushSupport()
  const blocked = support === 'ok' && Notification.permission === 'denied'
  const signedIn = !!user?.isLoggedIn
  const located = hasLocation(prayer)
  // Fetched ahead of the tap: subscribing has to start the moment the button is tapped.
  const [reg, setReg] = useState<ServiceWorkerRegistration | null>(null)

  useEffect(() => {
    if (support !== 'ok') return
    let live = true
    void navigator.serviceWorker.ready.then((r) => live && setReg(r))
    return () => {
      live = false
    }
  }, [support])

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
    setBusy(true)
    setMsg(null)
    fn()
      .then(() => setMsg({ text: done }))
      .catch((e: unknown) => setMsg({ text: e instanceof Error ? e.message : 'Something went wrong.', error: true }))
      .finally(() => setBusy(false))
  }

  const others = devices.filter((d) => d.subscribed && !d.me).map((d) => d.name)
  const note = (text: string) => <p className="text-sm text-slate-500 dark:text-slate-400">{text}</p>

  return (
    <Card title="Reminders" icon={<Bell size={16} className="text-rose-500" />}>
      <div className="space-y-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Notifications for tasks, events, exams, renewals and more, even when Hub is closed. Choose the times under Reminder times.
        </p>
        {!signedIn
          ? note('Sign in to sync above first. Reminders use it so a task you add on one device can remind you on the other.')
          : support === 'install'
            ? note('On iPhone, reminders work in the Home Screen app: open Hub from your Home Screen and turn them on there.')
            : support === 'unsupported'
              ? note('This browser can’t show notifications. Use the installed app on your iPhone or Mac.')
              : blocked
                ? note('Notifications are blocked for Hub. On iPhone: Settings → Notifications → Hub. On Mac: System Settings → Notifications.')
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
                      <Row
                        title="Prayer times"
                        desc={located ? `A reminder at each prayer${prayer.place ? ` in ${prayer.place}` : ''}.` : 'Set your location under Prayer times first.'}
                        control={
                          <Toggle
                            label="Prayer time reminders"
                            checked={st.prayers && located}
                            disabled={busy || !online || !located}
                            onChange={(on) => run(() => setPrayerReminders(on), on ? 'Prayer reminders are on.' : 'Prayer reminders are off.')}
                          />
                        }
                      />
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

/* ---------- Prayer ---------- */

function PrayerSettingsCard() {
  const [s, setS] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const times = prayerTimesFor(s, new Date())

  function locate() {
    if (!navigator.geolocation) {
      setErr('Location isn’t available here. Enter coordinates instead.')
      return
    }
    setBusy(true)
    setErr('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(false)
        void setS({
          lat: Math.round(pos.coords.latitude * 1e4) / 1e4,
          lng: Math.round(pos.coords.longitude * 1e4) / 1e4,
          place: s.place || 'My location',
        })
      },
      (e) => {
        setBusy(false)
        setErr(e.code === 1 ? 'Location permission was denied. You can enter coordinates instead.' : 'Couldn’t get your location.')
      },
      { enableHighAccuracy: false, timeout: 15_000 },
    )
  }

  return (
    <Card title="Prayer times" icon={<Moon size={16} className="text-violet-500" />}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" onClick={locate} disabled={busy}>
            <LocateFixed size={14} /> {busy ? 'Finding you…' : 'Use my location'}
          </Button>
          <span className="text-xs text-slate-400">Only used on this device to calculate times.</span>
        </div>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Latitude">
            <NumberInput value={s.lat} onChange={(lat) => setS({ lat })} placeholder="e.g. 24.7136" />
          </Field>
          <Field label="Longitude">
            <NumberInput value={s.lng} onChange={(lng) => setS({ lng })} placeholder="e.g. 46.6753" />
          </Field>
        </div>
        {typeof s.lat === 'number' && typeof s.lng === 'number' && !hasLocation(s) && (
          <p className="text-sm text-rose-600">Check the location: latitude is −90 to 90 and longitude −180 to 180.</p>
        )}
        <Field label="Place name (shown on the hub)">
          <TextInput value={s.place ?? ''} onSave={(place) => setS({ place })} placeholder="e.g. Riyadh" />
        </Field>
        <Field label="Calculation method">
          <select className="field" value={s.method} onChange={(e) => setS({ method: e.target.value as MethodKey })}>
            {METHODS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Asr time">
          <Segmented
            value={s.madhab}
            onChange={(madhab) => setS({ madhab })}
            options={[
              { value: 'shafi', label: 'Standard' },
              { value: 'hanafi', label: 'Hanafi' },
            ]}
          />
        </Field>
        {times && (
          <div className="grid grid-cols-3 gap-1.5 text-center text-xs sm:grid-cols-6">
            {times.map((p) => (
              <div key={p.key} className="rounded-lg bg-slate-50 py-1.5 dark:bg-slate-800/60">
                <div className="text-slate-500 dark:text-slate-400">{p.name}</div>
                <div className="font-semibold tabular-nums">{formatClock(p.time)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}

function NumberInput({ value, onChange, placeholder }: { value?: number; onChange: (v: number | undefined) => void; placeholder?: string }) {
  const [text, setText] = useState(value?.toString() ?? '')
  useEffect(() => setText(value?.toString() ?? ''), [value])
  return (
    <input
      className="field"
      inputMode="decimal"
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const n = parseFloat(text)
        onChange(Number.isFinite(n) ? n : undefined)
      }}
    />
  )
}

/** Keeps typing local and saves when you leave the box. */
function TextInput({ value, onSave, placeholder }: { value: string; onSave: (v: string) => void; placeholder?: string }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <input
      className="field"
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onSave(text.trim())}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

/* ---------- Lock ---------- */

function LockSettingsCard() {
  const [cfg, setCfg] = useSetting<LockConfig>('lock', DEFAULT_LOCK)
  const [pinSheet, setPinSheet] = useState(false)
  const [bioOk, setBioOk] = useState(false)
  const [msg, setMsg] = useState('')
  const secure = canUseCrypto()

  useEffect(() => {
    void biometricsAvailable().then(setBioOk)
  }, [])

  async function enableBiometric() {
    setMsg('')
    try {
      const credentialId = await registerBiometric()
      await setCfg({ credentialId })
      setMsg('Face ID / Touch ID is on.')
    } catch (e) {
      setMsg(e instanceof Error && e.name === 'NotAllowedError' ? 'Setup was cancelled.' : 'Couldn’t set up Face ID / Touch ID on this device.')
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
            desc="Ask for Face ID, Touch ID or your PIN when opening the app."
            control={
              <Toggle
                label="Lock Hub"
                checked={cfg.enabled}
                onChange={(on) => {
                  if (on) setPinSheet(true)
                  else if (confirm('Turn off the app lock?')) void setCfg({ ...DEFAULT_LOCK, pinHash: undefined, salt: undefined, pinLength: undefined, credentialId: undefined })
                }}
              />
            }
          />
          {cfg.enabled && (
            <>
              <Row
                title="Face ID / Touch ID"
                desc={bioOk ? 'Unlock with your face or fingerprint. Your PIN still works as a backup.' : 'Not available in this browser or device.'}
                control={
                  <Toggle
                    label="Face ID / Touch ID"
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
                  <select
                    className="field w-auto py-1.5"
                    value={cfg.autoLockMinutes}
                    onChange={(e) => setCfg({ autoLockMinutes: Number(e.target.value) })}
                  >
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
            setPinSheet(false)
            if (!cfg.enabled && bioOk && !cfg.credentialId) setMsg('PIN set. Turn on Face ID / Touch ID below for faster unlocking.')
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
        <p className="text-sm text-slate-500 dark:text-slate-400">4 to 6 digits. You’ll use it if Face ID / Touch ID doesn’t work.</p>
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
    void navigator.storage?.persisted?.().then(setPersisted)
    void navigator.storage?.estimate?.().then((e) => {
      if (e.usage !== undefined) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} MB used`)
    })
  }, [])

  async function download() {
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
      await importBackup(JSON.parse(await file.text()))
      setMsg('Backup restored.')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Couldn’t read that file.')
    }
  }

  return (
    <Card title="Data & offline" icon={<HardDrive size={16} className="text-sky-500" />}>
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Everything is saved on this device, so Hub opens and works with no internet.
          {usage && ` ${usage}.`}
        </p>
        <Row
          title="Keep data safe from clean-up"
          desc={persisted ? 'On: the browser won’t clear Hub’s data when space runs low.' : 'Ask the browser not to clear Hub’s data when space runs low.'}
          control={
            persisted ? (
              <span className="text-sm font-medium text-accent-700 dark:text-accent-400">On</span>
            ) : (
              <Button size="sm" onClick={async () => setPersisted(await requestPersistentStorage())}>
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

function InstallCard() {
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone
  return (
    <Card title="Install on your devices" icon={<Download size={16} className="text-slate-500" />}>
      {standalone ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">You’re using the installed app. 🎉</p>
      ) : (
        <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
          <li>
            <b>iPhone:</b> open Hub in Safari, tap <Share size={13} className="inline" /> Share, then <b>Add to Home Screen</b>.
          </li>
          <li>
            <b>Mac:</b> in Safari choose <b>File → Add to Dock</b>, or in Chrome click the install icon in the address bar.
          </li>
        </ul>
      )}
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
