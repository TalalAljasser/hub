import { Brain, CalendarPlus, Camera, Hourglass, Keyboard, LayoutGrid, Lightbulb, ListPlus, ListTodo, NotebookPen, Receipt, Sparkles, Timer, type LucideIcon } from 'lucide-react'
import { db } from '../../db'
import { toast } from '../../components/Toast'
import { APP_NAME } from '../../config'
import { msg, t, tn } from '../../i18n'
import { formatTime, relativeDay, todayKey } from '../../lib/dates'
import type { Go } from '../../lib/hooks'
import { parseEvent, parseTask } from '../../lib/parse'
import type { MoneyPrefs } from '../../lib/prefs'
import { addEventFromText, addIdea, addTaskFromText } from '../../store'
import { SECTION_BY_ROUTE } from '../../sections'
import { shiftKey } from '../calendar/time'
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

/** In English (msg): shown with t(); {app} is the app's name. */
const SHEET_ROWS: Record<SheetCommand, { title: string; sub: string; icon: LucideIcon }> = {
  shortcuts: { title: msg('Keyboard shortcuts'), sub: msg('Every key and command'), icon: Keyboard },
  countdowns: { title: msg('Countdowns'), sub: msg('Open your countdowns'), icon: Hourglass },
  routines: { title: msg('Routines'), sub: msg('Morning and evening checklists'), icon: ListTodo },
  'plan-day': { title: msg('Plan my day'), sub: msg('Fit today’s tasks around your day'), icon: Sparkles },
  'brain-dump': { title: msg('Brain dump'), sub: msg('Say everything; {app} sorts it out'), icon: Brain },
  'weekly-review': { title: msg('Review your week'), sub: msg('Look back and plan next week'), icon: NotebookPen },
  snap: { title: msg('Snap'), sub: msg('Turn a photo into events and tasks'), icon: Camera },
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
          title: t('New task: {title}', { title: p.title }),
          sub: [p.due ? relativeDay(p.due) : t('No date'), p.dueTime && formatTime(p.dueTime), p.listName && `#${p.listName}`].filter(Boolean).join(' · '),
          run: async () => {
            const task = await addTaskFromText(c.text)
            if (task) toast(t('Task added: {title}', { title: short(task.title) }), { undo: () => db.tasks.delete(task.id), action: { label: t('Open'), run: () => ctx.go('tasks') } })
          },
        })
        break
      }
      case 'event': {
        const p = parseEvent(c.text)
        const date = p.hasDate ? p.date : todayKey()
        // Just past midnight isn't a range of days (as in the calendar's own quick add).
        const overnight = p.start && p.end && p.end <= p.start && p.endDate === shiftKey(p.date, 1)
        const lastDay = overnight ? undefined : p.endDate
        rows.push({
          key: 'cmd-event',
          icon: CalendarPlus,
          title: t('New event: {title}', { title: p.title }),
          sub: [lastDay ? `${relativeDay(date)} – ${relativeDay(lastDay)}` : relativeDay(date), p.start ? `${formatTime(p.start)}–${formatTime(p.end ?? p.start)}` : t('all day')].join(' · '),
          run: async () => {
            const ev = await addEventFromText(c.text, todayKey())
            if (ev) toast(t('Event added: {title}', { title: short(ev.title) }), { undo: () => db.events.delete(ev.id), action: { label: t('Open'), run: () => ctx.go('calendar', { d: ev.date }) } })
          },
        })
        break
      }
      case 'idea':
        rows.push({
          key: 'cmd-idea',
          icon: Lightbulb,
          title: t('New idea: {title}', { title: short(c.text) }),
          sub: t('Saves it to Ideas'),
          run: async () => {
            const idea = await addIdea(c.text)
            if (idea) toast(t('Idea saved'), { undo: () => db.ideas.delete(idea.id) })
          },
        })
        break
      case 'focus':
        rows.push({
          key: 'cmd-focus',
          icon: Timer,
          title: tn(c.minutes, 'Start a {n}-minute focus', 'Start a {n}-minute focus'),
          sub: t('The study timer, with a reminder when it’s done'),
          run: async () => {
            await startStudy(c.minutes)
            toast(tn(c.minutes, 'Focus started: {n} min', 'Focus started: {n} min'), { action: { label: t('Open'), run: () => ctx.go('school', { tab: 'study' }) } })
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
          title: entry.note ? t('Log {amount} · {note}', { amount: formatExpense(entry.amount, currency), note: entry.note }) : t('Log {amount}', { amount: formatExpense(entry.amount, currency) }),
          sub: `${entry.category} · ${relativeDay(entry.date)}`,
          run: async () => {
            const e = await addExpense({ amount: entry.amount, currency, category: entry.category, note: entry.note, date: entry.date, source: 'manual' })
            toast(t('Added {amount} · {category}', { amount: formatExpense(e.amount, e.currency), category: e.category }), { undo: () => deleteExpense(e.id), action: { label: t('Open'), run: () => ctx.go('money') } })
          },
        })
        break
      }
      case 'go': {
        const route = c.route
        const section = route === 'home' ? t('Hub') : t(SECTION_BY_ROUTE[route].title)
        rows.push({ key: `cmd-go-${route}`, icon: route === 'home' ? LayoutGrid : SECTION_BY_ROUTE[route].icon, title: t('Go to {section}', { section }), sub: t('Open'), run: () => ctx.go(route) })
        break
      }
      case 'ask':
        rows.push({
          key: 'cmd-ask',
          icon: Sparkles,
          title: t('Ask {app}: “{question}”', { app: APP_NAME, question: short(c.question) }),
          sub: t('Answers from your own {app}', { app: APP_NAME }),
          run: () => openSheet({ kind: 'ask', initial: c.question }),
        })
        break
      case 'sheet': {
        const s = SHEET_ROWS[c.sheet]
        rows.push({
          key: `cmd-sheet-${c.sheet}`,
          icon: s.icon,
          title: t(s.title),
          sub: t(s.sub, { app: APP_NAME }),
          run: () => openSheet(c.sheet === 'snap' ? { kind: 'snap' } : { kind: c.sheet }),
        })
        break
      }
    }
  }
  return rows
}
