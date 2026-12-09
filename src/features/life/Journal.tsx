import { addDays, format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronLeft, ChevronRight, History, NotebookPen, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { db, getOwn } from '../../db'
import { Button, Card, Empty, IconButton, cx } from '../../components/ui'
import { fromKey, relativeDay, toKey } from '../../lib/dates'
import type { JournalEntry } from '../../types'
import { MOODS, moodOf, type Mood } from './kinds'
import { agoLabel, journalId, lastDays, onThisDay } from './logic'
import { saveJournal } from './store'

const NO_ENTRIES: JournalEntry[] = []
const PAGE = 30

function longDate(key: string, today: string): string {
  const d = fromKey(key)
  return format(d, key.slice(0, 4) === today.slice(0, 4) ? 'EEE d MMM' : 'EEE d MMM yyyy')
}

export function JournalTab({ today }: { today: string }) {
  const [date, setDate] = useState(today)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const editorRef = useRef<HTMLDivElement>(null)
  const entries = useLiveQuery(() => db.journal.orderBy('date').reverse().toArray(), []) ?? NO_ENTRIES

  const open = (d: string) => {
    setDate(d > today ? today : d)
    editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const q = query.trim().toLowerCase()
  const past = useMemo(
    () =>
      q
        ? entries.filter((e) => e.text.toLowerCase().includes(q) || (moodOf(e.mood)?.label.toLowerCase() ?? '') === q)
        : entries.filter((e) => e.date < today),
    [entries, q, today],
  )
  const memories = useMemo(() => onThisDay(entries, today), [entries, today])

  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-start">
      <div className="contents md:flex md:min-w-0 md:flex-1 md:flex-col md:gap-4">
        <div ref={editorRef} className="order-1 scroll-mt-4">
          <JournalDay date={date} today={today} onDate={setDate} />
        </div>

        <Card
          className="order-3"
          title="Past entries"
          icon={<NotebookPen size={15} className="text-slate-400" />}
          action={past.length > 0 && <span className="text-xs text-slate-400">{past.length}</span>}
        >
          <div className="relative mb-2">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
            <input
              className="field pl-9"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setLimit(PAGE)
              }}
              placeholder="Search your journal"
              aria-label="Search your journal"
            />
          </div>
          {past.length === 0 ? (
            q ? (
              <p className="py-6 text-center text-sm text-slate-400">Nothing matches “{query.trim()}”.</p>
            ) : (
              <Empty icon={<NotebookPen size={36} />} title="No past entries yet">
                Write a few lines each day; they’ll collect here.
              </Empty>
            )
          ) : (
            <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
              {past.slice(0, limit).map((e) => (
                <li key={e.id}>
                  <EntryRow entry={e} label={longDate(e.date, today)} active={e.date === date} onOpen={() => open(e.date)} />
                </li>
              ))}
            </ul>
          )}
          {past.length > limit && (
            <div className="mt-2 flex justify-center">
              <Button size="sm" variant="ghost" onClick={() => setLimit((n) => n + PAGE)}>
                Show more
              </Button>
            </div>
          )}
        </Card>
      </div>

      <aside className="order-2 flex flex-col gap-4 md:order-none md:w-[300px] md:shrink-0">
        <MoodStrip entries={entries} today={today} selected={date} onOpen={open} />
        {memories.length > 0 && (
          <Card title="On this day" icon={<History size={15} className="text-slate-400" />}>
            <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
              {memories.slice(0, 6).map((e) => (
                <li key={e.id}>
                  <EntryRow entry={e} label={agoLabel(e.date, today)} active={e.date === date} onOpen={() => open(e.date)} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </aside>
    </div>
  )
}

function EntryRow({ entry, label, active, onOpen }: { entry: JournalEntry; label: string; active: boolean; onOpen: () => void }) {
  const mood = moodOf(entry.mood)
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cx(
        'flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60',
        active && 'bg-accent-50 dark:bg-accent-500/10',
      )}
    >
      <span className="w-7 shrink-0 text-center text-xl leading-6" aria-label={mood ? mood.label : 'No mood'} role="img">
        {mood ? mood.emoji : <span className="inline-block h-2 w-2 rounded-full bg-slate-300 align-middle dark:bg-slate-600" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-700 dark:text-slate-200">{label}</span>
        {entry.text.trim() ? (
          <span className="line-clamp-2 text-sm text-slate-500 dark:text-slate-400">{entry.text.trim()}</span>
        ) : (
          <span className="text-sm text-slate-400 italic dark:text-slate-500">Mood only</span>
        )}
      </span>
    </button>
  )
}

/* ---------- One day's entry ---------- */

function JournalDay({ date, today, onDate }: { date: string; today: string; onDate: (d: string) => void }) {
  // Tagged with its date so a stale result from the previous day is never shown.
  const res = useLiveQuery(() => getOwn(db.journal, journalId(date)).then((entry) => ({ date, entry: entry ?? null })), [date])
  const isToday = date === today
  const shift = (n: number) => onDate(toKey(addDays(fromKey(date), n)))

  return (
    <section className="card p-4">
      <header className="mb-3 flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{isToday ? 'Today' : relativeDay(date, fromKey(today))}</h2>
          {isToday ? (
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{format(fromKey(date), 'EEEE d MMMM')}</p>
          ) : (
            <button
              type="button"
              onClick={() => onDate(today)}
              className="text-xs font-medium text-accent-600 hover:underline dark:text-accent-400"
            >
              Back to today
            </button>
          )}
        </div>
        <IconButton label="Previous day" onClick={() => shift(-1)}>
          <ChevronLeft size={18} />
        </IconButton>
        <input
          type="date"
          className="field w-auto max-w-[8.5rem] px-2 py-1.5"
          value={date}
          max={today}
          onChange={(e) => e.target.value && onDate(e.target.value > today ? today : e.target.value)}
          aria-label="Pick a day"
        />
        <IconButton label="Next day" onClick={() => shift(1)} disabled={date >= today} className="disabled:opacity-30">
          <ChevronRight size={18} />
        </IconButton>
      </header>
      {res && res.date === date ? (
        <DayEditor key={date} date={date} entry={res.entry} isToday={isToday} />
      ) : (
        <div className="h-64" />
      )}
    </section>
  )
}

type Status = 'idle' | 'dirty' | 'saved'

function DayEditor({ date, entry, isToday }: { date: string; entry: JournalEntry | null; isToday: boolean }) {
  const [text, setText] = useState(entry?.text ?? '')
  const [status, setStatus] = useState<Status>('idle')
  const pending = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // Take in changes made elsewhere (another device) while nothing is waiting to be saved here.
  const remote = entry?.text ?? ''
  const [seen, setSeen] = useState(remote)
  if (remote !== seen) {
    setSeen(remote)
    if (status !== 'dirty') setText(remote)
  }

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const value = pending.current
    if (value === null) return
    pending.current = null
    void saveJournal(date, { text: value }).then(() => {
      if (pending.current === null) setStatus('saved')
    })
  }, [date])

  // Save when leaving the day or the app, so nothing typed is lost.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])

  function change(v: string) {
    setText(v)
    setStatus('dirty')
    pending.current = v
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 600)
  }

  function pickMood(m: Mood) {
    flush()
    void saveJournal(date, { mood: entry?.mood === m ? null : m })
  }

  const words = text.trim() ? text.trim().split(/\s+/).length : 0

  return (
    <>
      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Mood">
        {MOODS.map((m) => {
          const on = entry?.mood === m.value
          return (
            <button
              key={m.value}
              type="button"
              aria-pressed={on}
              onClick={() => pickMood(m.value)}
              className={cx(
                'flex flex-col items-center gap-0.5 rounded-xl border py-2 transition',
                on
                  ? 'border-accent-500 bg-accent-50 dark:border-accent-400 dark:bg-accent-500/15'
                  : 'border-transparent bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800',
                entry?.mood && !on && 'opacity-55',
              )}
            >
              <span className="text-2xl leading-none" aria-hidden>
                {m.emoji}
              </span>
              <span
                className={cx(
                  'text-[11px] font-medium',
                  on ? 'text-accent-700 dark:text-accent-300' : 'text-slate-500 dark:text-slate-400',
                )}
              >
                {m.label}
              </span>
            </button>
          )
        })}
      </div>
      <textarea
        className="field mt-3 min-h-44 resize-y leading-relaxed"
        rows={7}
        value={text}
        onChange={(e) => change(e.target.value)}
        onBlur={flush}
        placeholder={isToday ? 'How was today? What happened, what are you grateful for?' : 'What happened that day?'}
        aria-label={`Journal entry for ${format(fromKey(date), 'EEEE d MMMM yyyy')}`}
      />
      <div className="mt-1.5 flex h-4 items-center justify-between text-xs text-slate-400 dark:text-slate-500">
        <span>{words > 0 ? `${words} word${words === 1 ? '' : 's'}` : ''}</span>
        <span aria-live="polite">
          {status === 'dirty' && 'Saving…'}
          {status === 'saved' && (
            <span className="inline-flex items-center gap-1">
              <Check size={12} /> Saved
            </span>
          )}
        </span>
      </div>
    </>
  )
}

