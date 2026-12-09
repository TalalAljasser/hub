import { msg } from '../../i18n'
import type { Go, Route } from '../../lib/hooks'
import type { Profile } from '../../lib/profile'

/**
 * Places in the app Claude can point to. Claude answers with these ids (a fixed list
 * in the JSON schema), and the app turns them into buttons; anything else is dropped.
 */

export interface AppLink {
  /** English, marked with msg(): show it with t() */
  label: string
  /** What it is, for Claude */
  about: string
  route: Route
  params?: Record<string, string>
  /** Only offered when the profile has this turned on. */
  needs?: 'faith' | 'student' | 'whoop'
}

export const APP_LINKS = {
  tasks: { label: msg('Tasks'), about: 'the to-do list', route: 'tasks' },
  goals: { label: msg('Goals'), about: 'goals and progress towards them', route: 'tasks', params: { tab: 'goals' } },
  projects: { label: msg('Projects'), about: 'projects and their tasks', route: 'tasks', params: { tab: 'projects' } },
  calendar: { label: msg('Calendar'), about: 'events and the week', route: 'calendar' },
  mail: { label: msg('Email'), about: 'the inbox and drafts', route: 'mail' },
  ideas: { label: msg('Ideas'), about: 'saved ideas and notes', route: 'ideas' },
  prayer: { label: msg('Prayer times'), about: 'today’s prayer times', route: 'prayer', needs: 'faith' },
  quran: { label: msg('Quran'), about: 'Quran reading tracker', route: 'prayer', params: { tab: 'quran' }, needs: 'faith' },
  fasting: { label: msg('Fasting'), about: 'fasts and make-up fasts', route: 'prayer', params: { tab: 'fasting' }, needs: 'faith' },
  dhikr: { label: msg('Adhkar'), about: 'morning and evening adhkar, tasbih', route: 'prayer', params: { tab: 'dhikr' }, needs: 'faith' },
  zakat: { label: msg('Zakat'), about: 'zakat calculator', route: 'prayer', params: { tab: 'zakat' }, needs: 'faith' },
  timetable: { label: msg('Timetable'), about: 'classes and courses', route: 'school', params: { tab: 'timetable' }, needs: 'student' },
  exams: { label: msg('Exams'), about: 'exam dates and countdowns', route: 'school', params: { tab: 'exams' }, needs: 'student' },
  grades: { label: msg('Grades'), about: 'grades and GPA', route: 'school', params: { tab: 'grades' }, needs: 'student' },
  study: { label: msg('Study timer'), about: 'focus timer and study time', route: 'school', params: { tab: 'study' }, needs: 'student' },
  health: { label: msg('Health today'), about: 'today’s health: bedtime, water, food and steps', route: 'health', params: { tab: 'today' } },
  habits: { label: msg('Habits'), about: 'habits and streaks', route: 'health', params: { tab: 'habits' } },
  food: { label: msg('Food'), about: 'meals, protein and water', route: 'health', params: { tab: 'food' } },
  workouts: { label: msg('Workouts'), about: 'the workout log', route: 'health', params: { tab: 'workouts' } },
  whoop: { label: 'Whoop', about: 'recovery, sleep and strain', route: 'health', params: { tab: 'whoop' }, needs: 'whoop' },
  spending: { label: msg('Spending'), about: 'spending by month and category', route: 'money', params: { tab: 'spending' } },
  budget: { label: msg('Budget'), about: 'monthly budgets', route: 'money', params: { tab: 'budget' } },
  savings: { label: msg('Savings'), about: 'savings goals', route: 'money', params: { tab: 'savings' } },
  ious: { label: msg('IOUs'), about: 'money owed to and by friends', route: 'money', params: { tab: 'ious' } },
  subscriptions: { label: msg('Subscriptions'), about: 'subscriptions and renewals', route: 'money', params: { tab: 'subscriptions' } },
  journal: { label: msg('Journal'), about: 'journal and mood', route: 'life', params: { tab: 'journal' } },
  lists: { label: msg('Lists'), about: 'grocery, packing and other lists', route: 'life', params: { tab: 'lists' } },
  trips: { label: msg('Trips'), about: 'trips and travel plans', route: 'life', params: { tab: 'trips' } },
  media: { label: msg('Watch & read'), about: 'films, shows, books and podcasts to watch or read', route: 'life', params: { tab: 'media' } },
  parcels: { label: msg('Parcels'), about: 'deliveries being tracked', route: 'life', params: { tab: 'parcels' } },
  people: { label: msg('People'), about: 'people and birthdays', route: 'life', params: { tab: 'people' } },
  renewals: { label: msg('Renewals'), about: 'ID, passport, insurance and other expiry dates', route: 'life', params: { tab: 'renewals' } },
  insights: { label: msg('Insights'), about: 'patterns across sleep, mood, spending and habits', route: 'life', params: { tab: 'insights' } },
} satisfies Record<string, AppLink>

export type LinkId = keyof typeof APP_LINKS
export const LINK_IDS = Object.keys(APP_LINKS) as LinkId[]

export const isLinkId = (v: unknown): v is LinkId => typeof v === 'string' && Object.hasOwn(APP_LINKS, v)

/** The links that make sense for this person (no School links if they aren't a student…). */
export function allowedLinks(p: Pick<Profile, 'faith' | 'student' | 'whoop'>): LinkId[] {
  return LINK_IDS.filter((id) => {
    const needs = (APP_LINKS[id] as AppLink).needs
    if (needs === 'faith') return p.faith === 'islam'
    if (needs === 'student') return p.student
    if (needs === 'whoop') return p.whoop
    return true
  })
}

/** Known, allowed, unique link ids from Claude's answer, at most `max`. */
export function cleanLinks(raw: unknown, allowed: readonly LinkId[], max = 3): LinkId[] {
  if (!Array.isArray(raw)) return []
  const ok = new Set(allowed)
  const out: LinkId[] = []
  for (const v of raw) {
    if (isLinkId(v) && ok.has(v) && !out.includes(v)) out.push(v)
    if (out.length >= max) break
  }
  return out
}

/** Opens a link's section (and tab). */
export function openLink(go: Go, id: LinkId): void {
  const link: AppLink = APP_LINKS[id]
  go(link.route, link.params)
}

/** The sections Claude may point to, with what each is ("tasks": "the to-do list"), for an AI request's data. */
export function linksForAi(allowed: readonly LinkId[]): { id: LinkId; what: string }[] {
  return allowed.map((id) => ({ id, what: APP_LINKS[id].about }))
}
