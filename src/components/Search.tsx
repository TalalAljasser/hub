import { useLiveQuery } from 'dexie-react-hooks'
import {
  BookOpen,
  CalendarDays,
  CreditCard,
  FileClock,
  GraduationCap,
  HeartPulse,
  Lightbulb,
  ListChecks,
  ListTodo,
  Plus,
  Receipt,
  Search as SearchIcon,
  User,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { db } from '../db'
import { relativeDay } from '../lib/dates'
import type { Go, Route } from '../lib/hooks'
import { SECTIONS } from '../sections'
import { addTaskFromText } from '../store'
import { cx } from './ui'

interface Result {
  key: string
  icon: LucideIcon
  title: string
  sub?: string
  route: Route
  params?: Record<string, string>
}

const MAX = 40

/** Words that jump straight to a part of Hub. */
const SHORTCUTS: { words: string; title: string; route: Route; params?: Record<string, string> }[] = [
  { words: 'prayer times salah fajr dhuhr asr maghrib isha', title: 'Prayer times', route: 'prayer', params: { tab: 'prayer' } },
  { words: 'qibla compass kaaba direction', title: 'Qibla', route: 'prayer', params: { tab: 'qibla' } },
  { words: 'dhikr adhkar azkar tasbih morning evening', title: 'Adhkar & tasbih', route: 'prayer', params: { tab: 'dhikr' } },
  { words: 'quran khatma pages', title: 'Quran', route: 'prayer', params: { tab: 'quran' } },
  { words: 'fasting ramadan suhoor iftar qada', title: 'Fasting', route: 'prayer', params: { tab: 'fasting' } },
  { words: 'timetable classes courses schedule', title: 'Timetable', route: 'school', params: { tab: 'timetable' } },
  { words: 'exams midterm final', title: 'Exams', route: 'school', params: { tab: 'exams' } },
  { words: 'grades gpa marks', title: 'Grades & GPA', route: 'school', params: { tab: 'grades' } },
  { words: 'study focus timer pomodoro', title: 'Study timer', route: 'school', params: { tab: 'study' } },
  { words: 'habits water streak', title: 'Habits', route: 'health', params: { tab: 'habits' } },
  { words: 'workout gym sets reps split', title: 'Workouts', route: 'health', params: { tab: 'workouts' } },
  { words: 'whoop recovery sleep strain bedtime', title: 'Whoop', route: 'health', params: { tab: 'whoop' } },
  { words: 'spending expenses money', title: 'Spending', route: 'money', params: { tab: 'spending' } },
  { words: 'budget', title: 'Budget', route: 'money', params: { tab: 'budget' } },
  { words: 'subscriptions netflix spotify renewals', title: 'Subscriptions', route: 'money', params: { tab: 'subscriptions' } },
  { words: 'import revolut bank csv statement', title: 'Import a bank statement', route: 'money', params: { tab: 'import' } },
  { words: 'journal diary mood', title: 'Journal', route: 'life', params: { tab: 'journal' } },
  { words: 'lists grocery shopping packing watch read', title: 'Lists', route: 'life', params: { tab: 'lists' } },
  { words: 'people birthdays gifts friends family', title: 'People & birthdays', route: 'life', params: { tab: 'people' } },
  { words: 'renewals passport id licence license insurance car service expiry', title: 'Renewals', route: 'life', params: { tab: 'renewals' } },
  { words: 'reminders notifications morning summary', title: 'Reminder settings', route: 'settings' },
  { words: 'siri shortcut voice capture', title: 'Siri setup', route: 'settings' },
  { words: 'moodle outlook google calendar link ics', title: 'Calendar links', route: 'settings' },
  { words: 'music youtube playlist', title: 'Music playlists', route: 'settings', params: { focus: 'music' } },
  { words: 'theme colours colors dark light lock pin face id backup', title: 'Settings', route: 'settings' },
]

function matches(q: string, ...fields: (string | undefined)[]): boolean {
  return fields.some((f) => f && f.toLowerCase().includes(q))
}

/** Everything searchable, loaded while the search is open. */
function useEverything(open: boolean) {
  return useLiveQuery(async () => {
    if (!open) return null
    const [tasks, events, ideas, courses, exams, people, journal, checklists, items, subs, expiries, expenses, habits] = await Promise.all([
      db.tasks.toArray(),
      db.events.toArray(),
      db.ideas.toArray(),
      db.courses.toArray(),
      db.exams.toArray(),
      db.people.toArray(),
      db.journal.toArray(),
      db.checklists.toArray(),
      db.checklistItems.toArray(),
      db.subscriptions.toArray(),
      db.expiries.toArray(),
      db.expenses.orderBy('date').reverse().limit(2000).toArray(),
      db.habits.toArray(),
    ])
    return { tasks, events, ideas, courses, exams, people, journal, checklists, items, subs, expiries, expenses, habits }
  }, [open])
}

function search(all: NonNullable<ReturnType<typeof useEverything>>, raw: string): Result[] {
  const q = raw.trim().toLowerCase()
  if (!q) return []
  const out: Result[] = []
  const push = (r: Result) => out.length < MAX * 2 && out.push(r)

  for (const s of SECTIONS) if (matches(q, s.title, s.label)) push({ key: `s-${s.route}`, icon: s.icon, title: s.title, sub: 'Open section', route: s.route })
  const section = new Map(SECTIONS.map((s) => [s.route, s]))
  for (const c of SHORTCUTS)
    if (c.words.split(' ').some((w) => w.startsWith(q)) || c.title.toLowerCase().includes(q)) {
      const s = section.get(c.route as Exclude<Route, 'home'>)!
      push({ key: `go-${c.title}`, icon: s.icon, title: c.title, sub: s.title, route: c.route, params: c.params })
    }
  for (const t of all.tasks)
    if (matches(q, t.title, t.notes))
      push({ key: `t-${t.id}`, icon: ListChecks, title: t.title, sub: [t.done ? 'Done' : 'Task', t.due && relativeDay(t.due)].filter(Boolean).join(' · '), route: 'tasks' })
  for (const e of all.events)
    if (matches(q, e.title, e.location, e.notes))
      push({ key: `e-${e.id}`, icon: CalendarDays, title: e.title, sub: [relativeDay(e.date), e.location].filter(Boolean).join(' · '), route: 'calendar', params: { d: e.date } })
  for (const c of all.courses)
    if (matches(q, c.name, c.code, c.teacher, c.room)) push({ key: `c-${c.id}`, icon: GraduationCap, title: c.name, sub: c.code ?? 'Course', route: 'school' })
  for (const x of all.exams)
    if (matches(q, x.title, x.room, x.notes)) push({ key: `x-${x.id}`, icon: GraduationCap, title: x.title, sub: `Exam · ${relativeDay(x.date)}`, route: 'school', params: { tab: 'exams' } })
  for (const p of all.people)
    if (matches(q, p.name, p.giftIdeas, p.notes)) push({ key: `p-${p.id}`, icon: User, title: p.name, sub: 'Person', route: 'life', params: { tab: 'people' } })
  for (const l of all.checklists) if (matches(q, l.name)) push({ key: `l-${l.id}`, icon: ListTodo, title: l.name, sub: 'List', route: 'life', params: { tab: 'lists' } })
  const listName = new Map(all.checklists.map((l) => [l.id, l.name]))
  for (const i of all.items)
    if (matches(q, i.text)) push({ key: `i-${i.id}`, icon: ListTodo, title: i.text, sub: `In ${listName.get(i.listId) ?? 'a list'}`, route: 'life', params: { tab: 'lists' } })
  for (const s of all.subs) if (matches(q, s.name)) push({ key: `sub-${s.id}`, icon: CreditCard, title: s.name, sub: 'Subscription', route: 'money', params: { tab: 'subscriptions' } })
  for (const x of all.expiries)
    if (matches(q, x.name, x.notes)) push({ key: `ex-${x.id}`, icon: FileClock, title: x.name, sub: `Expires ${relativeDay(x.date)}`, route: 'life', params: { tab: 'renewals' } })
  for (const h of all.habits) if (matches(q, h.name)) push({ key: `h-${h.id}`, icon: HeartPulse, title: h.name, sub: 'Habit', route: 'health', params: { tab: 'habits' } })
  for (const i of all.ideas) if (matches(q, i.text)) push({ key: `idea-${i.id}`, icon: Lightbulb, title: i.text.split('\n')[0].slice(0, 90), sub: 'Idea', route: 'ideas' })
  for (const j of all.journal)
    if (matches(q, j.text)) push({ key: `j-${j.id}`, icon: BookOpen, title: j.text.split('\n')[0].slice(0, 90) || 'Journal', sub: `Journal · ${relativeDay(j.date)}`, route: 'life', params: { tab: 'journal' } })
  for (const x of all.expenses)
    if (matches(q, x.note, x.category)) push({ key: `m-${x.id}`, icon: Receipt, title: x.note || x.category, sub: `${x.amount} ${x.currency} · ${relativeDay(x.date)}`, route: 'money' })

  // Titles that start with the query first.
  return out
    .map((r, i) => ({ r, rank: (r.title.toLowerCase().startsWith(q) ? 0 : 1) * 10_000 + i }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX)
    .map((x) => x.r)
}

/** Search everything (⌘K / Ctrl+K, or the magnifier on the hub). */
export function SearchOverlay({ open, onClose, go }: { open: boolean; onClose: () => void; go: Go }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const all = useEverything(open)
  const results = useMemo(() => (all ? search(all, q) : []), [all, q])
  const canAdd = q.trim().length > 1
  const count = results.length + (canAdd ? 1 : 0)

  useEffect(() => {
    if (!open) return
    setQ('')
    setSel(0)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  useEffect(() => setSel(0), [q])

  if (!open) return null

  const choose = async (i: number) => {
    if (i < results.length) {
      const r = results[i]
      onClose()
      go(r.route, r.params)
    } else if (canAdd) {
      await addTaskFromText(q)
      onClose()
      go('tasks')
    }
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel((s) => Math.min(s + 1, count - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel((s) => Math.max(s - 1, 0))
    } else if (e.key === 'Enter' && count > 0) {
      e.preventDefault()
      void choose(sel)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-center md:items-start md:pt-[12vh]" role="dialog" aria-modal="true" aria-label="Search">
      <div className="animate-fade absolute inset-0 bg-slate-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="animate-sheet pt-safe relative flex h-full w-full flex-col bg-white shadow-2xl md:h-auto md:max-h-[70vh] md:max-w-xl md:rounded-2xl dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 dark:border-slate-800">
          <SearchIcon size={18} className="shrink-0 text-slate-400" />
          <input
            ref={input}
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Search tasks, events, people, notes…"
            aria-label="Search"
            enterKeyHint="go"
            className="min-w-0 flex-1 bg-transparent py-4 text-[17px] outline-none placeholder:text-slate-400"
          />
          <button onClick={onClose} className="shrink-0 rounded-lg px-2 py-1 text-sm font-medium text-accent-600 dark:text-accent-400">
            Cancel
          </button>
        </div>
        <ul className="flex-1 overflow-y-auto p-2" role="listbox" aria-label="Results">
          {results.map((r, i) => {
            const Icon = r.icon
            return (
              <li key={r.key} role="option" aria-selected={i === sel}>
                <button
                  onClick={() => void choose(i)}
                  onMouseMove={() => setSel(i)}
                  className={cx('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left', i === sel && 'bg-slate-100 dark:bg-slate-800')}
                >
                  <Icon size={18} className="shrink-0 text-slate-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{r.title}</span>
                    {r.sub && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{r.sub}</span>}
                  </span>
                </button>
              </li>
            )
          })}
          {canAdd && (
            <li role="option" aria-selected={sel === results.length}>
              <button
                onClick={() => void choose(results.length)}
                onMouseMove={() => setSel(results.length)}
                className={cx(
                  'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-accent-700 dark:text-accent-300',
                  sel === results.length && 'bg-slate-100 dark:bg-slate-800',
                )}
              >
                <Plus size={18} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">Add task “{q.trim()}”</span>
              </button>
            </li>
          )}
          {q.trim() && results.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-500">Nothing found.</li>}
          {!q.trim() && <li className="px-3 py-6 text-center text-sm text-slate-500">Type to search everything in Hub.</li>}
        </ul>
      </div>
    </div>
  )
}
