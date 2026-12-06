import {
  Activity,
  BookOpen,
  CalendarDays,
  Download,
  HardDrive,
  LocateFixed,
  Lock,
  Mail,
  Monitor,
  Moon,
  Music,
  ScanFace,
  Share,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { db, exportBackup, importBackup, requestPersistentStorage } from '../db'
import { Button, Card, Field, PageHeader, Segmented, Sheet, Toggle } from '../components/ui'
import { formatClock } from '../lib/dates'
import { useSetting, type Theme } from '../lib/hooks'
import {
  DEFAULT_LOCK,
  biometricsAvailable,
  canUseCrypto,
  hashPin,
  newSalt,
  registerBiometric,
  type LockConfig,
} from '../lib/lock'
import { DEFAULT_PRAYER, METHODS, prayerTimesFor, type MethodKey, type PrayerSettings } from '../lib/prayer'

export function SettingsPage({ theme, setTheme }: { theme: Theme; setTheme: (t: Theme) => void }) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-4">
        <Card title="Appearance" icon={<Sun size={16} className="text-amber-500" />}>
          <Segmented
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'system', label: <span className="flex items-center gap-1.5"><Monitor size={14} /> Auto</span> },
              { value: 'light', label: <span className="flex items-center gap-1.5"><Sun size={14} /> Light</span> },
              { value: 'dark', label: <span className="flex items-center gap-1.5"><Moon size={14} /> Dark</span> },
            ]}
          />
        </Card>
        <PrayerSettingsCard />
        <LockSettingsCard />
        <DataCard />
        <ConnectionsCard />
        <InstallCard />
      </div>
    </div>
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
        <Field label="Place name (shown on Today)">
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
          {msg && <p className="text-sm text-teal-700 dark:text-teal-400">{msg}</p>}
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
              <span className="text-sm font-medium text-teal-700 dark:text-teal-400">On</span>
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
              if (confirm('Erase all tasks, events, ideas and settings on this device? This can’t be undone. Export a backup first if you want to keep them.')) {
                await Promise.all([db.tasks.clear(), db.lists.clear(), db.events.clear(), db.ideas.clear(), db.kv.clear()])
                setMsg('Everything on this device was erased.')
              }
            }}
          >
            <Trash2 size={14} /> Erase everything
          </Button>
        </div>
        {msg && <p className="text-sm text-teal-700 dark:text-teal-400">{msg}</p>}
      </div>
    </Card>
  )
}

/* ---------- Coming next ---------- */

function ConnectionsCard() {
  const items: [ReactNode, string, string][] = [
    [<BookOpen key="i" size={16} />, 'Moodle', 'Assignments and due dates become tasks; grades and announcements.'],
    [<Mail key="i" size={16} />, 'Outlook (school) & Gmail', 'One inbox, email-to-task, offline outbox.'],
    [<CalendarDays key="i" size={16} />, 'Google & Outlook calendars', 'Your existing calendars, two-way.'],
    [<Activity key="i" size={16} />, 'Whoop', 'Recovery, sleep and strain on Today.'],
    [<Music key="i" size={16} />, 'YouTube Music', 'Playlist buttons for study, gym and focus.'],
  ]
  return (
    <Card title="Connections" icon={<Share size={16} className="text-teal-500" />}>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {items.map(([icon, name, desc]) => (
          <li key={name} className="flex items-center gap-3 py-2.5">
            <span className="text-slate-400">{icon}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{desc}</p>
            </div>
            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              Next version
            </span>
          </li>
        ))}
      </ul>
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
      <p className="mt-3 text-xs text-slate-400">Hub v0.1.0 · works offline</p>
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
