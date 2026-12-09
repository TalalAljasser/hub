import type { Reminder } from './reminders'

/**
 * Reminders a feature adds on top of the built-in ones (tasks, events, exams…), e.g.
 * leave-by alerts, bedtime from Fajr, "call mum" nudges. A feature registers one with
 * addReminderSource in its own file and adds one import line to
 * src/features/reminderSources.ts. The app re-plans reminders whenever one of `tables`
 * changes, and uploads them with the rest (two weeks ahead).
 */
export interface ReminderSource {
  /** Unique, e.g. 'leave-by' */
  name: string
  /** Dexie tables (db.table names) whose changes should re-plan; 'prefs' and 'kv' are allowed. */
  tables: string[]
  /** Reminders from `now` for `days` days. Keep `tag` unique per reminder (e.g. 'leave:<eventId>:<date>'). */
  build: (now: Date, days: number) => Promise<Reminder[]>
  /**
   * Built from this device's own settings or caches (its location, forecast, Whoop): sent
   * to this device only, like prayer times. Otherwise the shared list would change with
   * whichever device saved it last.
   */
  perDevice?: boolean
}

const sources: ReminderSource[] = []

export function addReminderSource(source: ReminderSource): void {
  const i = sources.findIndex((s) => s.name === source.name)
  if (i >= 0) sources[i] = source
  else sources.push(source)
}

export function reminderSources(): readonly ReminderSource[] {
  return sources
}

/**
 * Every source's reminders (the shared ones, or with `perDevice` this device's own); one
 * that fails is skipped (and logged), not fatal.
 */
export async function extraReminders(now: Date, days: number, perDevice = false): Promise<Reminder[]> {
  const lists = await Promise.all(
    sources.filter((s) => !!s.perDevice === perDevice).map((s) =>
      s.build(now, days).catch((e: unknown) => {
        console.warn(`Reminders (${s.name}):`, e)
        return [] as Reminder[]
      }),
    ),
  )
  return lists.flat()
}
