import { addDays } from 'date-fns'
import { removeWithUndo, toast } from './components/Toast'
import { db, newId } from './db'
import { isLate, nextRepeat, snoozePatch } from './features/tasks/logic'
import { t, tn } from './i18n'
import { fromKey, repeatDayOf, toKey, todayKey } from './lib/dates'
import { haptic } from './lib/haptics'
import { extractTags, parseEvent, parseTask } from './lib/parse'
import { COLORS, type CalEvent, type ColorName, type Idea, type Task, type TaskList } from './types'

/* ---------- Lists ---------- */

export async function findOrCreateList(name: string): Promise<TaskList> {
  // One read-write transaction at a time, so quick adds can't create duplicates.
  return db.transaction('rw', db.lists, async () => {
    const all = await db.lists.toArray()
    const hit = all.find((l) => l.name.toLowerCase() === name.toLowerCase())
    if (hit) return hit
    const list: TaskList = {
      id: newId(),
      name,
      color: COLORS[all.length % COLORS.length],
      createdAt: Date.now(),
    }
    await db.lists.add(list)
    return list
  })
}

/** A new list, or a project with `extra` (kind, description, due, links, goalId). */
export async function createList(name: string, color: ColorName, extra: Partial<TaskList> = {}): Promise<TaskList> {
  const now = Date.now()
  const list: TaskList = { ...extra, id: newId(), name: name.trim(), color, createdAt: now, updatedAt: now }
  await db.lists.add(list)
  return list
}

export async function updateList(id: string, changes: Partial<TaskList>) {
  await db.lists.update(id, { ...changes, updatedAt: Date.now() })
}

/** Deleting a list keeps its tasks; they just lose the list. Undo puts it all back. */
export async function deleteList(id: string) {
  const list = await db.lists.get(id)
  if (!list) return
  const taskIds = await db.tasks.where('listId').equals(id).primaryKeys()
  await db.transaction('rw', db.lists, db.tasks, async () => {
    await db.tasks.where('listId').equals(id).modify((t) => {
      delete t.listId
    })
    await db.lists.delete(id)
  })
  haptic('warning')
  toast(t('Deleted “{name}”. Its tasks are kept.', { name: list.name }), {
    undo: () =>
      db.transaction('rw', db.lists, db.tasks, async () => {
        await db.lists.put(list)
        for (const tid of taskIds) await db.tasks.update(tid, { listId: id })
      }),
  })
}

/* ---------- Tasks ---------- */

export async function addTaskFromText(
  text: string,
  defaults: { due?: string; listId?: string; id?: string; goalId?: string } = {},
  /** When it was said, for words like "tomorrow" */
  saidAt: Date = new Date(),
): Promise<Task | null> {
  if (!text.trim()) return null
  // A fixed id (e.g. from the Siri inbox) means "add once", even if two devices try.
  if (defaults.id && (await db.tasks.get(defaults.id))) return null
  const p = parseTask(text, saidAt)
  let listId = defaults.listId
  if (p.listName) listId = (await findOrCreateList(p.listName)).id
  const now = Date.now()
  const task: Task = {
    id: defaults.id ?? newId(),
    title: p.title,
    due: p.due ?? defaults.due,
    dueTime: p.dueTime,
    priority: p.priority,
    repeat: p.repeat,
    listId,
    done: 0,
    createdAt: now,
    updatedAt: now,
  }
  if (p.remindBefore) task.remindBefore = p.remindBefore
  if (p.energy) task.energy = p.energy
  if (defaults.goalId) task.goalId = defaults.goalId
  const day = repeatDayOf(task)
  if (day) task.repeatDay = day
  await db.tasks.put(task)
  return task
}

export async function addTask(t: Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'done'>): Promise<Task> {
  const now = Date.now()
  const task: Task = { ...t, id: newId(), done: 0, createdAt: now, updatedAt: now }
  const day = repeatDayOf(task)
  if (day && !task.repeatDay) task.repeatDay = day
  await db.tasks.add(task)
  return task
}

export interface Completed {
  /** Repeating tasks: the date it moved to. */
  next?: string
  /** Puts the task (and its steps) back as they were. */
  undo: () => Promise<void>
}

/**
 * Tick a task off. Repeating tasks jump to their next date instead (keeping their day
 * of the month, see repeatDay) and their steps start fresh. Snoozing ends either way.
 */
