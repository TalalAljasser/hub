import { describe, expect, it } from 'vitest'
import type { Expense } from '../../types'
import { SKIP_DUPLICATE, SKIP_PENDING, bankId, defaultBankCountry, isInternalBank, readBank, type BankTx } from './bank'
import { SKIP_INTERNAL } from './csv'

const CATS = ['Food', 'Coffee', 'Groceries', 'Transport', 'Shopping', 'Other']

function tx(p: Partial<BankTx>): BankTx {
  return { id: 'ref1', account: 'acc1', date: '2026-12-01', amount: 12.5, currency: 'GBP', description: 'Tesco', booked: true, ...p }
}

function expense(p: Partial<Expense>): Expense {
  return { id: 'e1', amount: 12.5, currency: 'GBP', category: 'Other', date: '2026-12-01', source: 'manual', createdAt: 0, updatedAt: 0, ...p }
}

describe('bankId', () => {
  it('is stable and differs per account', () => {
    expect(bankId(tx({}))).toBe(bankId(tx({ amount: 99 })))
    expect(bankId(tx({}))).not.toBe(bankId(tx({ account: 'acc2' })))
    expect(bankId(tx({}))).toMatch(/^bank-[a-z0-9]+$/)
  })
})

describe('isInternalBank', () => {
  it('spots exchanges, top-ups and pocket moves', () => {
    expect(isInternalBank('Exchanged to EUR')).toBe(true)
    expect(isInternalBank('Top-Up by *1234')).toBe(true)
    expect(isInternalBank('Apple Pay top-up by *4321')).toBe(true)
    expect(isInternalBank('To pocket GBP Holiday')).toBe(true)
    expect(isInternalBank('Pret A Manger')).toBe(false)
  })
})

describe('readBank', () => {
  it('turns booked transactions into rows with a guessed category', () => {
    const { rows, skipped } = readBank([tx({ description: 'Starbucks', amount: 4.2 }), tx({ id: 'r2', amount: -100, description: 'Salary' })], {
      categories: CATS,
      existing: [],
    })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ amount: 4.2, currency: 'GBP', description: 'Starbucks', date: '2026-12-01' })
    expect(rows[0].id).toBe(bankId(tx({})))
    expect(rows[1].amount).toBe(-100)
    expect(skipped).toEqual([])
  })

  it('waits for pending ones and leaves out internal moves', () => {
    const { rows, skipped } = readBank([tx({ booked: false }), tx({ id: 'r2', description: 'Exchanged to EUR' }), tx({ id: 'r3' })], {
      categories: CATS,
      existing: [],
    })
    expect(rows.map((r) => r.id)).toEqual([bankId(tx({ id: 'r3' }))])
    expect(skipped).toEqual([
      { reason: SKIP_PENDING, count: 1 },
      { reason: SKIP_INTERNAL, count: 1 },
    ])
  })

  it('knows a payment from before the bank was linked again', () => {
    const old = expense({ id: 'bank-old', source: 'import', via: 'Revolut' })
    const opts = { categories: CATS, existing: [old], via: 'Revolut' }
    expect(readBank([tx({})], opts)).toEqual({ rows: [], skipped: [{ reason: SKIP_DUPLICATE, count: 1 }] })
    // A second one that day is new, and so is the same amount at another bank or on another day.
    expect(readBank([tx({}), tx({ id: 'r2' })], opts).rows).toHaveLength(1)
    expect(readBank([tx({})], { ...opts, via: 'Monzo' }).rows).toHaveLength(1)
    expect(readBank([tx({ date: '2026-12-02' })], opts).rows).toHaveLength(1)
    // One this sync still has is itself, not an old copy.
    const mine = expense({ id: bankId(tx({})), source: 'import', via: 'Revolut' })
    expect(readBank([tx({}), tx({ id: 'r2' })], { ...opts, existing: [mine] }).rows.map((r) => r.id)).toContain(bankId(tx({ id: 'r2' })))
  })

  it('doesn’t add what you typed in by hand (within a day)', () => {
    const typed = expense({ date: '2026-11-30' })
    const { rows, skipped } = readBank([tx({}), tx({ id: 'r2' })], { categories: CATS, existing: [typed] })
    // One of the two £12.50s matches the typed one; the other is new.
    expect(rows).toHaveLength(1)
    expect(skipped).toEqual([{ reason: SKIP_DUPLICATE, count: 1 }])
  })

  it('doesn’t add what came from a CSV statement (within 3 days)', () => {
    const fromCsv = expense({ id: 'imp-abc', source: 'import', date: '2026-12-04' })
    expect(readBank([tx({})], { categories: CATS, existing: [fromCsv] }).rows).toHaveLength(0)
    const tooFar = expense({ id: 'imp-abc', source: 'import', date: '2026-12-06' })
    expect(readBank([tx({})], { categories: CATS, existing: [tooFar] }).rows).toHaveLength(1)
  })

  it('keeps rows already imported from the bank (the store skips them by id)', () => {
    const mine = expense({ id: bankId(tx({})), source: 'import', via: 'Revolut' })
    const { rows } = readBank([tx({})], { categories: CATS, existing: [mine] })
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe(mine.id)
  })

  it('ignores a different amount or currency', () => {
    const typed = expense({ amount: 12.49 })
    expect(readBank([tx({})], { categories: CATS, existing: [typed] }).rows).toHaveLength(1)
    const eur = expense({ currency: 'EUR' })
    expect(readBank([tx({})], { categories: CATS, existing: [eur] }).rows).toHaveLength(1)
  })
})

describe('defaultBankCountry', () => {
  it('starts on where you live, else the device’s region, when the bank link reaches it', () => {
    expect(defaultBankCountry('fr', 'en-US')).toBe('FR')
    expect(defaultBankCountry('', 'de-DE')).toBe('DE')
    expect(defaultBankCountry('US', 'en-GB')).toBe('GB')
    expect(defaultBankCountry('SA', 'ar-SA')).toBeUndefined()
    expect(defaultBankCountry(undefined, 'en')).toBeUndefined()
  })
})

describe('shops that sound like transfers', () => {
  it('counts them as spending', () => {
    expect(isInternalBank('VODAFONE TOP-UP')).toBe(false)
    expect(isInternalBank('THE POCKET CAFE')).toBe(false)
    expect(isInternalBank('Top-up by *1234')).toBe(true)
    expect(isInternalBank('To pocket GBP Holiday')).toBe(true)
  })
})
