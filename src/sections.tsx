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
import type { Route } from './lib/hooks'

export interface Section {
  route: Exclude<Route, 'home'>
  /** Panel title */
  title: string
  /** Short label under the hub icon */
  label: string
  icon: LucideIcon
  /** Icon background */
  tone: string
}

/** Every section, in the order the hub shows their icons. */
export const SECTIONS: Section[] = [
  { route: 'tasks', title: 'Tasks', label: 'Tasks', icon: ListChecks, tone: 'bg-accent-500' },
  { route: 'calendar', title: 'Calendar', label: 'Calendar', icon: CalendarDays, tone: 'bg-sky-500' },
  { route: 'mail', title: 'Email', label: 'Email', icon: Mail, tone: 'bg-cyan-600' },
  { route: 'ideas', title: 'Ideas', label: 'Ideas', icon: Lightbulb, tone: 'bg-amber-500' },
  { route: 'prayer', title: 'Faith', label: 'Faith', icon: Moon, tone: 'bg-violet-500' },
  { route: 'school', title: 'School', label: 'School', icon: GraduationCap, tone: 'bg-indigo-500' },
  { route: 'health', title: 'Health', label: 'Health', icon: HeartPulse, tone: 'bg-rose-500' },
  { route: 'money', title: 'Money', label: 'Money', icon: Wallet, tone: 'bg-emerald-500' },
  { route: 'life', title: 'Life', label: 'Life', icon: Leaf, tone: 'bg-orange-500' },
  { route: 'settings', title: 'Settings', label: 'Settings', icon: Settings, tone: 'bg-slate-500' },
]

export const SECTION_BY_ROUTE = Object.fromEntries(SECTIONS.map((s) => [s.route, s])) as Record<Section['route'], Section>
