/**
 * Every feature's extra reminders (see lib/reminderSources.ts). Each feature that adds
 * reminders registers them in its own file; add one side-effect import line here.
 */
import './school/leaveReminders'
import './school/applicationsReminders'
import './health/sleepReminders'
import './life/reminders'
import './world/reminders'
import './faith/reminders'
