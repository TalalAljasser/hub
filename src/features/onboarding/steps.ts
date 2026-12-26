import { t } from '../../i18n'
import type { Profile } from '../../lib/profile'
import { currencyForCountry } from '../profile/countries'

/** First-run setup: the steps, and the small decisions behind them. */

export type StepId = 'welcome' | 'account' | 'name' | 'place' | 'sections' | 'money' | 'look' | 'agree' | 'done'

/**
 * Every step, in order. The account comes straight after welcome, before anything is
 * saved: signing in to an account that's already set up then brings its profile here
 * instead of overwriting it with half-finished answers. Agreeing comes last, and setup
 * can't finish without it (Skip jumps to it).
 */
export const STEPS: StepId[] = ['welcome', 'account', 'name', 'place', 'sections', 'money', 'look', 'agree', 'done']

/** The steps for this copy of Hub: no account step when there's no sync server. */
export function stepsFor(canSync: boolean): StepId[] {
  return canSync ? STEPS : STEPS.filter((s) => s !== 'account')
}

/** Whether the profile holds an agreement to this version of the terms. */
export function hasAgreed(p: Partial<Profile> | null | undefined, version: string): boolean {
  return !!p?.termsAgreedAt && p.termsVersion === version
}

/** The profile change that records agreeing to the terms. */
export function agreement(version: string, at: Date): Pick<Profile, 'termsVersion' | 'termsAgreedAt'> {
  return { termsVersion: version, termsAgreedAt: at.toISOString() }
}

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
 * already chosen by hand (anything other than the guess Hub starts with).
 */
export function suggestedCurrency(country: string, saved: string | undefined, guess: string): string {
  if (saved && saved !== guess) return saved
  return (country && currencyForCountry(country)) || saved || guess
}

/**
 * What the money step opens with: what was picked there, else (see suggestedCurrency) the
 * currency of the place chosen, or of the one guessed and shown at the place step.
 */
export function moneyStepCurrency(
  d: { currency: string; currencyPicked?: boolean; place: { country: string } | null; manual: { country: string } | null; guessedCountry?: string },
  saved: string | undefined,
  guess: string,
): string {
  if (d.currencyPicked) return d.currency
  const chosen = d.place ?? d.manual
  return suggestedCurrency((chosen ? chosen.country : d.guessedCountry) ?? '', saved, guess)
}

/**
 * Signed in, with the account's things not here yet: saving a new person's defaults now
 * would sync over the account's own profile.
 */
export function waitingForAccount(a: { hasProfile: boolean; signedIn: boolean; pulled: boolean; phase?: string }): boolean {
  return a.signedIn && !a.hasProfile && !a.pulled && a.phase !== 'in-sync'
}

/** "Good to meet you, Sam" / "Good to meet you". */
export function welcomeLine(name: string): string {
  const first = name.trim().split(/\s+/)[0]
  return first ? t('Good to meet you, {name}.', { name: first }) : t('Good to meet you.')
}
