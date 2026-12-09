import { getProfile } from '../../lib/profile'
import { DEFAULT_REMINDER_PREFS, getPref, type ReminderPrefs } from '../../lib/prefs'
import { addReminderSource } from '../../lib/reminderSources'
import { DEFAULT_FAITH_REMINDERS, FAITH_REMINDERS_KEY, calendarReminders, jumuahReminders, zakatReminders, type FaithReminderPrefs } from './faithReminders'
import { DEFAULT_ZAKAT, ZAKAT_KEY, type ZakatPrefs } from './zakat'

/**
 * Faith reminders (only when Faith is on in the profile): sunnah fasts and special days
 * the evening before, Jumu'ah on Fridays, and the yearly zakat date.
 */
addReminderSource({
  name: 'faith',
  tables: ['prefs'],
  async build(now, days) {
    const profile = await getProfile()
    if (profile.faith !== 'islam') return []
    const [prefs, zakat, times] = await Promise.all([
      getPref<FaithReminderPrefs>(FAITH_REMINDERS_KEY, DEFAULT_FAITH_REMINDERS),
      getPref<ZakatPrefs>(ZAKAT_KEY, DEFAULT_ZAKAT),
      getPref<ReminderPrefs>('reminders', DEFAULT_REMINDER_PREFS),
    ])
    return [
      ...calendarReminders(prefs, now, days),
      ...jumuahReminders(prefs.jumuah, now, days),
      ...(zakat.remind ? zakatReminders(zakat.date, times.morning, now, days) : []),
    ]
  },
})
