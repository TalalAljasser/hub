import { toast } from '../../components/Toast'
import { db } from '../../db'
import { haptic } from '../../lib/haptics'
import { findOrCreateList } from '../../store'
import type { Course, Exam, Task } from '../../types'
import { revisionPrefix, revisionTasks, type PlannedSession } from './revision'
import { removeGroupWithUndo } from './undo'

export const REVISION_LIST = 'Revision'

/** The exam's revision sessions still to do. */
export async function openRevisionTasks(examId: string): Promise<Task[]> {
  return (await db.tasks.where('id').startsWith(revisionPrefix(examId)).toArray()).filter((t) => !t.done)
}

/**
 * Saves a plan as tasks in the Revision list (made if missing). Sessions of an earlier
 * plan that aren't done yet are replaced; done ones stay. Undo puts the old plan back.
 */
export async function saveRevisionPlan(exam: Exam, course: Course | undefined, sessions: PlannedSession[]): Promise<number> {
  const list = await findOrCreateList(REVISION_LIST)
  const now = Date.now()
  const tasks = revisionTasks(exam, course, sessions, { listId: list.id, now, stamp: now.toString(36) })
  const old = await db.transaction('rw', db.tasks, async () => {
    const prev = (await db.tasks.where('id').startsWith(revisionPrefix(exam.id)).toArray()).filter((t) => !t.done)
    await db.tasks.bulkDelete(prev.map((t) => t.id))
    await db.tasks.bulkAdd(tasks)
    return prev
  })
  haptic('success')
  toast(`${tasks.length} revision ${tasks.length === 1 ? 'session' : 'sessions'} added to Tasks`, {
    tone: 'success',
    undo: () =>
      db.transaction('rw', db.tasks, async () => {
        await db.tasks.bulkDelete(tasks.map((t) => t.id))
        await db.tasks.bulkPut(old)
      }),
  })
  return tasks.length
}

/** Takes the exam's open revision sessions off Tasks (with Undo). */
export async function removeRevisionPlan(examId: string): Promise<void> {
  const open = await openRevisionTasks(examId)
  await removeGroupWithUndo([{ table: 'tasks', ids: open.map((t) => t.id) }], 'Revision plan removed')
}

/** Deletes an exam and its revision sessions still to do (with Undo). */
export async function removeExam(exam: Exam): Promise<void> {
  const open = await openRevisionTasks(exam.id)
  await removeGroupWithUndo(
    [
      { table: 'exams', ids: [exam.id] },
      { table: 'tasks', ids: open.map((t) => t.id) },
    ],
    open.length ? `${exam.title} and its revision plan deleted` : `${exam.title} deleted`,
  )
}
