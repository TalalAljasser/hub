import type { Route } from '../../lib/hooks'

/**
 * ⌘K commands: "new task dentist fri", "new event lunch tomorrow 1pm", "start focus",
 * "log coffee 3.50", "go to money", "ask what's due this week". The search box shows
 * any that match at the top; Enter runs the first.
 */

export type SheetCommand = 'shortcuts' | 'countdowns' | 'routines' | 'plan-day' | 'brain-dump' | 'weekly-review' | 'snap'

export type Command =
  | { kind: 'task'; text: string }
  | { kind: 'event'; text: string }
  | { kind: 'idea'; text: string }
  | { kind: 'focus'; minutes: number }
  | { kind: 'money'; text: string }
  | { kind: 'go'; route: Route }
  | { kind: 'ask'; question: string }
  | { kind: 'sheet'; sheet: SheetCommand }

/** Words for each part of Hub, for "go to …". */
export const ROUTE_WORDS: Record<Route, string[]> = {
  home: ['hub', 'home'],
  tasks: ['tasks', 'task', 'todo', 'to-do', 'to do', 'todos'],
  calendar: ['calendar', 'cal', 'events', 'schedule', 'diary'],
  mail: ['email', 'mail', 'inbox', 'emails'],
  ideas: ['ideas', 'idea', 'notes'],
  prayer: ['faith', 'prayer', 'prayers', 'salah', 'quran', 'qibla'],
  school: ['school', 'uni', 'university', 'classes', 'exams', 'study', 'college'],
  health: ['health', 'habits', 'fitness', 'workouts', 'gym'],
  money: ['money', 'spending', 'budget', 'finance', 'finances', 'expenses'],
  life: ['life', 'journal', 'people', 'lists', 'birthdays'],
  settings: ['settings', 'preferences', 'options'],
}

export function routeFor(words: string): Route | null {
  const w = words.trim().toLowerCase().replace(/^the\s+/, '')
  for (const [route, list] of Object.entries(ROUTE_WORDS) as [Route, string[]][]) if (list.includes(w)) return route
  return null
}

const SHEETS: [RegExp, SheetCommand, boolean][] = [
  [/^(keyboard\s+)?shortcuts$|^keys$|^hotkeys$/, 'shortcuts', false],
  [/^countdowns?$/, 'countdowns', false],
  [/^routines?$|^(start|do)\s+(my\s+)?(morning|evening)\s+routine$/, 'routines', false],
  [/^plan(\s+my)?\s+day$/, 'plan-day', true],
  [/^brain\s*dump$/, 'brain-dump', true],
  [/^(review(\s+my)?\s+week|weekly\s+review)$/, 'weekly-review', true],
  [/^(snap|scan)(\s+a)?(\s+(photo|poster|timetable|letter))?$/, 'snap', true],
]

/** Every command the text could be, best first. `ai` turns on the AI ones. */
export function parseCommand(raw: string, opts: { ai: boolean }): Command[] {
  const text = raw.trim().replace(/\s+/g, ' ')
  const lower = text.toLowerCase()
  const out: Command[] = []
  if (!text) return out

  let m = /^(?:new|add|create)\s+task:?\s+(.+)$/i.exec(text) ?? /^(?:todo|task):\s*(.+)$/i.exec(text)
  if (m) out.push({ kind: 'task', text: m[1] })

  m = /^(?:new|add|create)\s+event:?\s+(.+)$/i.exec(text) ?? /^event:\s*(.+)$/i.exec(text)
  if (m) out.push({ kind: 'event', text: m[1] })

  m = /^(?:new|add)\s+idea:?\s+(.+)$/i.exec(text) ?? /^idea:\s*(.+)$/i.exec(text)
  if (m) out.push({ kind: 'idea', text: m[1] })

  m = /^(?:start\s+)?(?:a\s+)?(?:focus|study)(?:\s+(?:timer|session))?(?:\s+(?:for\s+)?(\d{1,3})\s*(?:m|min|mins|minutes)?)?$/i.exec(lower)
  if (m) out.push({ kind: 'focus', minutes: Math.min(180, Math.max(1, m[1] ? Number(m[1]) : 25)) })

  m = /^(?:log|spent|spend|paid)\s+(.+)$/i.exec(text)
  if (m && /\d/.test(m[1])) out.push({ kind: 'money', text: m[1] })

  m = /^(?:go\s+to|goto|go|open|show)\s+(.+)$/i.exec(text)
  if (m) {
    const route = routeFor(m[1])
    if (route) out.push({ kind: 'go', route })
  }

  for (const [re, sheet, needsAi] of SHEETS) if (re.test(lower) && (!needsAi || opts.ai)) out.push({ kind: 'sheet', sheet })

  if (opts.ai) {
    m = /^ask(?:\s+hub)?:?\s+(.+)$/i.exec(text)
    if (m) out.push({ kind: 'ask', question: m[1] })
    else if (text.endsWith('?') && text.length > 8) out.push({ kind: 'ask', question: text })
  }
  return out
}
