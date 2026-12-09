import { describe, expect, it } from 'vitest'
import { STEPS, healthChoice, healthPatch, suggestedCurrency, welcomeLine } from './steps'

describe('steps', () => {
  it('starts with welcome and ends with done', () => {
    expect(STEPS[0]).toBe('welcome')
    expect(STEPS.at(-1)).toBe('done')
    expect(new Set(STEPS).size).toBe(STEPS.length)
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

describe('welcomeLine', () => {
  it('uses the first name when there is one', () => {
    expect(welcomeLine(' Sam  Smith')).toBe('Good to meet you, Sam.')
    expect(welcomeLine('')).toBe('Good to meet you.')
  })
})
