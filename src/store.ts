import { db, newId } from './db'
import { rollForward, todayKey } from './lib/dates'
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

export async function createList(name: string, color: ColorName): Promise<TaskList> {
  const list: TaskList = { id: newId(), name: name.trim(), color, createdAt: Date.now() }
  await db.lists.add(list)
  return list
}

export async function updateList(id: string, changes: Partial<TaskList>) {
  await db.lists.update(id, changes)
}

/** Deleting a list keeps its tasks; they just lose the list. */
export async function deleteList(id: string) {
  await db.transaction('rw', db.lists, db.tasks, async () => {
    await db.tasks.where('listId').equals(id).modify((t) => {
      delete t.listId
    })
    await db.lists.delete(id)
  })
}

/* ---------- Tasks ---------- */

export async function addTaskFromText(
  text: string,
  defaults: { due?: string; listId?: string; id?: string } = {},
): Promise<Task | null> {
  if (!text.trim()) return null
  // A fixed id (e.g. from the Siri inbox) means "add once", even if two devices try.
  if (defaults.id && (await db.tasks.get(defaults.id))) return null
  const p = parseTask(text)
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
  await db.tasks.put(task)
  return task
}

export async function addTask(t: Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'done'>): Promise<Task> {
  const now = Date.now()
  const task: Task = { ...t, id: newId(), done: 0, createdAt: now, updatedAt: now }
  await db.tasks.add(task)
  return task
}

/**
 * Tick a task. Repeating tasks jump to their next date instead of being
 * marked done. Returns the new due date for repeating tasks.
 */
export async function toggleTask(task: Task): Promise<string | undefined> {
  const now = Date.now()
  if (!task.done && task.repeat) {
    const next = rollForward(task.due, task.repeat)
    await db.tasks.update(task.id, { due: next, completedAt: now, updatedAt: now })
    return next
  }
  await db.tasks.update(task.id, {
    done: task.done ? 0 : 1,
    completedAt: task.done ? undefined : now,
    updatedAt: now,
  })
  return undefined
}

export async function saveTask(task: Task) {
  await db.tasks.put({ ...task, updatedAt: Date.now() })
}

export async function deleteTask(id: string) {
  await db.tasks.delete(id)
}

export async function clearCompleted() {
  await db.tasks.where('done').equals(1).delete()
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

export function isOverdue(t: Task, today = todayKey()): boolean {
  return !t.done && !!t.due && t.due < today
}

/* ---------- Events ---------- */

/** `fallbackDate` is used when the text doesn't mention a day. */
export async function addEventFromText(text: string, fallbackDate?: string, color: ColorName = 'teal'): Promise<CalEvent | null> {
  if (!text.trim()) return null
  const { hasDate, ...p } = parseEvent(text)
  if (!hasDate && fallbackDate) p.date = fallbackDate
  const now = Date.now()
  const ev: CalEvent = { id: newId(), ...p, color, createdAt: now, updatedAt: now }
  for (const k of ['start', 'end', 'repeat'] as const) if (!ev[k]) delete ev[k]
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
    title: firstLine.slice(0, 140) || 'Idea',
    notes: idea.text,
    priority: 0,
  })
  await updateIdea(idea.id, { archived: 1 })
  return task
}
