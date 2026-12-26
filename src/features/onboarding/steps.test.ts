import { describe, expect, it } from 'vitest'
import { STEPS, agreement, hasAgreed, healthChoice, healthPatch, moneyStepCurrency, stepsFor, suggestedCurrency, waitingForAccount, welcomeLine } from './steps'

describe('steps', () => {
  it('starts with welcome and ends with done', () => {
    expect(STEPS[0]).toBe('welcome')
    expect(STEPS.at(-1)).toBe('done')
    expect(new Set(STEPS).size).toBe(STEPS.length)
  })

  it('asks about the account before anything is saved, and agreeing last', () => {
    expect(STEPS.indexOf('account')).toBe(1)
    expect(STEPS.at(-2)).toBe('agree')
  })

  it('leaves out the account without a sync server', () => {
    expect(stepsFor(true)).toEqual(STEPS)
    expect(stepsFor(false)).not.toContain('account')
    expect(stepsFor(false)).toContain('agree')
  })
})

describe('agreeing to the terms', () => {
  it('records the version and when', () => {
    const at = new Date(Date.UTC(2026, 11, 9, 12))
    expect(agreement('v1', at)).toEqual({ termsVersion: 'v1', termsAgreedAt: '2026-12-09T12:00:00.000Z' })
    expect(hasAgreed(agreement('v1', at), 'v1')).toBe(true)
  })

  it('asks again for a new version, or when never agreed', () => {
    expect(hasAgreed(agreement('v1', new Date()), 'v2')).toBe(false)
    expect(hasAgreed({ onboarded: true }, 'v1')).toBe(false)
    expect(hasAgreed(undefined, 'v1')).toBe(false)
  })
})

describe('health choice', () => {
  it('round-trips through the profile', () => {
    for (const c of ['whoop', 'apple', 'both', 'neither'] as const) expect(healthChoice(healthPatch(c))).toBe(c)
    expect(healthPatch('neither')).toEqual({ whoop: false, appleHealth: false })
  })
})

describe('suggestedCurrency', () => {
  it('follows the home country unless one was picked by hand', () => {
    expect(suggestedCurrency('GB', 'USD', 'USD')).toBe('GBP')
    expect(suggestedCurrency('GB', 'EUR', 'USD')).toBe('EUR')
    expect(suggestedCurrency('', undefined, 'USD')).toBe('USD')
    expect(suggestedCurrency('ZZ', 'USD', 'USD')).toBe('USD')
  })
})

describe('moneyStepCurrency', () => {
  const draft = { currency: 'USD', place: null, manual: null }

  it('follows the guessed place when none was chosen (an English phone in Riyadh)', () => {
    expect(moneyStepCurrency({ ...draft, guessedCountry: 'SA' }, undefined, 'USD')).toBe('SAR')
    expect(moneyStepCurrency(draft, undefined, 'USD')).toBe('USD')
  })

  it('puts a chosen place before the guess', () => {
    expect(moneyStepCurrency({ ...draft, guessedCountry: 'SA', place: { country: 'GB' } }, undefined, 'USD')).toBe('GBP')
    expect(moneyStepCurrency({ ...draft, guessedCountry: 'SA', manual: { country: '' } }, undefined, 'USD')).toBe('USD')
  })

  it('never replaces a picked currency', () => {
    expect(moneyStepCurrency({ ...draft, currency: 'USD', currencyPicked: true, guessedCountry: 'SA' }, undefined, 'USD')).toBe('USD')
    expect(moneyStepCurrency({ ...draft, guessedCountry: 'SA' }, 'EUR', 'USD')).toBe('EUR')
  })
})

describe('waitingForAccount', () => {
  const signedIn = { hasProfile: false, signedIn: true, pulled: false, phase: 'pulling' }

  it('holds Skip while the account’s profile may still be on its way', () => {
    expect(waitingForAccount(signedIn)).toBe(true)
    expect(waitingForAccount({ ...signedIn, phase: 'offline' })).toBe(true)
  })

  it('lets it through once there’s nothing to overwrite', () => {
    expect(waitingForAccount({ ...signedIn, signedIn: false })).toBe(false)
    expect(waitingForAccount({ ...signedIn, hasProfile: true })).toBe(false)
    expect(waitingForAccount({ ...signedIn, pulled: true })).toBe(false)
    expect(waitingForAccount({ ...signedIn, phase: 'in-sync' })).toBe(false)
  })
})

describe('welcomeLine', () => {
  it('uses the first name when there is one', () => {
    expect(welcomeLine(' Sam  Smith')).toBe('Good to meet you, Sam.')
    expect(welcomeLine('')).toBe('Good to meet you.')
  })
})
