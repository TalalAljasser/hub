import { Brain, CalendarPlus, Camera, Hourglass, Keyboard, LayoutGrid, Lightbulb, ListPlus, ListTodo, NotebookPen, Receipt, Sparkles, Timer, type LucideIcon } from 'lucide-react'
import { db } from '../../db'
import { toast } from '../../components/Toast'
import { formatTime, relativeDay, todayKey } from '../../lib/dates'
import type { Go } from '../../lib/hooks'
import { parseEvent, parseTask } from '../../lib/parse'
import type { MoneyPrefs } from '../../lib/prefs'
import { addEventFromText, addIdea, addTaskFromText } from '../../store'
import { SECTION_BY_ROUTE } from '../../sections'
import { formatExpense } from '../money/format'
import { parseQuickAdd } from '../money/parse'
import { addExpense, deleteExpense } from '../money/store'
import { startStudy } from '../school/store'
import type { Command, SheetCommand } from './commands'
import { openSheet } from './sheetStore'

/** A ⌘K command as a row in the search list. */
export interface CommandRow {
  key: string
  icon: LucideIcon
  title: string
  sub: string
  run: () => Promise<void> | void
}

const SHEET_ROWS: Record<SheetCommand, { title: string; sub: string; icon: LucideIcon }> = {
  shortcuts: { title: 'Keyboard shortcuts', sub: 'Every key and command', icon: Keyboard },
  countdowns: { title: 'Countdowns', sub: 'Open your countdowns', icon: Hourglass },
  routines: { title: 'Routines', sub: 'Morning and evening checklists', icon: ListTodo },
  'plan-day': { title: 'Plan my day', sub: 'Fit today’s tasks around your day', icon: Sparkles },
  'brain-dump': { title: 'Brain dump', sub: 'Say everything; Hub sorts it out', icon: Brain },
  'weekly-review': { title: 'Review your week', sub: 'Look back and plan next week', icon: NotebookPen },
  snap: { title: 'Snap', sub: 'Turn a photo into events and tasks', icon: Camera },
}

const short = (s: string) => (s.length > 44 ? `${s.slice(0, 43)}…` : s)

/** Turns parsed commands into rows with a preview of what they'll do; ones that can't run yet are left out. */
export function commandRows(commands: Command[], ctx: { go: Go; money: MoneyPrefs }): CommandRow[] {
  const rows: CommandRow[] = []
  for (const c of commands) {
    switch (c.kind) {
      case 'task': {
        const p = parseTask(c.text)
        rows.push({
          key: 'cmd-task',
          icon: ListPlus,
          title: `New task: ${p.title}`,
          sub: [p.due ? relativeDay(p.due) : 'No date', p.dueTime && formatTime(p.dueTime), p.listName && `#${p.listName}`].filter(Boolean).join(' · '),
          run: async () => {
            const t = await addTaskFromText(c.text)
            if (t) toast(`Task added: ${short(t.title)}`, { undo: () => db.tasks.delete(t.id), action: { label: 'Open', run: () => ctx.go('tasks') } })
          },
        })
        break
      }
      case 'event': {
        const p = parseEvent(c.text)
        const date = p.hasDate ? p.date : todayKey()
        rows.push({
          key: 'cmd-event',
          icon: CalendarPlus,
          title: `New event: ${p.title}`,
          sub: [relativeDay(date), p.start ? `${formatTime(p.start)}–${formatTime(p.end ?? p.start)}` : 'all day'].join(' · '),
          run: async () => {
            const ev = await addEventFromText(c.text, todayKey())
            if (ev) toast(`Event added: ${short(ev.title)}`, { undo: () => db.events.delete(ev.id), action: { label: 'Open', run: () => ctx.go('calendar', { d: ev.date }) } })
          },
        })
        break
      }
      case 'idea':
        rows.push({
          key: 'cmd-idea',
          icon: Lightbulb,
          title: `New idea: ${short(c.text)}`,
          sub: 'Saves it to Ideas',
          run: async () => {
            const idea = await addIdea(c.text)
            if (idea) toast('Idea saved', { undo: () => db.ideas.delete(idea.id) })
          },
        })
        break
      case 'focus':
        rows.push({
          key: 'cmd-focus',
          icon: Timer,
          title: `Start a ${c.minutes}-minute focus`,
          sub: 'The study timer, with a reminder when it’s done',
          run: async () => {
            await startStudy(c.minutes)
            toast(`Focus started: ${c.minutes} min`, { action: { label: 'Open', run: () => ctx.go('school', { tab: 'study' }) } })
          },
        })
        break
      case 'money': {
        const entry = parseQuickAdd(c.text, ctx.money.categories)
        if (!entry) break
        const currency = entry.currency ?? ctx.money.currency
        rows.push({
          key: 'cmd-money',
          icon: Receipt,
          title: `Log ${formatExpense(entry.amount, currency)}${entry.note ? ` · ${entry.note}` : ''}`,
          sub: `${entry.category} · ${relativeDay(entry.date)}`,
          run: async () => {
            const e = await addExpense({ amount: entry.amount, currency, category: entry.category, note: entry.note, date: entry.date, source: 'manual' })
            toast(`Added ${formatExpense(e.amount, e.currency)} · ${e.category}`, { undo: () => deleteExpense(e.id), action: { label: 'Open', run: () => ctx.go('money') } })
          },
        })
        break
      }
      case 'go': {
        const route = c.route
        const title = route === 'home' ? 'Hub' : SECTION_BY_ROUTE[route].title
        rows.push({ key: `cmd-go-${route}`, icon: route === 'home' ? LayoutGrid : SECTION_BY_ROUTE[route].icon, title: `Go to ${title}`, sub: 'Open', run: () => ctx.go(route) })
        break
      }
      case 'ask':
        rows.push({ key: 'cmd-ask', icon: Sparkles, title: `Ask Hub: “${short(c.question)}”`, sub: 'Answers from your own Hub', run: () => openSheet({ kind: 'ask', initial: c.question }) })
        break
      case 'sheet': {
        const s = SHEET_ROWS[c.sheet]
        rows.push({
          key: `cmd-sheet-${c.sheet}`,
          icon: s.icon,
          title: s.title,
          sub: s.sub,
          run: () => openSheet(c.sheet === 'snap' ? { kind: 'snap' } : { kind: c.sheet }),
        })
        break
      }
    }
  }
  return rows
}
