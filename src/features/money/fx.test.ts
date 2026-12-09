import { describe, expect, it } from 'vitest'
import { convert, isFresh, parseRates, rate, type FxRates } from './fx'

const gbp: FxRates = { base: 'GBP', rates: { GBP: 1, SAR: 5, USD: 1.25, EUR: 1.2 }, date: '2026-12-09', fetchedAt: new Date(2026, 11, 9, 8).getTime() }

describe('parseRates', () => {
  it('reads the provider’s answer and drops bad numbers', () => {
    const r = parseRates({ result: 'success', base_code: 'GBP', time_last_update_unix: 1796774552, rates: { GBP: 1, SAR: 4.9, XXX: 'no', ZZZ: -1 } }, 5)
    expect(r).toMatchObject({ base: 'GBP', rates: { GBP: 1, SAR: 4.9 }, fetchedAt: 5 })
    expect(r?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('gives null for errors or junk', () => {
    expect(parseRates({ result: 'error', 'error-type': 'unsupported-code' })).toBeNull()
    expect(parseRates(null)).toBeNull()
    expect(parseRates({ result: 'success', base_code: 'GBP', rates: {} })).toBeNull()
  })
})

describe('rate and convert', () => {
  it('converts from the base, to the base and between two others', () => {
    expect(rate('GBP', 'SAR', gbp)).toBe(5)
    expect(convert(10, 'GBP', 'SAR', gbp)).toBe(50)
    expect(convert(50, 'SAR', 'GBP', gbp)).toBe(10)
    expect(convert(12.5, 'USD', 'SAR', gbp)).toBe(50)
    expect(convert(7, 'sar', 'SAR', null)).toBe(7)
  })

  it('gives null when a rate is missing', () => {
    expect(convert(10, 'GBP', 'JPY', gbp)).toBeNull()
    expect(convert(10, 'GBP', 'SAR', null)).toBeNull()
  })
})

describe('isFresh', () => {
  it('is fresh on the same day only', () => {
    expect(isFresh(gbp, new Date(2026, 11, 9, 23))).toBe(true)
    expect(isFresh(gbp, new Date(2026, 11, 10, 0, 5))).toBe(false)
    expect(isFresh(null)).toBe(false)
  })
})
