import { addReminderSource } from '../../lib/reminderSources'
import { getLifeAlerts } from '../life/alerts'
import { loadRainForecast } from './forecast'
import { rainReminders } from './rain'

// Morning rain alert: "Rain from 3pm — take an umbrella", on days rain is likely.
// The forecast only reaches a day or two ahead, so it's re-planned as Hub refreshes.
addReminderSource({
  name: 'rain',
  tables: ['prefs'],
  // This device's location and forecast.
  perDevice: true,
  build: async (now) => {
    const alerts = await getLifeAlerts()
    if (!alerts.rain) return []
    const forecast = await loadRainForecast()
    return forecast ? rainReminders(forecast.hours, now, alerts.rain) : []
  },
})
