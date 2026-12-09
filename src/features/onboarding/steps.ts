import type { Profile } from '../../lib/profile'
import { currencyForCountry } from '../profile/countries'

/** First-run setup: the steps, and the small decisions behind them. */

export type StepId = 'welcome' | 'name' | 'place' | 'sections' | 'money' | 'look' | 'done'

export const STEPS: StepId[] = ['welcome', 'name', 'place', 'sections', 'money', 'look', 'done']

export type HealthChoice = 'whoop' | 'apple' | 'both' | 'neither'

export function healthChoice(p: Pick<Profile, 'whoop' | 'appleHealth'>): HealthChoice {
  if (p.whoop && p.appleHealth) return 'both'
  if (p.whoop) return 'whoop'
  if (p.appleHealth) return 'apple'
  return 'neither'
}

export function healthPatch(c: HealthChoice): Pick<Profile, 'whoop' | 'appleHealth'> {
  return { whoop: c === 'whoop' || c === 'both', appleHealth: c === 'apple' || c === 'both' }
}

/**
 * The main currency to start the money step with: the home country's, unless one was
 * already chosen by hand (anything other than the time-zone guess Hub starts with).
 */
export function suggestedCurrency(country: string, saved: string | undefined, guess: string): string {
  if (saved && saved !== guess) return saved
  return (country && currencyForCountry(country)) || saved || guess
}

/** "Good to meet you, Sam" / "Good to meet you". */
export function welcomeLine(name: string): string {
  const first = name.trim().split(/\s+/)[0]
  return first ? `Good to meet you, ${first}.` : 'Good to meet you.'
}
