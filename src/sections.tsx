import {
  CalendarDays,
  GraduationCap,
  HeartPulse,
  Leaf,
  Lightbulb,
  ListChecks,
  Mail,
  Moon,
  Settings,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { msg } from './i18n'
import type { Route } from './lib/hooks'

export interface Section {
  route: Exclude<Route, 'home'>
  /** Panel title (English, marked with msg(): show it with t()) */
  title: string
  /** Short label under the hub icon (English, marked with msg(): show it with t()) */
  label: string
  icon: LucideIcon
  /** Icon background */
  tone: string
}

/** Every section, in the order the hub shows their icons. */
export const SECTIONS: Section[] = [
  { route: 'tasks', title: msg('Tasks'), label: msg('Tasks'), icon: ListChecks, tone: 'bg-accent-500' },
  { route: 'calendar', title: msg('Calendar'), label: msg('Calendar'), icon: CalendarDays, tone: 'bg-sky-500' },
  { route: 'mail', title: msg('Email'), label: msg('Email'), icon: Mail, tone: 'bg-cyan-600' },
  { route: 'ideas', title: msg('Ideas'), label: msg('Ideas'), icon: Lightbulb, tone: 'bg-amber-500' },
  { route: 'prayer', title: msg('Faith'), label: msg('Faith'), icon: Moon, tone: 'bg-violet-500' },
  { route: 'school', title: msg('School'), label: msg('School'), icon: GraduationCap, tone: 'bg-indigo-500' },
  { route: 'health', title: msg('Health'), label: msg('Health'), icon: HeartPulse, tone: 'bg-rose-500' },
  { route: 'money', title: msg('Money'), label: msg('Money'), icon: Wallet, tone: 'bg-emerald-500' },
  { route: 'life', title: msg('Life'), label: msg('Life'), icon: Leaf, tone: 'bg-orange-500' },
  { route: 'settings', title: msg('Settings'), label: msg('Settings'), icon: Settings, tone: 'bg-slate-500' },
]

export const SECTION_BY_ROUTE = Object.fromEntries(SECTIONS.map((s) => [s.route, s])) as Record<Section['route'], Section>
