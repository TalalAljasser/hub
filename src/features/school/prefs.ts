import { getPref, usePref } from '../../lib/prefs'

/** School settings that sync between devices (Settings → School and health, and inline). */
export interface SchoolPrefs {
  /** "Leave by" push reminders for today's events, classes and exams that have a place. */
  leaveBy: boolean
  /** Minutes it usually takes to get somewhere (a course can set its own). */
  travelMinutes: number
  /** Revision sessions go between these times, HH:mm. */
  studyFrom: string
  studyUntil: string
  /** Length of one revision session, minutes. */
  sessionMinutes: number
}

export const DEFAULT_SCHOOL_PREFS: SchoolPrefs = {
  leaveBy: true,
  travelMinutes: 20,
  studyFrom: '09:00',
  studyUntil: '21:00',
  sessionMinutes: 60,
}

export const SCHOOL_PREFS_ID = 'school'

/** Travel times offered in the pickers, minutes. */
export const TRAVEL_CHOICES = [5, 10, 15, 20, 25, 30, 40, 45, 60, 75, 90]

export function useSchoolPrefs() {
  return usePref<SchoolPrefs>(SCHOOL_PREFS_ID, DEFAULT_SCHOOL_PREFS)
}

export function getSchoolPrefs(): Promise<SchoolPrefs> {
  return getPref<SchoolPrefs>(SCHOOL_PREFS_ID, DEFAULT_SCHOOL_PREFS)
}
