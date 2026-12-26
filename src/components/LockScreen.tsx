import { Delete, Loader2, ScanFace } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { APP_NAME } from '../config'
import { formatNumber, t } from '../i18n'
import { normalizeDigits } from '../lib/digits'
import { afterWrongPin, checkBiometric, checkPin, lockMessage, readLockWait, type LockConfig, type LockWait } from '../lib/lock'
import { useProfile } from '../lib/profile'
import { biometricName, platform } from '../platform'
import { cx } from './ui'

// Wrong tries and the wait are kept across reloads, so reloading doesn't skip the wait.
const WAIT_KEY = 'hub-lock-wait'

function loadWait(): LockWait {
  try {
    return readLockWait(JSON.parse(localStorage.getItem(WAIT_KEY) ?? 'null'), Date.now())
  } catch {
    return { tries: 0, until: 0 }
  }
}

function saveWait(w: LockWait) {
  try {
    if (w.tries || w.until) localStorage.setItem(WAIT_KEY, JSON.stringify(w))
    else localStorage.removeItem(WAIT_KEY)
  } catch {
    /* storage unavailable */
  }
}

type BioState = 'idle' | 'checking' | 'failed'

export function LockScreen({ config, onUnlock }: { config: LockConfig; onUnlock: () => void }) {
  const [profile] = useProfile()
  const [pin, setPin] = useState('')
  const [wait, setWait] = useState<LockWait>(loadWait)
  const [now, setNow] = useState(() => Date.now())
  const [shake, setShake] = useState(false)
  const [checking, setChecking] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [bio, setBio] = useState<BioState>('idle')
  const len = config.pinLength ?? 4
  const blocked = wait.until > now
  const bioName = biometricName(platform.device)
  const message = bio === 'failed' && !wait.tries && !blocked ? t('{method} didn’t work. Enter your PIN.', { method: bioName }) : lockMessage(wait, now)

  // Tick while waiting, so the countdown moves and the keypad comes back on its own.
  useEffect(() => {
    if (!blocked) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [blocked])

  const unlock = useCallback(() => {
    saveWait({ tries: 0, until: 0 })
    platform.haptic('success')
    setLeaving(true)
    setTimeout(onUnlock, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200)
  }, [onUnlock])

  const tryBiometric = useCallback(
    async (quiet = false) => {
      if (!config.credentialId) return
      setBio('checking')
      const result = await checkBiometric(config.credentialId)
      if (result === 'ok') return unlock()
      // A prompt closed (or not allowed without a tap) isn't worth an error.
      setBio(result === 'failed' && !quiet ? 'failed' : 'idle')
    },
    [config.credentialId, unlock],
  )

  // Offer Face ID / Touch ID straight away; if the device wants a tap first, the button's there.
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current || !config.credentialId || document.visibilityState !== 'visible') return
    asked.current = true
    const t = setTimeout(() => void tryBiometric(true), 250)
    return () => clearTimeout(t)
  }, [config.credentialId, tryBiometric])

  async function submit(value: string) {
    setChecking(true)
    const ok = await checkPin(value, config)
    setChecking(false)
    if (ok) return unlock()
    const t = Date.now()
    const next = afterWrongPin(wait, t)
    platform.haptic('warning')
    setShake(true)
    setTimeout(() => setShake(false), 400)
    setPin('')
    setBio('idle')
    setNow(t)
    setWait(next)
    saveWait(next)
  }

  function press(d: string) {
    if (blocked || checking || leaving || pin.length >= len) return
    platform.haptic()
    const next = pin + d
    setPin(next)
    if (next.length === len) void submit(next)
  }

  function back() {
    if (checking || !pin) return
    platform.haptic()
    setPin((p) => p.slice(0, -1))
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // An Arabic keyboard types ٠-٩.
      const key = normalizeDigits(e.key)
      if (/^\d$/.test(key)) press(key)
      else if (e.key === 'Backspace') back()
      else if (e.key === 'Escape') setPin('')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const first = profile.name.trim().split(/\s+/)[0]

  return (
    <div
      className={cx(
        'pt-safe pb-safe fixed inset-0 z-[100] flex flex-col items-center justify-center bg-slate-50 px-6 transition duration-200 dark:bg-slate-950',
        leaving && 'pointer-events-none scale-[1.03] opacity-0',
      )}
      role="dialog"
      aria-modal="true"
      aria-label={t('{app} is locked', { app: APP_NAME })}
    >
      <div className="animate-panel flex flex-col items-center">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="mb-4 h-14 w-14 shrink-0 rounded-2xl shadow-md shadow-slate-900/10" />
        <h1 className="text-lg font-semibold">{first ? t('Welcome back, {name}', { name: first }) : t('{app} is locked', { app: APP_NAME })}</h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{config.credentialId ? t('Use {method} or your PIN', { method: bioName }) : t('Enter your PIN')}</p>

        {/* A PIN reads left to right, and the keypad keeps its usual layout, in Arabic too (as on a phone). */}
        <div dir="ltr" className={cx('my-7 flex h-4 items-center gap-3.5', shake && 'motion-safe:animate-[shake_0.35s]', checking && 'animate-pulse')} aria-hidden="true">
          {Array.from({ length: len }, (_, i) => (
            <span
              key={i}
              className={cx(
                'h-3.5 w-3.5 shrink-0 rounded-full border-2 transition duration-150',
                i < pin.length || checking ? 'scale-110 border-accent-600 bg-accent-600 dark:border-accent-500 dark:bg-accent-500' : 'border-slate-400 dark:border-slate-500',
              )}
            />
          ))}
        </div>
        <p className="-mt-3 mb-4 h-5 text-center text-sm font-medium text-rose-600 dark:text-rose-400" role="status" aria-live="polite">
          {message}
        </p>

        <div dir="ltr" className="grid grid-cols-3 gap-x-6 gap-y-4">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <Key key={d} onClick={() => press(d)} disabled={blocked || checking}>
              {formatNumber(Number(d))}
            </Key>
          ))}
          {config.credentialId ? (
            <Key onClick={() => void tryBiometric()} label={t('Unlock with {method}', { method: bioName })} plain disabled={bio === 'checking' || leaving}>
              {bio === 'checking' ? <Loader2 size={24} className="animate-spin" /> : <ScanFace size={28} />}
            </Key>
          ) : (
            <span />
          )}
          <Key onClick={() => press('0')} disabled={blocked || checking}>
            {formatNumber(0)}
          </Key>
          <Key onClick={back} label={t('Delete')} plain disabled={!pin || checking}>
            <Delete size={24} />
          </Key>
        </div>

        <p className="mt-8 h-5 text-xs text-slate-400">{blocked ? t('The keypad comes back when the wait is over.') : ''}</p>
      </div>
      <style>{`@keyframes shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-10px)}40%{transform:translateX(8px)}60%{transform:translateX(-6px)}80%{transform:translateX(4px)}}`}</style>
    </div>
  )
}

function Key({ children, onClick, label, disabled, plain }: { children: ReactNode; onClick: () => void; label?: string; disabled?: boolean; plain?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'flex h-[72px] w-[72px] items-center justify-center rounded-full text-[28px] font-medium tabular-nums transition duration-100 select-none active:scale-90 disabled:opacity-35 disabled:active:scale-100',
        plain
          ? 'text-slate-600 active:bg-slate-200/70 dark:text-slate-300 dark:active:bg-slate-800'
          : 'bg-white text-slate-800 shadow-sm active:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:active:bg-slate-700',
      )}
    >
      {children}
    </button>
  )
}