export async function completeTask(task: Task, now: Date = new Date()): Promise<Completed> {
  const cur = (await db.tasks.get(task.id)) ?? task
  const stamp = now.getTime()
  const restore = (rows: Task[]) => async () => {
    await db.tasks.bulkPut(rows)
  }
  if (cur.repeat) {
    const { due: next, repeatDay } = nextRepeat(cur, now)
    const steps = await db.tasks.where('parentId').equals(cur.id).toArray()
    await db.transaction('rw', db.tasks, async () => {
      await db.tasks.update(cur.id, { due: next, repeatDay, completedAt: stamp, snoozedUntil: undefined, status: undefined, updatedAt: stamp })
      for (const s of steps) if (s.done) await db.tasks.update(s.id, { done: 0, completedAt: undefined, updatedAt: stamp })
    })
    return { next, undo: restore([cur, ...steps]) }
  }
  await db.tasks.update(cur.id, { done: 1, completedAt: stamp, snoozedUntil: undefined, updatedAt: stamp })
  return { undo: restore([cur]) }
}

/** Untick a finished task. */
export async function reopenTask(task: Task, changes: Partial<Task> = {}) {
  await db.tasks.update(task.id, { done: 0, completedAt: undefined, ...changes, updatedAt: Date.now() })
}

/**
 * Tick or untick a task. Repeating tasks jump to their next date instead of being
 * marked done. Returns the new due date for repeating tasks.
 */
export async function toggleTask(task: Task): Promise<string | undefined> {
  if (task.done) {
    await reopenTask(task)
    return undefined
  }
  return (await completeTask(task)).next
}

/**
 * Save an edited task. A monthly or yearly repeat remembers the day of the month it's on
 * (repeatDay), so the 31st comes back after a short month; clear repeatDay to take it
 * from the due date again (the editor does when the date changes).
 */
export async function saveTask(task: Task) {
  const clean: Task = { ...task, updatedAt: Date.now() }
  const day = repeatDayOf(clean)
  if (day) clean.repeatDay = day
  else delete clean.repeatDay
  await db.tasks.put(clean)
}

/** Deletes a task and its steps, with Undo. */
export async function deleteTask(id: string) {
  const task = await db.tasks.get(id)
  if (!task) return
  const steps = await db.tasks.where('parentId').equals(id).primaryKeys()
  const text = task.parentId ? t('Step deleted') : steps.length ? t('Deleted “{title}” and its steps', { title: task.title }) : t('Deleted “{title}”', { title: task.title })
  await removeWithUndo('tasks', [id, ...steps], text)
}

/**
 * Deletes finished tasks (and their steps). Tasks in projects stay, as they make up the
 * project's progress; steps of unfinished tasks stay with their task.
 */
export async function clearCompleted(): Promise<number> {
  const projects = new Set((await db.lists.toArray()).filter((l) => l.kind === 'project').map((l) => l.id))
  const done = await db.tasks
    .where('done')
    .equals(1)
    .filter((t) => !t.parentId && !(t.listId && projects.has(t.listId)))
    .primaryKeys()
  if (!done.length) return 0
  const steps = await db.tasks.where('parentId').anyOf(done).primaryKeys()
  await removeWithUndo('tasks', [...done, ...steps], tn(done.length, 'Cleared {n} finished task', 'Cleared {n} finished tasks'))
  return done.length
}

/** Snoozes a task until `day` (see features/tasks/logic.ts for how). Returns undo. */
export async function snoozeTask(task: Task, day: string): Promise<() => Promise<void>> {
  const cur = (await db.tasks.get(task.id)) ?? task
  await db.tasks.update(cur.id, { ...snoozePatch(cur, day), updatedAt: Date.now() })
  return async () => {
    await db.tasks.put(cur)
  }
}

export async function unsnoozeTask(id: string) {
  await db.tasks.update(id, { snoozedUntil: undefined, updatedAt: Date.now() })
}

/** Board: To do / Doing / Done. Done ticks the task off (returns undo); the others reopen it if needed. */
export async function moveToColumn(task: Task, column: 'todo' | 'doing' | 'done'): Promise<Completed | null> {
  if (column === 'done') return task.done ? null : completeTask(task)
  const status = column === 'doing' ? 'doing' : undefined
  if (task.done) await reopenTask(task, { status })
  else await db.tasks.update(task.id, { status, updatedAt: Date.now() })
  return null
}

/* ---------- Steps (sub-tasks) ---------- */

async function nextStepOrder(parentId: string): Promise<number> {
  const steps = await db.tasks.where('parentId').equals(parentId).toArray()
  return steps.reduce((m, s) => Math.max(m, s.order ?? 0), 0) + 1
}

