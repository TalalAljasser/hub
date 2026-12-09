import { db } from '../../db'
import { addReminderSource } from '../../lib/reminderSources'
import { leaveReminders } from './leave'
import { getSchoolPrefs } from './prefs'

/**
 * "Time to leave" push reminders for events, classes and exams that have a place (turn
 * off in Settings → School and health, or on School's Leave by card).
 */
addReminderSource({
  name: 'leave-by',
  tables: ['events', 'exams', 'courses', 'prefs'],
  async build(now, days) {
    const prefs = await getSchoolPrefs()
    if (!prefs.leaveBy) return []
    const [events, exams, courses] = await Promise.all([db.events.toArray(), db.exams.toArray(), db.courses.toArray()])
    return leaveReminders({ events, exams, courses }, prefs.travelMinutes, now, days)
  },
})
