import { Delete, ScanFace } from 'lucide-react'
import { useEffect, useState } from 'react'
import { checkPin, verifyBiometric, type LockConfig } from '../lib/lock'
import { cx } from './ui'

const MAX_TRIES = 5
const COOLDOWN_MS = 30_000

// Wrong tries and the wait are kept across reloads, so reloading doesn't skip the wait.
const WAIT_KEY = 'hub-lock-wait'

function readWait(): { tries: number; until: number } {
  try {
    const v = JSON.parse(localStorage.getItem(WAIT_KEY) ?? 'null') as { tries?: number; until?: number } | null
    return { tries: Number(v?.tries) || 0, until: Math.min(Number(v?.until) || 0, Date.now() + COOLDOWN_MS) }
  } catch {
    return { tries: 0, until: 0 }
  }
}

function writeWait(tries: number, until: number) {
  try {
    if (tries || until) localStorage.setItem(WAIT_KEY, JSON.stringify({ tries, until }))
    else localStorage.removeItem(WAIT_KEY)
  } catch {
    /* storage unavailable */
  }
}

export function LockScreen({ config, onUnlock }: { config: LockConfig; onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [shake, setShake] = useState(false)
  const [tries, setTries] = useState(() => readWait().tries)
  const [blockedUntil, setBlockedUntil] = useState(() => readWait().until)
  const [now, setNow] = useState(Date.now())
  const len = config.pinLength ?? 4
  const blocked = blockedUntil > now

  useEffect(() => {
    if (!blocked) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [blocked])

  async function tryBiometric() {
    if (!config.credentialId) return
    setError('')
    if (await verifyBiometric(config.credentialId)) {
      writeWait(0, 0)
      onUnlock()
    } else setError('Face ID / Touch ID didn’t work. Use your PIN.')
  }

  async function submit(value: string) {
    if (await checkPin(value, config)) {
      writeWait(0, 0)
      onUnlock()
      return
    }
    const t = tries + 1
    setShake(true)
    setTimeout(() => setShake(false), 400)
    setPin('')
    if (t >= MAX_TRIES) {
      const until = Date.now() + COOLDOWN_MS
      setBlockedUntil(until)
      setNow(Date.now())
      setTries(0)
      writeWait(0, until)
      setError('Too many tries. Wait 30 seconds.')
    } else {
      setTries(t)
      writeWait(t, 0)
      setError('Wrong PIN')
    }
  }

  function press(d: string) {
    if (blocked || pin.length >= len) return
    const next = pin + d
    setPin(next)
    setError('')
    if (next.length === len) void submit(next)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="pt-safe pb-safe fixed inset-0 z-[100] flex flex-col items-center justify-center bg-slate-50 px-6 dark:bg-slate-950">
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="mb-4 h-14 w-14 rounded-2xl" />
      <h1 className="text-lg font-semibold">Hub is locked</h1>
      <p className="mt-1 h-5 text-sm text-rose-500">
        {blocked ? `Try again in ${Math.ceil((blockedUntil - now) / 1000)}s` : error}
      </p>

      <div className={cx('my-6 flex gap-3', shake && 'animate-[shake_0.35s]')}>
        {Array.from({ length: len }, (_, i) => (
          <span
            key={i}
            className={cx(
              'h-3.5 w-3.5 rounded-full border-2 border-slate-400 transition dark:border-slate-500',
              i < pin.length && 'border-accent-600 bg-accent-600 dark:border-accent-500 dark:bg-accent-500',
            )}
          />
        ))}
      </div>

      <div className="grid grid-cols-3 gap-4">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <Key key={d} onClick={() => press(d)} disabled={blocked}>
            {d}
          </Key>
        ))}
        {config.credentialId ? (
          <Key onClick={tryBiometric} label="Unlock with Face ID or Touch ID">
            <ScanFace size={26} />
          </Key>
        ) : (
          <span />
        )}
        <Key onClick={() => press('0')} disabled={blocked}>
          0
        </Key>
        <Key onClick={() => setPin((p) => p.slice(0, -1))} label="Delete">
          <Delete size={22} />
        </Key>
      </div>

      {config.credentialId && (
        <button onClick={tryBiometric} className="mt-8 text-sm font-medium text-accent-700 dark:text-accent-400">
          Use Face ID / Touch ID
        </button>
      )}
      <style>{`@keyframes shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}`}</style>
    </div>
  )
}

function Key({
  children,
  onClick,
  label,
  disabled,
}: {
  children: React.ReactNode
  onClick: () => void
  label?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-2xl font-medium text-slate-800 shadow-sm transition active:scale-95 active:bg-slate-200 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-100 dark:active:bg-slate-700"
    >
      {children}
    </button>
  )
}
