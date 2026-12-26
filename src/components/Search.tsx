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
import { useMoneyPrefs } from '../features/money/hooks'
import { parseCommand } from '../features/hub/commands'
import { bestMatches, matches } from '../features/hub/match'
import { commandRows } from '../features/hub/runCommand'
import { openSheet } from '../features/hub/sheetStore'
import { useEnabledSections, useFeatures } from '../features/profile/hooks'
import type { SectionRoute } from '../features/profile/sections'
import { AI_CONFIGURED } from '../lib/ai'
import { haptic } from '../lib/haptics'
import { APP_NAME } from '../config'
import { db } from '../db'
import { formatNumber, msg, t } from '../i18n'
import { relativeDay } from '../lib/dates'
import { fold } from '../lib/fold'
import type { Go, Route } from '../lib/hooks'
import { SECTIONS } from '../sections'
import { addTaskFromText } from '../store'
import { toast } from './Toast'
import { cx, useModal, usePresence, useScrollLock } from './ui'

interface Result {
  key: string
  icon: LucideIcon
  title: string
  sub?: string
  route: Route
  params?: Record<string, string>
}

const MAX = 40

/** Things only some people have: Whoop, Apple Health, London's TfL. */
type Needs = 'whoop' | 'appleHealth' | 'london'

/**
 * Words that jump straight to a part of Hub (tab ids as each page reads them). The words
 * stay English; the title is shown (and found) in the app's language and in English.
 */
