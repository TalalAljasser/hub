import { db, newId } from '../../db'
import { t } from '../../i18n'
import { todayKey } from '../../lib/dates'
import { getPref, setPref } from '../../lib/prefs'
import { scheduleOnce } from '../../lib/push'
import type { Assessment, Course, Exam } from '../../types'
import { DEFAULT_GPA_PREF, moveScale, type GpaPref, type GpaScale } from './grades'
import { planClassEvents, type SessionDraft } from './schedule'
import { removeGroupWithUndo } from './undo'
import { IDLE_TIMER, TIMER_KEY, endsAt, minutesToSave, pauseTimer, resumeTimer, startTimer, type StudyTimer } from './study'

/* ---------- Courses (and their class times, kept as calendar events) ---------- */

/**
 * Saves a course and its weekly class times. Each class time is a repeating
 * calendar event, so classes show in the Calendar, "Up next" and reminders.
 */
export async function saveCourse(course: Course, sessions: SessionDraft[], until?: string): Promise<void> {
  const now = Date.now()
  const saved: Course = { ...course, createdAt: course.createdAt || now, updatedAt: now }
  for (const k of ['code', 'room', 'teacher', 'credits', 'gradePoints', 'travelMinutes'] as const) {
    if (saved[k] === undefined || saved[k] === '') delete saved[k]
  }
  await db.transaction('rw', db.courses, db.events, async () => {
    await db.courses.put(saved)
    const existing = await db.events.where('courseId').equals(course.id).toArray()
    const { put, remove } = planClassEvents(saved, sessions, existing, { today: todayKey(), now, until, makeId: newId })
    if (remove.length) await db.events.bulkDelete(remove)
    if (put.length) await db.events.bulkPut(put)
  })
}

/** Archiving takes a course's classes off the calendar (its grades stay). */
export async function setArchived(course: Course, archived: boolean): Promise<void> {
  await db.transaction('rw', db.courses, db.events, async () => {
    await db.courses.update(course.id, { archived: archived ? 1 : 0, updatedAt: Date.now() })
    if (archived) await db.events.where('courseId').equals(course.id).delete()
  })
}

/** Deletes a course with its classes and grades. Exams and study time are kept. */
export async function deleteCourse(id: string): Promise<void> {
  await db.transaction('rw', [db.courses, db.events, db.assessments], async () => {
    await db.events.where('courseId').equals(id).delete()
    await db.assessments.where('courseId').equals(id).delete()
    await db.courses.delete(id)
  })
}

/** Deletes a course with its classes and grades, with Undo. Exams and study time are kept. */
export async function removeCourse(id: string, name: string): Promise<void> {
  const [events, assessments] = await Promise.all([db.events.where('courseId').equals(id).primaryKeys(), db.assessments.where('courseId').equals(id).primaryKeys()])
  await removeGroupWithUndo(
    [
      { table: 'courses', ids: [id] },
      { table: 'events', ids: events },
      { table: 'assessments', ids: assessments },
    ],
    t('{name} deleted', { name }),
  )
}

/** Final grade points entered by hand; undefined goes back to working it out from scores. */
export async function setGradePoints(id: string, points: number | undefined): Promise<void> {
  await db.transaction('rw', db.courses, async () => {
    const c = await db.courses.get(id)
    if (!c) return
    const { gradePoints: _old, gradePointsFrom: _from, ...rest } = c
    await db.courses.put(points === undefined ? { ...rest, updatedAt: Date.now() } : { ...rest, gradePoints: points, updatedAt: Date.now() })
  })
}

/** Switches the GPA scale, moving final grades and the goal with it (an A stays an A). */
export async function switchScale(to: GpaScale): Promise<void> {
  await db.transaction('rw', db.courses, db.prefs, async () => {
    const pref = await getPref<GpaPref>('gpa', DEFAULT_GPA_PREF)
    const from: GpaScale = pref.scale === 5 ? 5 : 4
    if (to === from) return
    for (const c of await db.courses.toArray()) {
      if (typeof c.gradePoints !== 'number' || !Number.isFinite(c.gradePoints)) continue
      const moved = moveScale(c.gradePoints, c.gradePointsFrom, from, to)
      await db.courses.put({ ...c, gradePoints: moved.points, gradePointsFrom: moved.original, updatedAt: Date.now() })
    }
    const goal = pref.gpaGoal ? moveScale(pref.gpaGoal, pref.gpaGoalFrom, from, to) : undefined
    await setPref<GpaPref>('gpa', { scale: to, ...(goal ? { gpaGoal: goal.points, gpaGoalFrom: goal.original } : {}) })
  })
}

