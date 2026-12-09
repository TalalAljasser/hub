import { msg } from '../../i18n'
import type { Route } from '../../lib/hooks'
import { inLondon, type MusicApp, type Profile } from '../../lib/profile'

/**
 * Which parts of Hub are on for this person. One place decides, so a section that's
 * turned off disappears everywhere: the hub grid, search, Settings, reminders.
 * In React use useEnabledSections() / useFeatures() from ./hooks.
 */

export type SectionRoute = Exclude<Route, 'home'>

const ALL_SECTIONS: SectionRoute[] = ['tasks', 'calendar', 'mail', 'ideas', 'prayer', 'school', 'health', 'money', 'life', 'settings']

/** Sections that can be turned off, with the words used for their switch (msg() text: show with t()). */
export const OPTIONAL_SECTIONS: { route: 'prayer' | 'school'; title: string; desc: string }[] = [
  { route: 'prayer', title: msg('Faith'), desc: msg('Islam: prayer times, Qibla, Quran, adhkar and fasting. More faiths are coming.') },
  { route: 'school', title: msg('School'), desc: msg('Courses, timetable, exams, grades and a study timer.') },
]

type SectionSwitches = Pick<Profile, 'faith' | 'student'>

export function isSectionOn(p: SectionSwitches, route: Route): boolean {
  if (route === 'prayer') return p.faith !== 'none'
  if (route === 'school') return p.student
  return true
}

/** Every section that's on. */
export function enabledSections(p: SectionSwitches): ReadonlySet<SectionRoute> {
  return new Set(ALL_SECTIONS.filter((r) => isSectionOn(p, r)))
}

/** The profile change that turns a section on or off. */
export function sectionPatch(route: 'prayer' | 'school', on: boolean): Partial<Profile> {
  return route === 'prayer' ? { faith: on ? 'islam' : 'none' } : { student: on }
}

/** Smaller features that depend on the profile. */
export interface HubFeatures {
  faith: boolean
  school: boolean
  whoop: boolean
  appleHealth: boolean
  /** The app music buttons open; null = no music buttons. */
  music: Exclude<MusicApp, 'none'> | null
  /** London-only extras (TfL). */
  london: boolean
}

export function enabledFeatures(p: Profile): HubFeatures {
  return {
    faith: p.faith !== 'none',
    school: p.student,
    whoop: p.whoop,
    appleHealth: p.appleHealth,
    music: p.music === 'none' ? null : p.music,
    london: inLondon(p),
  }
}
