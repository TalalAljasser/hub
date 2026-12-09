import { getSetting } from '../../db'
import { DEFAULT_PRAYER, type PrayerSettings } from '../../lib/prayer'
import { DEFAULT_REMINDER_PREFS, getPref, type ReminderPrefs } from '../../lib/prefs'
import { getProfile } from '../../lib/profile'
import { addReminderSource } from '../../lib/reminderSources'
import type { WhoopSummary } from '../../lib/whoop'
import { DEFAULT_SLEEP_PREFS, SLEEP_PREFS_ID, sleepNeed, windDownMode, windDownReminders, type SleepPrefs } from './sleep'

/**
 * The smart wind-down reminder. Off whenever a fixed bedtime is set, so there's never two.
 * Prayer settings changes already re-plan; Whoop's sleep need is picked up at the next
 * regular re-plan (every half hour), so the whole kv table isn't watched.
 */
addReminderSource({
  name: 'wind-down',
  tables: ['prefs'],
  // Fajr from this device's prayer location, sleep need from its Whoop cache.
  perDevice: true,
  async build(now, days) {
    const [reminders, sleep, profile] = await Promise.all([
      getPref<ReminderPrefs>('reminders', DEFAULT_REMINDER_PREFS),
      getPref<SleepPrefs>(SLEEP_PREFS_ID, DEFAULT_SLEEP_PREFS),
      getProfile(),
    ])
    if (windDownMode(reminders.bedtime, sleep.smart) !== 'smart') return []
    const [prayer, whoop] = await Promise.all([
      getSetting<PrayerSettings>('prayer', DEFAULT_PRAYER),
      profile.whoop ? getSetting<WhoopSummary | null>('whoop-cache', null) : null,
    ])
    const need = sleepNeed(sleep, whoop?.sleep?.needHours)
    return windDownReminders(
      { needHours: need.hours, lead: reminders.bedtimeLead, fajr: profile.faith === 'islam', prayer, wakeTime: sleep.wake },
      now,
      days,
    )
  },
})