const SHORTCUTS: { words: string; title: string; route: Route; params?: Record<string, string>; needs?: Needs }[] = [
  { words: 'upcoming later week', title: msg('Upcoming tasks'), route: 'tasks', params: { tab: 'upcoming' } },
  { words: 'board kanban doing columns', title: msg('Task board'), route: 'tasks', params: { tab: 'board' } },
  { words: 'projects project github links', title: msg('Projects'), route: 'tasks', params: { tab: 'projects' } },
  { words: 'goals goal targets progress', title: msg('Goals'), route: 'tasks', params: { tab: 'goals' } },
  { words: 'prayer times salah fajr dhuhr asr maghrib isha log qada missed', title: msg('Prayer times & log'), route: 'prayer', params: { tab: 'prayer' } },
  { words: 'quran khatma pages surah ayah reader recitation bookmarks', title: msg('Quran'), route: 'prayer', params: { tab: 'quran' } },
  { words: 'dhikr adhkar azkar tasbih morning evening', title: msg('Adhkar & tasbih'), route: 'prayer', params: { tab: 'dhikr' } },
  { words: 'fasting ramadan suhoor iftar qada', title: msg('Fasting'), route: 'prayer', params: { tab: 'fasting' } },
  { words: 'islamic calendar hijri eid ramadan sunnah dates', title: msg('Islamic calendar'), route: 'prayer', params: { tab: 'calendar' } },
  { words: 'zakat nisab gold silver charity', title: msg('Zakat'), route: 'prayer', params: { tab: 'zakat' } },
  { words: 'qibla compass kaaba direction', title: msg('Qibla'), route: 'prayer', params: { tab: 'qibla' } },
  { words: 'mosques mosque masjid jumuah nearby', title: msg('Mosques nearby'), route: 'prayer', params: { tab: 'mosques' } },
  { words: 'timetable classes courses schedule', title: msg('Timetable'), route: 'school', params: { tab: 'timetable' } },
  { words: 'exams midterm final revision', title: msg('Exams'), route: 'school', params: { tab: 'exams' } },
  { words: 'grades gpa marks', title: msg('Grades & GPA'), route: 'school', params: { tab: 'grades' } },
  { words: 'study focus timer pomodoro', title: msg('Study timer'), route: 'school', params: { tab: 'study' } },
  { words: 'applications apply university college ucas common app jobs internships scholarships offers deadlines', title: msg('Applications'), route: 'school', params: { tab: 'applications' } },
  { words: 'health today coach bedtime sleep wind', title: msg('Health today'), route: 'health', params: { tab: 'today' } },
  { words: 'habits streak', title: msg('Habits'), route: 'health', params: { tab: 'habits' } },
  { words: 'food meals calories protein water drink', title: msg('Food & water'), route: 'health', params: { tab: 'food' } },
  { words: 'workout gym sets reps split records plates rest', title: msg('Workouts'), route: 'health', params: { tab: 'workouts' } },
  { words: 'body steps weight apple health', title: msg('Body'), route: 'health', params: { tab: 'body' }, needs: 'appleHealth' },
  { words: 'whoop recovery sleep strain hrv', title: 'Whoop', route: 'health', params: { tab: 'whoop' }, needs: 'whoop' },
  { words: 'spending expenses money safe', title: msg('Spending'), route: 'money', params: { tab: 'spending' } },
  { words: 'report monthly summary', title: msg('Monthly reports'), route: 'money', params: { tab: 'spending' } },
  { words: 'budget', title: msg('Budget'), route: 'money', params: { tab: 'budget' } },
  { words: 'savings save goal pot', title: msg('Savings'), route: 'money', params: { tab: 'savings' } },
  { words: 'ious owe owed lent borrowed split debt', title: msg('IOUs'), route: 'money', params: { tab: 'ious' } },
  { words: 'subscriptions netflix spotify renewals', title: msg('Subscriptions'), route: 'money', params: { tab: 'subscriptions' } },
  { words: 'import bank csv statement apple pay revolut', title: msg('Import a bank statement'), route: 'money', params: { tab: 'import' } },
  { words: 'journal diary mood', title: msg('Journal'), route: 'life', params: { tab: 'journal' } },
  { words: 'people birthdays gifts friends family keep in touch', title: msg('People & birthdays'), route: 'life', params: { tab: 'people' } },
  { words: 'lists grocery shopping packing', title: msg('Lists'), route: 'life', params: { tab: 'lists' } },
  { words: 'trips travel flights holiday packing', title: msg('Trips'), route: 'life', params: { tab: 'trips' } },
  { words: 'getting around tfl tube bus train arrivals transit', title: msg('Getting around'), route: 'life', params: { tab: 'transit' }, needs: 'london' },
  { words: 'watch read films movies tv shows books podcasts', title: msg('Watch & read'), route: 'life', params: { tab: 'media' } },
  { words: 'parcels deliveries tracking packages', title: msg('Parcels'), route: 'life', params: { tab: 'parcels' } },
  { words: 'renewals passport id licence license insurance car service expiry', title: msg('Renewals'), route: 'life', params: { tab: 'renewals' } },
  { words: 'vault secret private encrypted documents', title: msg('Vault'), route: 'life', params: { tab: 'vault' } },
  { words: 'insights patterns trends', title: msg('Insights'), route: 'life', params: { tab: 'insights' } },
  // Settings: ?tab= opens a page, ?focus= the page holding that card (ids in pages/settingsPages.ts).
  { words: 'profile name currency home you', title: msg('Your name and currency'), route: 'settings', params: { focus: 'you' } },
  { words: 'profile faith school sections whats in hub', title: msg('What’s in {app}'), route: 'settings', params: { focus: 'profile' } },
  { words: 'location city place country', title: msg('Location'), route: 'settings', params: { focus: 'location' } },
  { words: 'theme colours colors dark light appearance palette', title: msg('Appearance'), route: 'settings', params: { tab: 'appearance' } },
  { words: 'haptics celebrations feel keyboard', title: msg('Feel'), route: 'settings', params: { focus: 'feel' } },
  { words: 'edit hub tiles squares layout', title: msg('Edit hub'), route: 'settings', params: { focus: 'edit-hub' } },
  { words: 'reminders notifications morning summary push', title: msg('Reminder settings'), route: 'settings', params: { focus: 'reminders' } },
  { words: 'alerts notifications rain nudges trips', title: msg('Notifications'), route: 'settings', params: { tab: 'notifications' } },
  { words: 'sync account sign devices', title: msg('Sync & account'), route: 'settings', params: { tab: 'sync' } },
  { words: 'siri shortcut voice capture', title: msg('Siri setup'), route: 'settings', params: { focus: 'siri' } },
  { words: 'moodle outlook google calendar link ics', title: msg('Calendar links'), route: 'settings', params: { focus: 'calendar-links' } },
  { words: 'music youtube spotify apple playlist', title: msg('Music playlists'), route: 'settings', params: { focus: 'music' } },
  { words: 'ai claude anthropic api key brief', title: msg('AI and your Claude API key'), route: 'settings', params: { focus: 'ai' } },
  { words: 'lock pin face id touch passcode', title: msg('App lock'), route: 'settings', params: { focus: 'lock' } },
  { words: 'backup export restore erase data storage', title: msg('Backup and data'), route: 'settings', params: { focus: 'data' } },
  { words: 'about version feedback help problem bug support whats new', title: msg('About, feedback and what’s new'), route: 'settings', params: { tab: 'about' } },
]

