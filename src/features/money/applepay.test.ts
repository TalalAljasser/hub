import { describe, expect, it } from 'vitest'
import { cardName, currencyOf, isNegativeAmount, isRefund, readAmount, readPayments } from './applepay'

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
  ])('%s', (raw, amount, currency) => {
    expect(readAmount(raw, 'GBP')).toEqual({ amount, currency, negative: false })
  })

  it.each([
    ['-£3.10', 3.1, 'GBP'],
    ['£-3.10', 3.1, 'GBP'],
    ['−SAR 18', 18, 'SAR'],
    ['3.10-', 3.1, 'GBP'],
    ['(£3.10)', 3.1, 'GBP'],
    ['£3.10 CR', 3.1, 'GBP'],
  ])('reads %s as a minus (money back)', (raw, amount, currency) => {
    expect(readAmount(raw, 'GBP')).toEqual({ amount, currency, negative: true })
  })

  it('uses the main currency when there is none', () => {
    expect(readAmount('7.5', 'SAR')).toEqual({ amount: 7.5, currency: 'SAR', negative: false })
  })

  it.each([
    ['US$4.20', 'USD'],
    ['C$4.20', 'CAD'],
    ['A$ 12', 'AUD'],
    ['NZ$9', 'NZD'],
    ['HK$88', 'HKD'],
    ['S$5', 'SGD'],
    ['R$ 10,50', 'BRL'],
    ['₩5,000', 'KRW'],
    ['₽300', 'RUB'],
    ['₪40', 'ILS'],
    ['฿120', 'THB'],
    ['25 zł', 'PLN'],
    ['RM12.50', 'MYR'],
    ['CN¥30', 'CNY'],
    ['E£150', 'EGP'],
    ['د.إ 20', 'AED'],
    ['5 د.ك', 'KWD'],
    ['CHF 4.50', 'CHF'],
  ])('knows the sign in %s', (raw, currency) => {
    expect(currencyOf(raw, 'GBP')).toBe(currency)
  })

  it('reads a sign several currencies share as your own currency when it is one of them', () => {
    expect(currencyOf('$4.20', 'CAD')).toBe('CAD')
    expect(currencyOf('$4.20', 'AUD')).toBe('AUD')
    expect(currencyOf('$4.20', 'GBP')).toBe('USD')
    expect(currencyOf('¥500', 'CNY')).toBe('CNY')
    expect(currencyOf('¥500', 'EUR')).toBe('JPY')
    expect(currencyOf('45 kr', 'NOK')).toBe('NOK')
    expect(currencyOf('45 kr', 'EUR')).toBe('SEK')
  })

  it('gives up on no number or zero', () => {
    expect(readAmount('free', 'GBP')).toBeNull()
    expect(readAmount('£0.00', 'GBP')).toBeNull()
  })
})

describe('cardName', () => {
  it('shortens cards', () => {
    expect(cardName('Revolut Metal')).toBe('Revolut')
    expect(cardName('Amex Platinum')).toBe('Amex')
    expect(cardName('Metal')).toBe('Metal')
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

  it('counts refunds as money in, not spending', () => {
    const at = new Date(2026, 11, 7, 13, 5).getTime()
    const opts = { categories: ['Coffee', 'Shopping', 'Other'], fallbackCurrency: 'GBP' }
    const rows = readPayments(
      [
        { id: 'r1', merchant: 'Amazon', amount: '-£12.99', at },
        { id: 'r2', merchant: 'Refund: Starbucks', amount: '£4.20', at },
        { id: 'r3', merchant: 'Zara', amount: '£30', type: 'Refund', at },
        { id: 'r4', merchant: 'Zara', amount: '£30', type: 'Purchase', at },
      ],
      opts,
    )
    expect(rows[0]).toMatchObject({ amount: -12.99, description: 'Refund · Amazon', category: 'Shopping' })
    expect(rows[1]).toMatchObject({ amount: -4.2, description: 'Refund · Starbucks', category: 'Coffee' })
    expect(rows[2]).toMatchObject({ amount: -30, description: 'Refund · Zara' })
    expect(rows[3]).toMatchObject({ amount: 30, description: 'Zara' })
  })
})

describe('isNegativeAmount and isRefund', () => {
  it('spots minus amounts without mistaking ordinary ones', () => {
    expect(isNegativeAmount('£4.20')).toBe(false)
    expect(isNegativeAmount('SAR 1,250.00')).toBe(false)
    expect(isNegativeAmount('–£4.20')).toBe(true)
  })

  it('spots refunds by type or shop text', () => {
    expect(isRefund({ merchant: 'Tesco', type: 'Refund' })).toBe(true)
    expect(isRefund({ merchant: 'Tesco', type: 'Credit' })).toBe(true)
    expect(isRefund({ merchant: 'Tesco', type: 'Payment' })).toBe(false)
    expect(isRefund({ merchant: 'Returned: H&M' })).toBe(true)
    expect(isRefund({ merchant: 'Pret A Manger' })).toBe(false)
  })
})

describe('dots between thousands', () => {
  it('reads rupiah, and keeps three-decimal dinars', () => {
    expect(readAmount('IDR 50.000', 'GBP')?.amount).toBe(50000)
    expect(readAmount('IDR 1.250.000', 'GBP')?.amount).toBe(1250000)
    expect(readAmount('KWD 1.250', 'GBP')?.amount).toBe(1.25)
  })
})
