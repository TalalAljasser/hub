import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db } from '../../db'
import { useNow, useSetting } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import type { Assessment, CalEvent, Course, Exam, StudySession } from '../../types'
import { DEFAULT_GPA_PREF, type GpaPref } from './grades'
import { finishStudy } from './store'
import { IDLE_TIMER, TIMER_KEY, timerState, type StudyTimer } from './study'

const NO_COURSES: Course[] = []
const NO_EVENTS: CalEvent[] = []
const NO_EXAMS: Exam[] = []
const NO_ASSESSMENTS: Assessment[] = []
const NO_SESSIONS: StudySession[] = []

const byName = (a: Course, b: Course) => a.name.localeCompare(b.name)

/** Every course, archived ones included, by name. */
export function useCourses(): Course[] {
  return useLiveQuery(() => db.courses.toArray().then((cs) => cs.sort(byName)), []) ?? NO_COURSES
}

/** Calendar events that are class times of a course. */
export function useClassEvents(): CalEvent[] {
  return useLiveQuery(() => db.events.where('courseId').above('').toArray(), []) ?? NO_EVENTS
}

export function useExams(): Exam[] {
  return useLiveQuery(() => db.exams.toArray(), []) ?? NO_EXAMS
}

export function useAssessments(): Assessment[] {
  return useLiveQuery(() => db.assessments.orderBy('courseId').toArray(), []) ?? NO_ASSESSMENTS
}

/** Study sessions that started at or after `since` (ms). */
export function useStudySessions(since: number): StudySession[] {
  return useLiveQuery(() => db.studySessions.where('start').aboveOrEqual(since).toArray(), [since]) ?? NO_SESSIONS
}

/** The latest study sessions, newest first. */
export function useRecentSessions(limit: number): StudySession[] {
  return useLiveQuery(() => db.studySessions.orderBy('start').reverse().limit(limit).toArray(), [limit]) ?? NO_SESSIONS
}

export function useGpaPref() {
  return usePref<GpaPref>('gpa', DEFAULT_GPA_PREF)
}

/**
 * The focus timer on this device. Ticks every second while counting down and
 * saves the session when the time is up (also after the app was closed).
 */
export function useStudyTimer() {
  const [timer, , loaded] = useSetting<StudyTimer>(TIMER_KEY, IDLE_TIMER)
  // Tick every second while there's a timer (paused too, so resuming shows the right time at once).
  const now = useNow(timer.start > 0 ? 1000 : 60_000)
  const state = timerState(timer, now.getTime())
  const done = loaded && state.status === 'done'
  useEffect(() => {
    if (done) void finishStudy(timer.startedAt, false)
  }, [done, timer.startedAt])
  return { timer, ...state, now }
}
