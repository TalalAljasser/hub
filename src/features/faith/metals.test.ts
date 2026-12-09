import { describe, expect, it } from 'vitest'
import { readSpot } from './metals'

describe('readSpot', () => {
  it('reads a price in dollars per ounce', () => {
    expect(readSpot({ currency: 'USD', price: 3749.16, updatedAt: '2026-12-09T02:58:56Z' })).toEqual({ usd: 3749.16, at: Date.parse('2026-12-09T02:58:56Z') })
  })

  it('refuses anything else', () => {
    expect(readSpot({ currency: 'EUR', price: 3000 })).toBeNull()
    expect(readSpot({ price: 0 })).toBeNull()
    expect(readSpot({ error: 'rate limited' })).toBeNull()
    expect(readSpot(null)).toBeNull()
  })
})
