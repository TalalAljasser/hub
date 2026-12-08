import { format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { CloudOff, LayoutGrid, Lock, Mic, PenLine, Search, Settings, Square as StopIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { db } from '../db'
import { QuickAddEvent } from '../components/events'
import { QuickAddTask } from '../components/tasks'
import { Button, Segmented, cx } from '../components/ui'
import { MusicStrip, WeatherChip } from '../features/connect/tiles'
import { EditHubSheet, TileBoundary, useHubLayout } from '../hubTiles'
import { eventsOn, hijriDate, todayKey } from '../lib/dates'
import { useNow, useOnline, type Go } from '../lib/hooks'
import { connectedProviders, draftFromText, useDictation, useMailStatus } from '../lib/mail'
import type { CalEvent, Task } from '../types'
import { IdeaComposer } from './Ideas'

const NO_TASKS: Task[] = []
const NO_EVENTS: CalEvent[] = []

function greeting(d: Date): string {
  const h = d.getHours()
  if (h < 5) return 'Good night'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

export function HubPage({ go, lockEnabled, onLock, onSearch }: { go: Go; lockEnabled: boolean; onLock: () => void; onSearch: () => void }) {
  const now = useNow(15_000)
  const today = todayKey(now)
  const online = useOnline()

  const tasks = useLiveQuery(() => db.tasks.where('done').equals(0).toArray(), []) ?? NO_TASKS
  const events = useLiveQuery(() => db.events.toArray(), []) ?? NO_EVENTS
  const [squares, layout] = useHubLayout()
  const [editing, setEditing] = useState(false)

  const dueToday = tasks.filter((t) => t.due && t.due <= today).length
  const eventsToday = eventsOn(events, today).length

  return (
    <div className="pt-safe pb-safe mx-auto w-full max-w-5xl px-4 md:px-8">
      <header className="pt-4 md:pt-10">
        <div className="flex h-7 items-center justify-between">
          <p className="text-[13px] font-semibold tracking-wide text-accent-600 uppercase dark:text-accent-400">
            {format(now, 'EEEE d MMMM')}
          </p>
          <div className="-mr-2 flex items-center gap-1">
            {!online && <OfflineBadge />}
            <span className="mr-1">
              <WeatherChip />
            </span>
            <HeaderButton label="Search (⌘K)" onClick={onSearch}>
              <Search size={18} />
            </HeaderButton>
            {lockEnabled && (
              <HeaderButton label="Lock now" onClick={onLock}>
                <Lock size={18} />
              </HeaderButton>
            )}
            <HeaderButton label="Settings" onClick={() => go('settings')}>
              <Settings size={18} />
            </HeaderButton>
          </div>
        </div>
        <div className="md:grid md:grid-cols-2 md:items-end md:gap-8">
          <div className="md:pb-3">
            <h1 className="text-[32px] leading-tight font-bold tracking-tight md:text-4xl">{greeting(now)}</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {hijriDate(now)} · {summary(eventsToday, dueToday)}
            </p>
          </div>
          <Capture today={today} go={go} />
        </div>
      </header>

      <div className="mt-4 grid grid-cols-2 gap-3 md:mt-6 md:grid-cols-4 md:gap-4">
        {squares
          .filter((sq) => !layout.hidden.includes(sq.id))
          .map(({ id, Component: Sq }) => (
            <TileBoundary key={id}>
              <Sq go={go} now={now} />
            </TileBoundary>
          ))}
      </div>
      <div className="mt-4">
        <MusicStrip />
      </div>
      <div className="flex justify-center pt-6 pb-10">
        <button
          onClick={() => setEditing(true)}
          className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <LayoutGrid size={16} /> Edit hub
        </button>
      </div>
      <EditHubSheet open={editing} onClose={() => setEditing(false)} />
    </div>
  )
}

function summary(events: number, tasks: number): string {
  if (events === 0 && tasks === 0) return 'A clear day'
  const e = events === 0 ? 'no events' : `${events} event${events > 1 ? 's' : ''}`
  const t = tasks === 0 ? 'no tasks due' : `${tasks} task${tasks > 1 ? 's' : ''} due`
  return `${e[0].toUpperCase()}${e.slice(1)} and ${t} today`
}

/* ---------- Quick capture ---------- */

type Mode = 'task' | 'event' | 'idea' | 'email'

function Capture({ today, go }: { today: string; go: Go }) {
  const [mode, setModeState] = useState<Mode>(() => (localStorage.getItem('hub-capture') as Mode) || 'task')
  const setMode = (m: Mode) => {
    localStorage.setItem('hub-capture', m)
    setModeState(m)
  }
  return (
    <section className="mt-5 -mb-2 md:mt-0" aria-label="Quick add">
      <div className="mb-2.5">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'task', label: 'Task' },
            { value: 'event', label: 'Event' },
            { value: 'idea', label: 'Idea' },
            { value: 'email', label: 'Email' },
          ]}
        />
      </div>
      {mode === 'task' && <QuickAddTask placeholder="Add a task: “essay due fri 5pm #school”" />}
      {mode === 'event' && <QuickAddEvent date={today} />}
      {mode === 'idea' && <IdeaComposer compact />}
      {mode === 'email' && <QuickEmail go={go} />}
    </section>
  )
}

/** Say or type what the email should say; it opens as a draft for Claude to write up. */
function QuickEmail({ go }: { go: Go }) {
  const [text, setText] = useState('')
  const { status } = useMailStatus()
  const [error, setError] = useState('')
  const dictation = useDictation((t) => setText((cur) => (cur ? `${cur.replace(/\s+$/, '')} ${t}` : t)))
  // While talking, the words still being recognised count too, so the last phrase isn't lost.
  const shown = dictation.listening && dictation.interim ? `${text} ${dictation.interim}`.trim() : text
  async function start() {
    const said = shown
    dictation.stop()
    setError('')
    try {
      const id = await draftFromText(said, connectedProviders(status)[0] ?? 'google')
      setText('')
      go('mail', { draft: id })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t start the email. Try again.')
    }
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (shown.trim()) void start()
      }}
    >
      <div className="relative min-w-0 flex-1">
        <input
          className="field w-full pr-11"
          value={shown}
          onChange={(e) => setText(e.target.value)}
          placeholder="Email: “tell dr smith I’ll miss tuesday, I’m ill”"
          aria-label="What the email should say"
        />
        {dictation.supported && (
          <button
            type="button"
            onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}
            aria-label={dictation.listening ? 'Stop listening' : 'Talk'}
            className={cx(
              'absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full transition',
              dictation.listening ? 'animate-pulse bg-rose-500 text-white' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800',
            )}
          >
            {dictation.listening ? <StopIcon size={12} fill="currentColor" /> : <Mic size={16} />}
          </button>
        )}
      </div>
      <Button type="submit" variant="primary" disabled={!shown.trim()}>
        <PenLine size={16} /> Write
      </Button>
      {error && <p className="w-full text-sm text-rose-600 dark:text-rose-400">{error}</p>}
    </form>
  )
}

function HeaderButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
    >
      {children}
    </button>
  )
}

function OfflineBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
      title="You’re offline. Everything still works and is saved on this device."
    >
      <CloudOff size={12} /> Offline
    </span>
  )
}
