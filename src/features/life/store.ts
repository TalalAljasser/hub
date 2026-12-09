import { db, deleteOwn, getOwn, newId, putOwn } from '../../db'
import type { Checklist, ChecklistItem, ChecklistKind, Expiry, JournalEntry, Person } from '../../types'
import { journalId, moveItem, nextOrder } from './logic'

/* ---------- Journal ---------- */

type Mood = NonNullable<JournalEntry['mood']>

/**
 * Saves part of a day's entry (text and/or mood) without touching the rest.
 * An entry with no text and no mood is removed, so empty days stay empty.
 */
export function saveJournal(date: string, patch: { text?: string; mood?: Mood | null }): Promise<void> {
  const id = journalId(date)
  return db.transaction('rw', db.journal, async () => {
    const cur = await getOwn(db.journal, id)
    const now = Date.now()
    // Spread the stored row so sync bookkeeping (owner, realm) is kept.
    const next: JournalEntry = { ...(cur ?? { id, date, text: '', createdAt: now }), updatedAt: now }
    if (patch.text !== undefined) next.text = patch.text
    if (patch.mood === null) delete next.mood
    else if (patch.mood !== undefined) next.mood = patch.mood
    if (!next.text.trim() && !next.mood) {
      if (cur) await deleteOwn(db.journal, id)
      return
    }
    await putOwn(db.journal, next)
  })
}

/* ---------- Lists ---------- */

export async function createChecklist(name: string, kind: ChecklistKind): Promise<Checklist> {
  const now = Date.now()
  const list: Checklist = { id: newId(), name: name.trim(), kind, createdAt: now, updatedAt: now }
  await db.checklists.add(list)
  return list
}

export async function updateChecklist(id: string, changes: Partial<Pick<Checklist, 'name' | 'kind'>>) {
  await db.checklists.update(id, { ...changes, updatedAt: Date.now() })
}

/** Deletes a list and everything on it. Returns a function that puts it all back (Undo). */
export async function deleteChecklist(id: string): Promise<() => Promise<void>> {
  return db.transaction('rw', db.checklists, db.checklistItems, async () => {
    const [list, items] = await Promise.all([db.checklists.get(id), db.checklistItems.where('listId').equals(id).toArray()])
    await db.checklistItems.where('listId').equals(id).delete()
    await db.checklists.delete(id)
    return async () => {
      await db.transaction('rw', db.checklists, db.checklistItems, async () => {
        if (list) await db.checklists.put(list)
        await db.checklistItems.bulkPut(items)
      })
    }
  })
}

export async function addChecklistItem(listId: string, text: string): Promise<void> {
  if (!text.trim()) return
  await db.transaction('rw', db.checklistItems, async () => {
    const items = await db.checklistItems.where('listId').equals(listId).toArray()
    const now = Date.now()
    await db.checklistItems.add({
      id: newId(),
      listId,
      text: text.trim(),
      done: 0,
      order: nextOrder(items),
      createdAt: now,
      updatedAt: now,
    })
  })
}

export async function toggleChecklistItem(item: ChecklistItem) {
  await db.checklistItems.update(item.id, { done: item.done ? 0 : 1, updatedAt: Date.now() })
}

export async function renameChecklistItem(id: string, text: string) {
  if (!text.trim()) return
  await db.checklistItems.update(id, { text: text.trim(), updatedAt: Date.now() })
}


/** Removes ticked items (groceries bought). */
export async function clearTicked(listId: string) {
  await db.checklistItems.where('listId').equals(listId).filter((i) => i.done === 1).delete()
}

/** Unticks everything so a list (like packing) can be used again. */
export async function untickAll(listId: string) {
  const now = Date.now()
  await db.checklistItems
    .where('listId')
    .equals(listId)
    .filter((i) => i.done === 1)
    .modify({ done: 0, updatedAt: now })
}

export async function moveChecklistItem(listId: string, id: string, dir: -1 | 1) {
  await db.transaction('rw', db.checklistItems, async () => {
    const items = await db.checklistItems.where('listId').equals(listId).toArray()
    const now = Date.now()
    for (const c of moveItem(items, id, dir)) await db.checklistItems.update(c.id, { order: c.order, updatedAt: now })
  })
}

/* ---------- People ---------- */

export type PersonDraft = Omit<Person, 'id' | 'createdAt' | 'updatedAt'>

export async function savePerson(id: string | null, draft: PersonDraft): Promise<void> {
  const now = Date.now()
  const clean: PersonDraft = {
    name: draft.name.trim(),
    birthday: draft.birthday || undefined,
    birthYear: draft.birthday && draft.birthYear ? draft.birthYear : undefined,
    giftIdeas: draft.giftIdeas?.trim() || undefined,
    notes: draft.notes?.trim() || undefined,
    phone: draft.phone?.trim() || undefined,
    contactEvery: draft.contactEvery && draft.contactEvery > 0 ? Math.round(draft.contactEvery) : undefined,
    lastContact: draft.lastContact || undefined,
  }
  if (id) {
    const cur = await db.people.get(id)
    await db.people.put({ ...cur, ...clean, id, createdAt: cur?.createdAt ?? now, updatedAt: now })
  } else {
    await db.people.add({ ...clean, id: newId(), createdAt: now, updatedAt: now })
  }
}

/** "Talked today": logs being in touch, so the next nudge moves on. Returns the old date for Undo. */
export async function markTalked(id: string, date: string): Promise<string | undefined> {
  const cur = await db.people.get(id)
  await db.people.update(id, { lastContact: date, updatedAt: Date.now() })
  return cur?.lastContact
}

export async function setLastContact(id: string, date: string | undefined): Promise<void> {
  await db.people.update(id, { lastContact: date, updatedAt: Date.now() })
}

/* ---------- Expiries ---------- */

export type ExpiryDraft = Omit<Expiry, 'id' | 'createdAt' | 'updatedAt'>

export async function saveExpiry(id: string | null, draft: ExpiryDraft): Promise<void> {
  const now = Date.now()
  const clean: ExpiryDraft = {
    name: draft.name.trim(),
    kind: draft.kind,
    date: draft.date,
    remindDays: Math.max(0, Math.round(draft.remindDays)),
    notes: draft.notes?.trim() || undefined,
  }
  if (id) {
    const cur = await db.expiries.get(id)
    await db.expiries.put({ ...cur, ...clean, id, createdAt: cur?.createdAt ?? now, updatedAt: now })
  } else {
    await db.expiries.add({ ...clean, id: newId(), createdAt: now, updatedAt: now })
  }
}

