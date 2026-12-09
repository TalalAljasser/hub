import { addDays } from 'date-fns'
import { db, newId } from '../../db'
import { t } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import { deleteDraft, newDraft, preferredProvider, saveDraft } from '../../lib/mail'
import { addIdea, addTask, findOrCreateList } from '../../store'
import type { CalEvent } from '../../types'
import { addedWords, type Draft } from './items'

/**
 * Saves the ticked drafts (tasks, events, ideas, email drafts) with the app's own store
 * functions, and returns how to take them all back out again (for Undo).
 */
export async function createDrafts(drafts: Draft[]): Promise<{ text: string; undo: () => Promise<void> }> {
  const chosen = drafts.filter((d) => d.on)
  const taskIds: string[] = []
  const eventIds: string[] = []
  const ideaIds: string[] = []
  const draftIds: string[] = []
  const before = new Set((await db.lists.toArray()).map((l) => l.id))
  const newLists = new Set<string>()
  const now = Date.now()
  const provider = chosen.some((d) => d.kind === 'email') ? await preferredProvider() : 'google'

  for (const d of chosen) {
    if (d.kind === 'task') {
      let listId: string | undefined
      if (d.list.trim()) {
        const list = await findOrCreateList(d.list.trim())
        listId = list.id
        if (!before.has(list.id)) newLists.add(list.id)
      }
      const task = await addTask({
        title: d.title.trim(),
        priority: d.priority,
        ...(d.due ? { due: d.due } : {}),
        ...(d.due && d.dueTime ? { dueTime: d.dueTime } : {}),
        ...(listId ? { listId } : {}),
        ...(d.notes.trim() ? { notes: d.notes.trim() } : {}),
      })
      taskIds.push(task.id)
    } else if (d.kind === 'event') {
      const ev: CalEvent = { id: newId(), title: d.title.trim(), date: d.date, color: 'teal', createdAt: now, updatedAt: now }
      if (d.start) ev.start = d.start
      if (d.start && d.end) ev.end = d.end
      // "10pm to 1am" ends the next day.
      if (d.start && d.end && d.end < d.start) ev.endDate = toKey(addDays(fromKey(d.date), 1))
      if (d.location.trim()) ev.location = d.location.trim()
      if (d.notes.trim()) ev.notes = d.notes.trim()
      if (d.weekly) ev.repeat = 'weekly'
      await db.events.add(ev)
      eventIds.push(ev.id)
    } else if (d.kind === 'idea') {
      const idea = await addIdea(d.text)
      if (idea) ideaIds.push(idea.id)
    } else {
      const draft = newDraft(provider, { to: d.to.trim(), subject: d.subject.trim(), body: d.notes.trim() })
      await saveDraft(draft)
      draftIds.push(draft.id)
    }
  }

  const text = addedWords({ task: taskIds.length, event: eventIds.length, idea: ideaIds.length, email: draftIds.length })
  return {
    text: t('Added {what}.', { what: text }),
    undo: async () => {
      await db.transaction('rw', db.tasks, db.events, db.ideas, db.lists, async () => {
        await db.tasks.bulkDelete(taskIds)
        await db.events.bulkDelete(eventIds)
        await db.ideas.bulkDelete(ideaIds)
        // Lists made just for these tasks go too, unless something else landed in them since.
        for (const id of newLists) if ((await db.tasks.where('listId').equals(id).count()) === 0) await db.lists.delete(id)
      })
      for (const id of draftIds) await deleteDraft(id)
    },
  }
}
