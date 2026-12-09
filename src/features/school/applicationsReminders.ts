import { db } from '../../db'
import { DEFAULT_REMINDER_PREFS, getPref, type ReminderPrefs } from '../../lib/prefs'
import { getProfile } from '../../lib/profile'
import { addReminderSource } from '../../lib/reminderSources'
import { applicationReminders } from './applications'

/**
 * Application deadlines (School → Applications): a week before, the day before and on the
 * day, at the morning summary time. Not while School is turned off.
 */
addReminderSource({
  name: 'applications',
  tables: ['applications', 'prefs'],
  async build(now, days) {
    if (!(await getProfile()).student) return []
    const apps = await db.applications.where('status').equals('planning').toArray()
    if (!apps.length) return []
    const prefs = await getPref<ReminderPrefs>('reminders', DEFAULT_REMINDER_PREFS)
    return applicationReminders(apps, now, days, prefs.morning || '08:00')
  },
})
