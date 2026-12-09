import { format } from 'date-fns'
import { db } from '../../db'
import { DEFAULT_REMINDER_PREFS, getPref, type ReminderPrefs } from '../../lib/prefs'
import { addReminderSource } from '../../lib/reminderSources'
import { getLifeAlerts } from './alerts'
import { nudgeReminders } from './nudges'
import { homeZone, tripReminders } from './trips'

// Trips: pack the evening before, check in a day ahead, and a few hours before each flight.
addReminderSource({
  name: 'trips',
  tables: ['trips', 'prefs'],
  build: async (now, days) => {
    const alerts = await getLifeAlerts()
    if (!alerts.trips) return []
    const today = format(now, 'yyyy-MM-dd')
    const trips = (await db.trips.toArray()).filter((t) => t.end >= today)
    if (!trips.length) return []
    const prefs = await getPref<ReminderPrefs>('reminders', DEFAULT_REMINDER_PREFS)
    return tripReminders(trips, now, days, homeZone(), prefs.morning || '08:00')
  },
})

// People: one nudge a day at most, listing who's due a catch-up.
addReminderSource({
  name: 'people',
  tables: ['people', 'prefs'],
  build: async (now, days) => {
    const alerts = await getLifeAlerts()
    if (!alerts.nudges) return []
    const people = await db.people.filter((p) => !!p.contactEvery).toArray()
    return nudgeReminders(people, now, days, alerts.nudges)
  },
})
