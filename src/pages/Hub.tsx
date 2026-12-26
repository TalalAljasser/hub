import { useLiveQuery } from 'dexie-react-hooks'
import { CloudOff, LayoutGrid, Lock, Mic, PenLine, Search, Settings, Square as StopIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { db } from '../db'
import { formatDateFns, t, tn } from '../i18n'
import { QuickAddEvent } from '../components/events'
import { QuickAddTask } from '../components/tasks'
import { Button, Segmented, cx } from '../components/ui'
import { MusicStrip, WeatherChip } from '../features/connect/tiles'
import { AiQuickButtons, AskButton } from '../features/hub/AiCards'
import { HubCards } from '../features/hub/cards'
import { StreakChip, useHubWatchers } from '../features/hub/StreakChip'
import { todaysTasks } from '../features/hub/now'
import { EditHubSheet, TileBoundary, sizeOf, useHubLayout } from '../hubTiles'
import { eventsOn, hijriDate, todayKey } from '../lib/dates'
import { haptic } from '../lib/haptics'
import { useNow, useOnline, type Go } from '../lib/hooks'
import { connectedProviders, draftFromText, useDictation, useMailStatus } from '../lib/mail'
import { useProfile } from '../lib/profile'
import type { CalEvent, Task } from '../types'
import { IdeaComposer } from './Ideas'

const NO_TASKS: Task[] = []
const NO_EVENTS: CalEvent[] = []

function greeting(d: Date): string {
  const h = d.getHours()
  if (h < 5) return t('Good night')
  if (h < 12) return t('Good morning')
  if (h < 17) return t('Good afternoon')
  return t('Good evening')
}

/**
 * The home screen: the date and greeting, quick add, cards (Now, countdowns, AI…),
 * the grid of squares, then more cards (the day's timeline). Cards come from
 * features/hub/cards.tsx and squares from hubTiles.tsx, so both are easy to extend.
 */
export function HubPage({ go, lockEnabled, onLock, onSearch }: { go: Go; lockEnabled: boolean; onLock: () => void; onSearch: () => void }) {
  const now = useNow(15_000)
  const today = todayKey(now)
  const online = useOnline()
  const [profile] = useProfile()
  const streak = useHubWatchers(now)

  const tasks = useLiveQuery(() => db.tasks.where('done').equals(0).toArray(), []) ?? NO_TASKS
  const events = useLiveQuery(() => db.events.toArray(), []) ?? NO_EVENTS
  const [squares, layout] = useHubLayout()
  const [editing, setEditing] = useState(false)

  const dueToday = todaysTasks(tasks, today).length
  const eventsToday = eventsOn(events, today).length
  const name = profile.name.trim()
  const hijri = profile.faith === 'islam' ? hijriDate(now) : ''

  return (
    <div className="relative">
      <div aria-hidden className="hub-wash pointer-events-none absolute inset-x-0 top-0 h-96" />
      <div className="pt-safe pb-safe relative mx-auto w-full max-w-5xl px-4 md:px-8">
        <header className="pt-4 md:pt-10">
          {/* The row stays 28px tall; its 44px buttons reach a little above and below it. */}
          <div className="flex h-7 items-center justify-between gap-2">
            <p className="min-w-0 truncate text-[13px] font-semibold tracking-wide text-accent-600 uppercase dark:text-accent-400">
              <span className="sm:hidden">{formatDateFns(now, 'EEE d MMM')}</span>
              <span className="hidden sm:inline">{formatDateFns(now, 'EEEE d MMMM')}</span>
            </p>
            <div className="-me-2.5 flex shrink-0 items-center">
              {!online && <OfflineBadge />}
              <span className="me-1">
                <WeatherChip />
              </span>
              <AskButton />
              <HeaderButton label={t('Search (⌘K)')} onClick={onSearch}>
                <Search size={18} />
              </HeaderButton>
              {lockEnabled && (
                <HeaderButton label={t('Lock now')} onClick={onLock}>
                  <Lock size={18} />
                </HeaderButton>
              )}
              <HeaderButton label={t('Settings')} onClick={() => go('settings')}>
                <Settings size={18} />
              </HeaderButton>
            </div>
          </div>
          <div className="md:grid md:grid-cols-2 md:items-end md:gap-8">
            <div className="md:pb-3">
              <h1 className="text-[32px] leading-tight font-bold tracking-tight md:text-4xl">
                {greeting(now)}
                {name && <span className="text-slate-400 dark:text-slate-500">{t(', {name}', { name })}</span>}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
                <span>
                  {hijri && `${hijri} · `}
                  {summary(eventsToday, dueToday)}
                </span>
                <StreakChip streak={streak} />
              </p>
            </div>
            <Capture today={today} go={go} />
          </div>
        </header>

        <HubCards slot="top" go={go} now={now} className="mt-5 md:mt-6" />

        <div className="@container mt-3 md:mt-5">
          {/* Edit sits by the squares as well as at the bottom, so sizes and order are easy to find. */}
          <div className="mb-1 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{t('Squares')}</h2>
            <button
              type="button"
              onClick={() => {
                haptic()
                setEditing(true)
              }}
              aria-label={t('Edit squares')}
              className="-me-3 inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 active:scale-95 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <LayoutGrid size={15} /> {t('Edit')}
            </button>
          </div>
          <div className="hub-grid">
            {squares
              .filter((sq) => !layout.hidden.includes(sq.id))
              .map(({ id, Component: Sq }) => (
                <TileBoundary key={id}>
                  <Sq go={go} now={now} size={sizeOf(layout, id)} />
                </TileBoundary>
              ))}
          </div>
        </div>

        <HubCards slot="bottom" go={go} now={now} className="mt-4 md:mt-6" />

        <div className="mt-4">
          <MusicStrip />
        </div>
        <div className="flex justify-center pt-6 pb-10">
          <button
            type="button"
            onClick={() => {
              haptic()
              setEditing(true)
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 active:scale-95 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <LayoutGrid size={16} /> {t('Edit hub')}
          </button>
        </div>
        <EditHubSheet open={editing} onClose={() => setEditing(false)} />
      </div>
    </div>
  )
}

function summary(events: number, tasks: number): string {
  if (events === 0 && tasks === 0) return t('A clear day')
  return t('{events} and {tasks} today', {
    events: events === 0 ? t('No events') : tn(events, '{n} event', '{n} events'),
    tasks: tasks === 0 ? t('no tasks due') : tn(tasks, '{n} task due', '{n} tasks due'),
  })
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
    <section className="mt-5 -mb-2 md:mt-0" aria-label={t('Quick add')}>
      <div className="mb-2.5 flex items-center justify-between gap-2">
        {/* Taller buttons, so the switch is as easy to tap as the AI buttons beside it (44px in all). */}
        <div className="[&>div>button]:min-h-10">
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'task', label: t('Task') },
              { value: 'event', label: t('Event') },
              { value: 'idea', label: t('Idea') },
              { value: 'email', label: t('Email') },
            ]}
          />
        </div>
        <AiQuickButtons />
      </div>
      {mode === 'task' && <QuickAddTask placeholder={t('Add a task: “call the dentist tomorrow 10am”')} />}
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
    // `said` has the last words; letting them arrive again would type them into the emptied box.
    dictation.cancel()
    setText(said)
    setError('')
    try {
      const id = await draftFromText(said, connectedProviders(status)[0] ?? 'google')
      setText('')
      go('mail', { draft: id })
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t start the email. Try again.'))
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
          className="field w-full pe-11"
          value={shown}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('Email: “ask the landlord when the boiler will be fixed”')}
          aria-label={t('What the email should say')}
        />
        {dictation.supported && (
          <button
            type="button"
            onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}
            aria-label={dictation.listening ? t('Stop listening') : t('Talk')}
            className={cx(
              'absolute top-1/2 end-1.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full transition',
              dictation.listening ? 'animate-pulse bg-rose-500 text-white' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800',
            )}
          >
            {dictation.listening ? <StopIcon size={12} fill="currentColor" /> : <Mic size={16} />}
          </button>
        )}
      </div>
      <Button type="submit" variant="primary" disabled={!shown.trim()}>
        <PenLine size={16} /> {t('Write')}
      </Button>
      {error && <p className="w-full text-sm text-rose-600 dark:text-rose-400">{error}</p>}
    </form>
  )
}

function HeaderButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 active:scale-90 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
    >
      {children}
    </button>
  )
}

function OfflineBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
      title={t('You’re offline. Everything still works and is saved on this device.')}
    >
      <CloudOff size={12} /> {t('Offline')}
    </span>
  )
}
