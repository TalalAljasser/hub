import { toast } from '../../components/Toast'
import { relativeDay } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { completeTask, moveToColumn, snoozeTask } from '../../store'
import type { Task } from '../../types'
import type { Column } from './logic'

/* Task actions with the feel around them: a haptic tick and a toast with Undo. */

/** "tomorrow", "Saturday", "Mon, Dec 14" */
export function dayWords(day: string): string {
  const r = relativeDay(day)
  return r === 'Today' || r === 'Tomorrow' ? r.toLowerCase() : r
}

/** Ticks a task off (a repeating one moves to its next date), with Undo. */
export async function finishTask(task: Task): Promise<void> {
  haptic('success')
  try {
    const { next, undo } = await completeTask(task)
    toast(next ? `Done. Next: ${dayWords(next)}` : `Done: ${task.title}`, { undo, tone: 'success' })
  } catch {
    toast('Couldn’t tick that off. Try again.', { tone: 'error' })
  }
}

/** Snoozes a task until `day`, with Undo. */
export async function snoozeWithUndo(task: Task, day: string): Promise<void> {
  haptic()
  try {
    const undo = await snoozeTask(task, day)
    toast(`Snoozed until ${dayWords(day)}`, { undo })
  } catch {
    toast('Couldn’t snooze that. Try again.', { tone: 'error' })
  }
}

/** Moves a task to a board column; Done ticks it off with Undo. */
export async function moveWithFeedback(task: Task, column: Column): Promise<void> {
  haptic(column === 'done' ? 'success' : 'light')
  const done = await moveToColumn(task, column)
  if (done) toast(done.next ? `Done. Next: ${dayWords(done.next)}` : `Done: ${task.title}`, { undo: done.undo, tone: 'success' })
}
