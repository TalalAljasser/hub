import { Bell, Cloud, Info, Palette, Plug, ShieldCheck, UserRound, type LucideIcon } from 'lucide-react'
import { msg } from '../i18n'

/*
 * The pages of Settings. Kept apart from Settings.tsx (which loads only when opened) so
 * App can title the panel and find the page without loading the whole of Settings.
 *
 * Links: #/settings is the list of pages; ?tab=<page> opens a page; ?focus=<card> opens the
 * page holding that card, scrolls to it and outlines it for a moment.
 */

export type SettingsPageId = 'you' | 'appearance' | 'notifications' | 'sync' | 'connections' | 'privacy' | 'about'

export interface SettingsPageInfo {
  id: SettingsPageId
  /** English, marked with msg(): show it with t(). */
  title: string
  /** One line under the title in the list. English, marked with msg(): show it with t(desc, { app: APP_NAME }). */
  desc: string
  icon: LucideIcon
  /** The icon tile's colour. */
  tone: string
}

/** In the order the list shows them; a gap goes before each `id` in SETTINGS_BREAKS. */
export const SETTINGS_PAGES: SettingsPageInfo[] = [
  { id: 'you', title: msg('You'), desc: msg('Name, location, currency, what’s in {app}'), icon: UserRound, tone: 'bg-accent-600' },
  { id: 'appearance', title: msg('Appearance'), desc: msg('Language, theme, colours, feel and your hub'), icon: Palette, tone: 'bg-fuchsia-600' },
  { id: 'notifications', title: msg('Notifications'), desc: msg('Reminders and alerts, all in one place'), icon: Bell, tone: 'bg-rose-600' },
  { id: 'sync', title: msg('Sync & account'), desc: msg('Keep {app} the same on all your devices'), icon: Cloud, tone: 'bg-sky-600' },
  { id: 'connections', title: msg('Connections'), desc: msg('Email, calendars, Siri, music and more'), icon: Plug, tone: 'bg-emerald-600' },
  { id: 'privacy', title: msg('Privacy & data'), desc: msg('App lock, backups, crash reports and erasing'), icon: ShieldCheck, tone: 'bg-slate-600' },
  { id: 'about', title: msg('About'), desc: msg('Install, what’s new, help and feedback'), icon: Info, tone: 'bg-slate-500' },
]

export const SETTINGS_BREAKS: ReadonlySet<SettingsPageId> = new Set(['sync', 'privacy'])

const BY_ID = new Map(SETTINGS_PAGES.map((p) => [p.id, p]))

/**
 * Which page each ?focus= card is on. The old group names (profile, location, reminders,
 * connections, more, data…) are kept, so older links and notifications still land.
 */
const FOCUS_PAGE = new Map<string, SettingsPageId>([
  ['you', 'you'],
  ['profile', 'you'],
  ['location', 'you'],
  ['appearance', 'appearance'],
  ['language', 'appearance'],
  ['edit-hub', 'appearance'],
  ['feel', 'appearance'],
  ['notifications', 'notifications'],
  ['reminders', 'notifications'],
  ['reminder-times', 'notifications'],
  ['faith-reminders', 'notifications'],
  ['life-alerts', 'notifications'],
  ['school-health', 'notifications'],
  ['more', 'notifications'],
  ['sync', 'sync'],
  ['server', 'sync'],
  ['delete-account', 'sync'],
  ['connections', 'connections'],
  ['email', 'connections'],
  ['calendar-links', 'connections'],
  ['siri', 'connections'],
  ['whoop', 'connections'],
  ['music', 'connections'],
  ['ai', 'connections'],
  ['google-calendar', 'connections'],
  ['privacy', 'privacy'],
  ['lock', 'privacy'],
  ['data', 'privacy'],
  ['crash', 'privacy'],
  ['about', 'about'],
  ['install', 'about'],
])

/** The page a Settings link opens, or null for the list of pages. */
export function settingsPageFor(params: URLSearchParams): SettingsPageInfo | null {
  const tab = params.get('tab')
  const page = tab && BY_ID.has(tab as SettingsPageId) ? (tab as SettingsPageId) : FOCUS_PAGE.get(params.get('focus') ?? '')
  return page ? (BY_ID.get(page) ?? null) : null
}
