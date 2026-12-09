import { getPref, usePref } from '../../lib/prefs'

/**
 * Push reminders from Life and the world around you, the same on every device:
 * the morning rain alert, nudges to get in touch, and trip reminders.
 */
export interface LifeAlerts {
  /** Morning rain alert time, HH:mm; '' = off */
  rain: string
  /** When to nudge you to get in touch with people, HH:mm; '' = off */
  nudges: string
  /** Trip reminders: pack, check in, flight time */
  trips: boolean
}

export const DEFAULT_ALERTS: LifeAlerts = { rain: '07:30', nudges: '18:00', trips: true }

export const ALERTS_PREF = 'life-alerts'

export function useLifeAlerts() {
  return usePref<LifeAlerts>(ALERTS_PREF, DEFAULT_ALERTS)
}

export function getLifeAlerts(): Promise<LifeAlerts> {
  return getPref<LifeAlerts>(ALERTS_PREF, DEFAULT_ALERTS)
}