/** What's on for this person: sections (Faith, School) and extras (Whoop…). */
interface Scope {
  sections: ReadonlySet<SectionRoute>
  has: Record<Needs, boolean>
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

function search(all: NonNullable<ReturnType<typeof useEverything>>, raw: string, scope: Scope): Result[] {
  const q = fold(raw.trim())
  if (!q) return []
  const out: Result[] = []
  // Everything that matches is kept until ranked, so a good match found late isn't lost.
  const push = (r: Result) => out.push(r)
  const school = scope.sections.has('school')

  const sections = SECTIONS.filter((s) => scope.sections.has(s.route))
  // Sections and shortcuts are found by their name in the app's language and in English.
  for (const s of sections)
    if (matches(q, t(s.title), t(s.label), s.title, s.label)) push({ key: `s-${s.route}`, icon: s.icon, title: t(s.title), sub: t('Open section'), route: s.route })
  const section = new Map(sections.map((s) => [s.route, s]))
  for (const c of SHORTCUTS) {
    const s = section.get(c.route as SectionRoute)
    if (!s || (c.needs && !scope.has[c.needs])) continue
    const title = t(c.title, { app: APP_NAME })
    if (c.words.split(' ').some((w) => w.startsWith(q)) || matches(q, title, t(c.title, { app: APP_NAME }, 'en')))
      push({ key: `go-${c.title}`, icon: s.icon, title, sub: t(s.title), route: c.route, params: c.params })
  }
  // Steps belong to their task: search finds the tasks themselves.
  for (const task of all.tasks)
    if (!task.parentId && matches(q, task.title, task.notes))
      push({ key: `t-${task.id}`, icon: ListChecks, title: task.title, sub: [task.done ? t('Done') : t('Task'), task.due && relativeDay(task.due)].filter(Boolean).join(' · '), route: 'tasks' })
  for (const e of all.events)
    if (matches(q, e.title, e.location, e.notes))
      push({ key: `e-${e.id}`, icon: CalendarDays, title: e.title, sub: [relativeDay(e.date), e.location].filter(Boolean).join(' · '), route: 'calendar', params: { d: e.date } })
  for (const c of school ? all.courses : [])
    if (matches(q, c.name, c.code, c.teacher, c.room)) push({ key: `c-${c.id}`, icon: GraduationCap, title: c.name, sub: c.code ?? t('Course'), route: 'school' })
  for (const x of school ? all.exams : [])
    if (matches(q, x.title, x.room, x.notes)) push({ key: `x-${x.id}`, icon: GraduationCap, title: x.title, sub: t('Exam · {day}', { day: relativeDay(x.date) }), route: 'school', params: { tab: 'exams' } })
  for (const p of all.people)
    if (matches(q, p.name, p.giftIdeas, p.notes)) push({ key: `p-${p.id}`, icon: User, title: p.name, sub: t('Person'), route: 'life', params: { tab: 'people' } })
  for (const l of all.checklists) if (matches(q, l.name)) push({ key: `l-${l.id}`, icon: ListTodo, title: l.name, sub: t('List'), route: 'life', params: { tab: 'lists' } })
  const listName = new Map(all.checklists.map((l) => [l.id, l.name]))
  for (const i of all.items)
    if (matches(q, i.text)) push({ key: `i-${i.id}`, icon: ListTodo, title: i.text, sub: t('In {list}', { list: listName.get(i.listId) ?? t('a list') }), route: 'life', params: { tab: 'lists' } })
  for (const s of all.subs) if (matches(q, s.name)) push({ key: `sub-${s.id}`, icon: CreditCard, title: s.name, sub: t('Subscription'), route: 'money', params: { tab: 'subscriptions' } })
  for (const x of all.expiries)
    if (matches(q, x.name, x.notes)) push({ key: `ex-${x.id}`, icon: FileClock, title: x.name, sub: t('Expires {day}', { day: relativeDay(x.date) }), route: 'life', params: { tab: 'renewals' } })
  for (const h of all.habits) if (matches(q, h.name)) push({ key: `h-${h.id}`, icon: HeartPulse, title: h.name, sub: t('Habit'), route: 'health', params: { tab: 'habits' } })
  for (const i of all.ideas) if (matches(q, i.text)) push({ key: `idea-${i.id}`, icon: Lightbulb, title: i.text.split('\n')[0].slice(0, 90), sub: t('Idea'), route: 'ideas' })
  for (const j of all.journal)
    if (matches(q, j.text))
      push({ key: `j-${j.id}`, icon: BookOpen, title: j.text.split('\n')[0].slice(0, 90) || t('Journal'), sub: t('Journal · {day}', { day: relativeDay(j.date) }), route: 'life', params: { tab: 'journal' } })
  for (const x of all.expenses)
    if (matches(q, x.note, x.category)) push({ key: `m-${x.id}`, icon: Receipt, title: x.note || x.category, sub: `${formatNumber(x.amount)} ${x.currency} · ${relativeDay(x.date)}`, route: 'money' })

  return bestMatches(out, q, MAX)
}

/** One row in the list: a command, a search result, or "Add task". */
interface Row {
  key: string
  icon: LucideIcon
  title: string
  sub?: string
  kind: 'command' | 'result' | 'add'
  run: () => Promise<void> | void
}

/** Commands to try. They stay English, the language the command parser reads. */
const HINTS = ['new task call the dentist fri 5pm', 'log coffee 3.50', 'go to money', 'start focus 25']

/** Search everything, and run commands (⌘K / Ctrl+K, or the magnifier on the hub). */
export function SearchOverlay({ open, onClose, go }: { open: boolean; onClose: () => void; go: Go }) {
  const { mounted, closing } = usePresence(open, 160)
  if (!mounted) return null
  return <SearchBox closing={closing} onClose={onClose} go={go} />
}

function SearchBox({ closing, onClose, go }: { closing: boolean; onClose: () => void; go: Go }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const all = useEverything(true)
  const [money] = useMoneyPrefs()
  const sections = useEnabledSections()
  const { whoop, appleHealth, london } = useFeatures()
  const scope = useMemo<Scope>(() => ({ sections, has: { whoop, appleHealth, london } }), [sections, whoop, appleHealth, london])
  const results = useMemo(() => (all ? search(all, q, scope) : []), [all, q, scope])
  const commands = useMemo(() => commandRows(parseCommand(q, { ai: AI_CONFIGURED }), { go, money }), [q, go, money])

  const rows: Row[] = [
    ...commands.map((c): Row => ({ ...c, kind: 'command' })),
    ...results.map((r): Row => ({ key: r.key, icon: r.icon, title: r.title, sub: r.sub, kind: 'result', run: () => go(r.route, r.params) })),
  ]
  // Typing anything that isn't a command can still become a task.
  if (q.trim().length > 1 && !commands.some((c) => c.key === 'cmd-task'))
    rows.push({
      key: 'add',
      icon: Plus,
      title: t('Add task “{text}”', { text: q.trim() }),
      kind: 'add',
      run: async () => {
        const task = await addTaskFromText(q)
        if (task) toast(t('Task added: {title}', { title: task.title }), { undo: () => db.tasks.delete(task.id), action: { label: t('Open'), run: () => go('tasks') } })
      },
    })
  const active = Math.min(sel, Math.max(rows.length - 1, 0))

  useScrollLock(!closing)
  useModal(box, !closing)
  // After useModal (not autoFocus), so it remembers what to give focus back to.
  useEffect(() => {
    if (!closing) input.current?.focus()
  }, [closing])

  const choose = async (row: Row | undefined) => {
    if (!row || busy) return
    haptic()
    setBusy(true)
    try {
      onClose()
      await row.run()
    } catch (e) {
      toast(e instanceof Error ? e.message : t('That didn’t work. Try again.'), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  // Keyboard moves only, so hovering never nudges the list.
  const move = (to: number) => {
    setSel(to)
    list.current?.querySelectorAll('[role="option"]')[to]?.scrollIntoView({ block: 'nearest' })
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      move(Math.max(Math.min(active + 1, rows.length - 1), 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      move(Math.max(active - 1, 0))
    } else if (e.key === 'Enter' && rows.length > 0) {
      e.preventDefault()
      void choose(rows[active])
    }
  }

  return (
    <div
      ref={box}
      tabIndex={-1}
      // Here rather than on the input, so it works from any result; and search alone closes,
      // not the editor or section under it.
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }}
      className={cx('fixed inset-0 z-50 flex justify-center outline-none md:items-start md:pt-[12vh]', closing && 'pointer-events-none')}
      role="dialog"
      aria-modal="true"
      aria-label={t('Search')}
      data-closing={closing || undefined}
    >
      <div className={cx('absolute inset-0 bg-slate-950/40 backdrop-blur-[2px]', closing ? 'animate-fade-out' : 'animate-fade')} onClick={onClose} />
      <div
        className={cx(
          'pt-safe relative flex h-full w-full flex-col bg-white shadow-2xl md:h-auto md:max-h-[70vh] md:max-w-xl md:rounded-2xl dark:bg-slate-900',
          closing ? 'animate-sheet-out' : 'animate-sheet',
        )}
      >
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 dark:border-slate-800">
          <SearchIcon size={18} className="shrink-0 text-slate-400" />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setSel(0)
              list.current?.scrollTo(0, 0)
            }}
            onKeyDown={onKey}
            placeholder={t('Search, or type a command…')}
            aria-label={t('Search or type a command')}
            enterKeyHint="go"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-4 text-[17px] outline-none placeholder:text-slate-400"
          />
          <button onClick={onClose} className="shrink-0 rounded-lg px-2 py-1 text-sm font-medium text-accent-600 active:scale-95 dark:text-accent-400">
            {t('Cancel')}
          </button>
        </div>
        <ul ref={list} className="flex-1 overflow-y-auto overscroll-contain p-2" role="listbox" aria-label={t('Results')}>
          {rows.map((r, i) => {
            const Icon = r.icon
            const prevKind = rows[i - 1]?.kind
            return (
              <li key={r.key} role="option" aria-selected={i === active}>
                {r.kind === 'result' && prevKind === 'command' && <div className="mx-3 my-1.5 border-t border-slate-100 dark:border-slate-800" />}
                <button
                  onClick={() => void choose(r)}
                  onMouseMove={() => setSel(i)}
                  className={cx(
                    'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition-colors',
                    i === active && 'bg-slate-100 dark:bg-slate-800',
                    r.kind !== 'result' && 'text-accent-700 dark:text-accent-300',
                  )}
                >
                  <Icon size={18} className={cx('shrink-0', r.kind === 'result' && 'text-slate-400')} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{r.title}</span>
                    {r.sub && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{r.sub}</span>}
                  </span>
                  {i === active && r.kind === 'command' && (
                    <kbd className="hidden shrink-0 rounded border border-slate-200 px-1.5 text-xs text-slate-400 md:inline dark:border-slate-700">↵</kbd>
                  )}
                </button>
              </li>
            )
          })}
          {q.trim() && rows.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-500">{t('Nothing found.')}</li>}
          {!q.trim() && (
            <li className="px-3 py-5 text-sm text-slate-500 dark:text-slate-400">
              <p>{t('Type to search everything in {app}, or try a command:', { app: APP_NAME })}</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {HINTS.map((h) => (
                  <li key={h}>
                    <button
                      type="button"
                      onClick={() => {
                        setQ(h)
                        setSel(0)
                        input.current?.focus()
                      }}
                      className="rounded-full bg-slate-100 px-2.5 py-1 text-[13px] text-slate-600 transition active:scale-95 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {h}
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => {
                  onClose()
                  openSheet({ kind: 'shortcuts' })
                }}
                className="mt-3 hidden text-xs font-medium text-accent-600 md:inline dark:text-accent-400"
              >
                {t('All shortcuts and commands (?)')}
              </button>
            </li>
          )}
        </ul>
      </div>
    </div>
  )
}
