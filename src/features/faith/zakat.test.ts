import { describe, expect, it } from 'vitest'
import { EMPTY_INPUTS, calculateZakat, perGram } from './zakat'

describe('calculateZakat', () => {
  const prices = { goldPrice: 100, silverPrice: 1 }

  it('is 2.5% of everything above the nisab', () => {
    const r = calculateZakat({ ...EMPTY_INPUTS, ...prices, cash: 10_000, investments: 2_000, basis: 'silver' })
    expect(r).toMatchObject({ total: 12_000, nisab: 595, above: true, due: 300 })
  })

  it('is nothing below the nisab', () => {
    const r = calculateZakat({ ...EMPTY_INPUTS, ...prices, cash: 8_000, basis: 'gold' })
    expect(r.nisab).toBe(8_500)
    expect(r.above).toBe(false)
    expect(r.due).toBe(0)
    expect(r.wouldBe).toBe(200)
  })

  it('counts gold by its purity and silver by weight', () => {
    const r = calculateZakat({ ...EMPTY_INPUTS, ...prices, goldGrams: 48, goldKarat: 18, silverGrams: 1000 })
    expect(r.gold).toBe(3_600)
    expect(r.silver).toBe(1_000)
    expect(r.total).toBe(4_600)
    expect(r.due).toBe(115)
  })

  it('takes off debts due now, never going below zero', () => {
    expect(calculateZakat({ ...EMPTY_INPUTS, ...prices, cash: 5_000, owedToYou: 1_000, debts: 2_000 }).total).toBe(4_000)
    expect(calculateZakat({ ...EMPTY_INPUTS, ...prices, cash: 500, debts: 2_000 })).toMatchObject({ total: 0, above: false, due: 0 })
  })

  it('can’t tell the nisab without a price', () => {
    const r = calculateZakat({ ...EMPTY_INPUTS, cash: 50_000, basis: 'gold' })
    expect(r.nisab).toBeNull()
    expect(r.due).toBe(0)
    expect(r.wouldBe).toBe(1_250)
  })

  it('ignores nonsense numbers', () => {
    const r = calculateZakat({ ...EMPTY_INPUTS, ...prices, cash: Number.NaN, investments: -50, goldGrams: 10, goldKarat: 7 as never })
    expect(r.total).toBe(1_000)
  })
})

describe('perGram', () => {
  it('turns a troy ounce price into grams', () => {
    expect(perGram(31.1034768)).toBeCloseTo(1)
    expect(perGram(3110.34768)).toBeCloseTo(100)
  })
})
