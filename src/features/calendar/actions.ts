import { db } from '../../db'
import { removeWithUndo, toast } from '../../components/Toast'
import { APP_NAME } from '../../config'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { CalEvent, Task } from '../../types'
import { OFFLINE_MSG, createGoogleEvent, deleteGoogleEvent, errorText, updateGoogleEvent, type GoogleAccess, type GooglePrefs } from './gcal'
import { isGoogleEvent } from './gcalMap'

/**
 * Saving, moving and deleting events wherever they live: Hub's own events straight into
 * the database, Google events in Google first. Moves and deletes offer Undo.
 */

export interface GoogleContext {
  access: GoogleAccess
  prefs: GooglePrefs
}

/** Can this event be changed from Hub at all (ignoring being offline)? */
export function canEdit(ev: CalEvent, g: GoogleContext): boolean {
  if (isGoogleEvent(ev)) return g.access === 'full' && g.prefs.on && !ev.readOnly
  return !ev.feedId && !ev.readOnly
}

/** Why it can't be changed, for the event sheet. */
export function lockedReason(ev: CalEvent, g: GoogleContext): string {
  if (!isGoogleEvent(ev)) return ev.feedId ? t('From a calendar link: change or delete it in that calendar.') : ''
  if (g.access !== 'full') return t('{app} can only view your Google Calendar. Allow editing in Settings → Google Calendar to change it here.', { app: APP_NAME })
  if (ev.readOnly) return t('You can’t change this one from {app} (it’s someone else’s invitation, or a calendar you can only view).', { app: APP_NAME })
  return ''
}

/** Saves an event: a new one into `googleCalendar` when given, a Google one in Google first. */
export async function saveAnyEvent(before: CalEvent | null, after: CalEvent, googleCalendar?: string): Promise<CalEvent | null> {
  if (before && isGoogleEvent(before)) return updateGoogleEvent(before, after)
  if (!before && googleCalendar) return createGoogleEvent(googleCalendar, after)
  const saved = { ...after, createdAt: after.createdAt || Date.now(), updatedAt: Date.now() }
  await db.events.put(saved)
  return saved
}

/** Moves (or resizes) an event and offers Undo; `message` is e.g. "Moved to Tue 3 Mar, 10:00". Returns false when it didn't save. */
export async function moveEvent(before: CalEvent, after: CalEvent, message: string): Promise<boolean> {
  const google = isGoogleEvent(before)
  if (google && !navigator.onLine) {
    toast(t(OFFLINE_MSG), { tone: 'error' })
    return false
  }
  try {
    const saved = (await saveAnyEvent(before, after)) ?? after
    haptic('success')
    toast(before.repeat ? t('{message} (every repeat)', { message }) : message, {
      undo: async () => {
        if (google) await updateGoogleEvent(saved, before)
        else await db.events.put(before)
      },
    })
    return true
  } catch (e) {
    toast(errorText(e), { tone: 'error' })
    return false
  }
}

export async function moveTask(task: Task, due: string, dueTime: string | undefined, label: string): Promise<void> {
  const prev = { due: task.due, dueTime: task.dueTime, snoozedUntil: task.snoozedUntil, snoozedFrom: task.snoozedFrom, repeatDay: task.repeatDay, updatedAt: task.updatedAt }
  // A new day ends a snooze, and a monthly repeat takes its day from it (as in the editor).
  const newDay = due !== task.due ? { snoozedUntil: undefined, snoozedFrom: undefined, repeatDay: undefined } : {}
  await db.tasks.update(task.id, { due, dueTime, ...newDay, updatedAt: Date.now() })
  haptic('success')
  toast(t('“{title}” moved to {when}', { title: task.title, when: label }), { undo: () => db.tasks.update(task.id, prev).then(() => undefined) })
}

/**
 * Deletes an event. Hub's own: straight away, with Undo. Google's: from Google first;
 * Undo adds it back (not for one occurrence of a repeating event).
 */
export async function deleteAnyEvent(ev: CalEvent): Promise<void> {
  if (!isGoogleEvent(ev)) {
    await removeWithUndo('events', ev.id, ev.repeat ? t('Deleted “{title}” and its repeats', { title: ev.title }) : t('Deleted “{title}”', { title: ev.title }))
    return
  }
  await deleteGoogleEvent(ev)
  haptic('warning')
  const calendarId = ev.feedId!.slice('gcal:'.length)
  if (ev.seriesId) {
    toast(t('Deleted “{title}” on that day from Google Calendar', { title: ev.title }))
    return
  }
  toast(t('Deleted “{title}” from Google Calendar', { title: ev.title }), {
    undo: async () => {
      const { externalId: _id, externalUrl: _url, readOnly: _ro, ...copy } = ev
      await createGoogleEvent(calendarId, copy)
    },
  })
}