/** Adds steps to the end of a task's checklist. */
export async function addSteps(parentId: string, titles: string[]): Promise<number> {
  const clean = titles.map((t) => t.trim().slice(0, 200)).filter(Boolean)
  if (!clean.length) return 0
  // One read-write transaction at a time, so steps typed in quick succession get their own places.
  await db.transaction('rw', db.tasks, async () => {
    const start = await nextStepOrder(parentId)
    const now = Date.now()
    await db.tasks.bulkAdd(
      clean.map((title, i): Task => ({ id: newId(), title, parentId, order: start + i, priority: 0, done: 0, createdAt: now + i, updatedAt: now })),
    )
  })
  return clean.length
}

/** Ticks or unticks a step. Returns true when that was the last open step. */
export async function setStepDone(step: Task, done: boolean): Promise<boolean> {
  const now = Date.now()
  await db.tasks.update(step.id, { done: done ? 1 : 0, completedAt: done ? now : undefined, updatedAt: now })
  if (!done || !step.parentId) return false
  const open = await db.tasks
    .where('parentId')
    .equals(step.parentId)
    .filter((s) => !s.done)
    .count()
  return open === 0
}

export async function renameStep(id: string, title: string) {
  const clean = title.trim()
  if (clean) await db.tasks.update(id, { title: clean.slice(0, 200), updatedAt: Date.now() })
}

/** Saves the steps' order (ids from first to last). */
export async function reorderSteps(ids: string[]) {
  const now = Date.now()
  await db.transaction('rw', db.tasks, async () => {
    for (const [i, id] of ids.entries()) await db.tasks.update(id, { order: i + 1, updatedAt: now })
  })
}

/** Open tasks: overdue first, then by date, time, priority. */
export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const ad = a.due ?? '9999-99-99'
    const bd = b.due ?? '9999-99-99'
    if (ad !== bd) return ad < bd ? -1 : 1
    const at = a.dueTime ?? '99:99'
    const bt = b.dueTime ?? '99:99'
    if (at !== bt) return at < bt ? -1 : 1
    if (a.priority !== b.priority) return b.priority - a.priority
    return a.createdAt - b.createdAt
  })
}

/** Past its due date (and not snoozed past it on purpose). */
export function isOverdue(t: Task, today = todayKey()): boolean {
  return isLate(t, today)
}

/* ---------- Events ---------- */

/** `fallbackDate` is used when the text doesn't mention a day. */
export async function addEventFromText(text: string, fallbackDate?: string, color: ColorName = 'teal'): Promise<CalEvent | null> {
  if (!text.trim()) return null
  const { hasDate, ...p } = parseEvent(text)
  if (!hasDate && fallbackDate) {
    p.date = fallbackDate
    // "7pm-1am" on the chosen day ends the day after it.
    if (p.endDate) p.endDate = toKey(addDays(fromKey(fallbackDate), 1))
  }
  const now = Date.now()
  const ev: CalEvent = { id: newId(), ...p, color, createdAt: now, updatedAt: now }
  for (const k of ['start', 'end', 'endDate', 'repeat'] as const) if (!ev[k]) delete ev[k]
  await db.events.add(ev)
  return ev
}

export async function saveEvent(ev: CalEvent) {
  await db.events.put({ ...ev, updatedAt: Date.now() })
}

export async function deleteEvent(id: string) {
  await db.events.delete(id)
}

/* ---------- Ideas ---------- */

export async function addIdea(text: string): Promise<Idea | null> {
  const clean = text.trim()
  if (!clean) return null
  const now = Date.now()
  const idea: Idea = {
    id: newId(),
    text: clean,
    tags: extractTags(clean),
    pinned: 0,
    starred: 0,
    archived: 0,
    createdAt: now,
    updatedAt: now,
  }
  await db.ideas.add(idea)
  return idea
}

export async function updateIdea(id: string, changes: Partial<Idea>) {
  const extra = changes.text !== undefined ? { tags: extractTags(changes.text) } : {}
  await db.ideas.update(id, { ...changes, ...extra, updatedAt: Date.now() })
}

export async function deleteIdea(id: string) {
  await db.ideas.delete(id)
}

/** Turn an idea into a task (the idea is archived, not lost). */
export async function ideaToTask(idea: Idea): Promise<Task> {
  const firstLine = idea.text.split('\n')[0].replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, ' ').replace(/\s+/g, ' ').trim()
  const task = await addTask({
    title: firstLine.slice(0, 140) || t('Idea'),
    notes: idea.text,
    priority: 0,
  })
  await updateIdea(idea.id, { archived: 1 })
  return task
}