/* ---------- Mood over the last 30 days ---------- */

function MoodStrip({
  entries,
  today,
  selected,
  onOpen,
}: {
  entries: JournalEntry[]
  today: string
  selected: string
  onOpen: (d: string) => void
}) {
  const days = useMemo(() => lastDays(entries, today, 30), [entries, today])
  const written = days.filter((d) => d.entry).length
  return (
    <Card
      title="Last 30 days"
      action={<span className="text-xs text-slate-400">{written === 0 ? 'No entries' : `${written} of 30 days`}</span>}
    >
      <div className="grid grid-cols-15 gap-1.5">
        {days.map(({ date, entry }) => {
          const mood = moodOf(entry?.mood)
          return (
            <button
              key={date}
              type="button"
              onClick={() => onOpen(date)}
              title={`${format(fromKey(date), 'EEE d MMM')}${mood ? ` · ${mood.label}` : entry ? ' · written' : ''}`}
              aria-label={`${format(fromKey(date), 'EEEE d MMMM')}: ${mood ? mood.label : entry ? 'no mood' : 'no entry'}`}
              className={cx(
                'aspect-square w-full rounded-full ring-offset-1 ring-offset-white transition hover:scale-110 dark:ring-offset-slate-900',
                mood ? mood.dot : entry ? 'bg-slate-400 dark:bg-slate-500' : 'bg-slate-100 dark:bg-slate-800',
                date === selected && 'ring-2 ring-accent-500',
              )}
            />
          )
        })}
      </div>
      <div className="mt-3 flex justify-between text-[11px] text-slate-400 dark:text-slate-500">
        {MOODS.map((m) => (
          <span key={m.value} className="inline-flex items-center gap-1">
            <span className={cx('h-2 w-2 rounded-full', m.dot)} />
            {m.label}
          </span>
        ))}
      </div>
    </Card>
  )
}
