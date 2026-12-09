/**
 * Tips for features that stay out of sight until you use them (goals, safe to spend,
 * countdowns, keeping in touch…), and the "Explore Hub" checklist for new users.
 * What's been closed is a synced pref ('hints'), so a tip closed on the phone is gone on
 * the laptop too. The hooks are in ./useHelp.ts; the cards in ./Hint.tsx and ./Explore.tsx.
 */

/** The synced pref: tip id → closed for good, plus 'tried-ask' once Ask has been opened. */
export type HintPrefs = Record<string, boolean>

export const HINTS_PREF = 'hints'
export const ASK_TRIED = 'tried-ask'

/** The hub's tips, most useful first. The Explore checklist counts as one of them. */
export const HUB_HINTS = ['explore', 'goals', 'countdowns', 'safe-to-spend'] as const
export type HubHint = (typeof HUB_HINTS)[number]

/** At most this many tips on the hub at once, so it never turns into a wall of advice. */
export const MAX_HUB_HINTS = 2

/** What's in Hub already: enough to tick the checklist and to know which tips are needed. */
export interface HelpFacts {
  tasks: number
  events: number
  habits: number
  goals: number
  countdowns: number
  journal: number
  people: number
  /** A monthly budget is set (Money → Budget), so safe to spend works. */
  budget: boolean
  /** A calendar link or Google Calendar is connected. */
  calendar: boolean
}

export const NO_FACTS: HelpFacts = { tasks: 0, events: 0, habits: 0, goals: 0, countdowns: 0, journal: 0, people: 0, budget: false, calendar: false }

/* ---------- Explore Hub ---------- */

export type ExploreId = 'task' | 'event' | 'budget' | 'ask' | 'habit' | 'calendar' | 'journal' | 'person'

export interface ExploreItem {
  id: ExploreId
  done: boolean
}

/** What this copy of Hub can do: Ask and calendar links need the Hub server. */
export interface ExploreScope {
  ask: boolean
  calendar: boolean
}

/**
 * The checklist, six items. Without the Hub server, Ask and calendars can't work, so the
 * journal and birthdays take their places.
 */
export function exploreItems(f: HelpFacts, prefs: HintPrefs, scope: ExploreScope): ExploreItem[] {
  return [
    { id: 'task', done: f.tasks > 0 },
    { id: 'event', done: f.events > 0 },
    { id: 'budget', done: f.budget },
    scope.ask ? { id: 'ask', done: !!prefs[ASK_TRIED] } : { id: 'journal', done: f.journal > 0 },
    { id: 'habit', done: f.habits > 0 },
    scope.calendar ? { id: 'calendar', done: f.calendar } : { id: 'person', done: f.people > 0 },
  ]
}

/** How far through the checklist, e.g. { done: 2, total: 6 }. */
export function exploreProgress(items: ExploreItem[]): { done: number; total: number } {
  return { done: items.filter((i) => i.done).length, total: items.length }
}

/**
 * The hub tips to show, in order: those that apply and weren't closed, at most `max`.
 * While the checklist shows, it already asks for a budget, so the safe-to-spend tip waits.
 */
export function hubHints(f: HelpFacts, prefs: HintPrefs, items: ExploreItem[], max = MAX_HUB_HINTS): HubHint[] {
  const exploring = !prefs.explore && items.some((i) => !i.done)
  const wanted: Record<HubHint, boolean> = {
    explore: exploring,
    goals: f.goals === 0,
    countdowns: f.countdowns === 0,
    'safe-to-spend': !f.budget && !exploring,
  }
  return HUB_HINTS.filter((h) => wanted[h] && !prefs[h]).slice(0, max)
}

/** Insights need about this many days with a mood: "3 of 10 days logged". */
export function loggedProgress(logged: number, needed: number): { logged: number; needed: number; ratio: number } {
  const n = Math.max(0, Math.min(logged, needed))
  return { logged: n, needed, ratio: needed > 0 ? n / needed : 1 }
}
