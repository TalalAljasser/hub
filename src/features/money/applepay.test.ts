import { describe, expect, it } from 'vitest'
import { cardName, readAmount, readPayments } from './applepay'

describe('readAmount', () => {
  it.each([
    ['£4.20', 4.2, 'GBP'],
    ['€12,50', 12.5, 'EUR'],
    ['12,50 €', 12.5, 'EUR'],
    ['SAR 18.00', 18, 'SAR'],
    ['18.00 SAR', 18, 'SAR'],
    ['١٨٫٥٠ ر.س', 18.5, 'SAR'],
    ['$1,234.56', 1234.56, 'USD'],
    ['1.234,56 €', 1234.56, 'EUR'],
    ['£1,234', 1234, 'GBP'],
    ['-£3.10', 3.1, 'GBP'],
  ])('%s', (raw, amount, currency) => {
    expect(readAmount(raw, 'GBP')).toEqual({ amount, currency })
  })

  it('uses the main currency when there is none', () => {
    expect(readAmount('7.5', 'SAR')).toEqual({ amount: 7.5, currency: 'SAR' })
  })

  it('gives up on no number or zero', () => {
    expect(readAmount('free', 'GBP')).toBeNull()
    expect(readAmount('£0.00', 'GBP')).toBeNull()
  })
})

describe('cardName', () => {
  it('shortens cards', () => {
    expect(cardName('Revolut Metal')).toBe('Revolut')
    expect(cardName('Mada ••1234')).toBe('Mada ••1234')
    expect(cardName(undefined)).toBe('Apple Pay')
  })
})

describe('readPayments', () => {
  it('turns payments into rows with a guessed category, keeping ones with no amount', () => {
    const at = new Date(2026, 11, 7, 13, 5).getTime()
    const rows = readPayments(
      [
        { id: 'a1', merchant: 'Starbucks', amount: '£4.20', card: 'Revolut', at },
        { id: 'a2', merchant: 'Shop', amount: 'n/a', at },
      ],
      { categories: ['Food', 'Coffee', 'Other'], fallbackCurrency: 'GBP' },
    )
    expect(rows[0]).toEqual({ id: 'pay-a1', date: '2026-12-07', amount: 4.2, currency: 'GBP', description: 'Starbucks', category: 'Coffee', via: 'Revolut' })
    // iPhone sometimes sends no amount: kept at 0 so it can be filled in.
    expect(rows[1]).toMatchObject({ id: 'pay-a2', amount: 0, currency: 'GBP', description: 'Shop · amount missing', via: 'Apple Pay' })
  })
})