/* ---------- Exams ---------- */

export async function saveExam(exam: Exam): Promise<void> {
  const now = Date.now()
  const saved: Exam = { ...exam, title: exam.title.trim(), createdAt: exam.createdAt || now, updatedAt: now }
  for (const k of ['courseId', 'time', 'room', 'notes'] as const) if (!saved[k]?.trim()) delete saved[k]
  await db.exams.put(saved)
}

export async function deleteExam(id: string): Promise<void> {
  await db.exams.delete(id)
}

/* ---------- Grades ---------- */

export async function saveAssessment(a: Assessment): Promise<void> {
  const now = Date.now()
  const saved: Assessment = { ...a, name: a.name.trim(), createdAt: a.createdAt || now, updatedAt: now }
  if (saved.score === undefined || !Number.isFinite(saved.score)) delete saved.score
  await db.assessments.put(saved)
}

export async function deleteAssessment(id: string): Promise<void> {
  await db.assessments.delete(id)
}

/* ---------- Focus timer (per device) ---------- */

async function readTimer(): Promise<StudyTimer> {
  const row = await db.kv.get(TIMER_KEY)
  return { ...IDLE_TIMER, ...(row?.value as Partial<StudyTimer> | undefined) }
}

function writeTimer(t: StudyTimer) {
  return db.kv.put({ key: TIMER_KEY, value: t })
}

/** Rings at the end of the session, even with the app closed (false when reminders are off). */
async function notifyAt(timer: StudyTimer, courseName?: string): Promise<boolean> {
  const at = endsAt(timer)
  try {
    return await scheduleOnce(
      'study',
      at ? { at, title: t('Focus session done'), body: courseName || t('Nice work'), url: '#/school?tab=study', tag: 'study' } : null,
    )
  } catch {
    return false
  }
}

async function setNotify(startedAt: number, notify: boolean) {
  await db.transaction('rw', db.kv, async () => {
    const cur = await readTimer()
    if (cur.startedAt === startedAt) await writeTimer({ ...cur, notify })
  })
}

export async function startStudy(minutes: number, course?: Pick<Course, 'id' | 'name'>): Promise<void> {
  const t = startTimer(minutes, course?.id ?? null, Date.now())
  await writeTimer(t)
  await setNotify(t.startedAt, await notifyAt(t, course?.name))
}

export async function pauseStudy(): Promise<void> {
  const cur = await readTimer()
  if (!cur.start || cur.pausedAt) return
  await writeTimer(pauseTimer(cur, Date.now()))
  await notifyAt(IDLE_TIMER)
}

export async function resumeStudy(courseName?: string): Promise<void> {
  const cur = await readTimer()
  if (!cur.start || !cur.pausedAt) return
  const t = resumeTimer(cur, Date.now())
  await writeTimer(t)
  await setNotify(t.startedAt, await notifyAt(t, courseName))
}

/**
 * Ends the session that began at `startedAt`, saving it when it lasted a minute or
 * more. Safe to call from several places at once: only the first one saves.
 */
export async function finishStudy(startedAt: number, cancelNotification: boolean): Promise<void> {
  await db.transaction('rw', db.kv, db.studySessions, async () => {
    const cur = await readTimer()
    if (!cur.start || cur.startedAt !== startedAt) return
    const minutes = minutesToSave(cur, Date.now())
    if (minutes > 0) {
      await db.studySessions.put({
        id: newId(),
        courseId: cur.courseId ?? undefined,
        start: cur.startedAt,
        minutes,
        createdAt: Date.now(),
      })
    }
    await writeTimer(IDLE_TIMER)
  })
  if (cancelNotification) await notifyAt(IDLE_TIMER)
}

export async function deleteStudySession(id: string): Promise<void> {
  await db.studySessions.delete(id)
}
