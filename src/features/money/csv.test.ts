import { describe, expect, it } from 'vitest'
import type { Expense } from '../../types'
import {
  SKIP_INTERNAL,
  SKIP_NOT_COMPLETED,
  currencyOfAmount,
  detectDateOrder,
  dropPreamble,
  guessMapping,
  importId,
  isRevolut,
  matchTyped,
  parseAmount,
  parseCsv,
  parseDate,
  previewStats,
  readGeneric,
  readRevolut,
} from './csv'

const CATS = ['Food', 'Coffee', 'Groceries', 'Transport', 'Shopping', 'Bills', 'Fun', 'Health', 'Education', 'Other']

describe('parseCsv', () => {
  it('splits simple rows', () => {
    expect(parseCsv('a,b,c\n1,2,3\n')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ])
  })

  it('handles quoted fields with commas, quotes and line breaks', () => {
    const text = 'name,note,amount\r\n"Tamimi, Olaya","He said ""hi""",-12.50\r\n"Two\nlines",x,"1,250.00"\r\n'
    expect(parseCsv(text)).toEqual([
      ['name', 'note', 'amount'],
      ['Tamimi, Olaya', 'He said "hi"', '-12.50'],
      ['Two\nlines', 'x', '1,250.00'],
    ])
  })

  it('drops blank lines, strips a BOM and keeps empty cells', () => {
    expect(parseCsv('﻿a,b\n\n1,\n,2\n')).toEqual([
      ['a', 'b'],
      ['1', ''],
      ['', '2'],
    ])
  })

  it('detects semicolons and tabs', () => {
    expect(parseCsv('date;amount\n01.12.2026;"3,99"')).toEqual([
      ['date', 'amount'],
      ['01.12.2026', '3,99'],
    ])
    expect(parseCsv('a\tb\n1\t2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })
})

describe('values', () => {
  it('reads amounts', () => {
    expect(parseAmount('-12.50')).toBe(-12.5)
    expect(parseAmount('1,250.50')).toBe(1250.5)
    expect(parseAmount('1.250,50')).toBe(1250.5)
    expect(parseAmount('3,99')).toBe(3.99)
    expect(parseAmount('1,250')).toBe(1250)
    expect(parseAmount('(12.50)')).toBe(-12.5)
    expect(parseAmount('12.50-')).toBe(-12.5)
    expect(parseAmount('SAR -1,200.00')).toBe(-1200)
    expect(parseAmount('€ 3.50')).toBe(3.5)
    expect(parseAmount('١٢٫٥')).toBe(12.5)
    expect(parseAmount('0,500')).toBe(0.5)
    expect(parseAmount('-0,750')).toBe(-0.75)
    expect(parseAmount('')).toBeNaN()
    expect(parseAmount('n/a')).toBeNaN()
  })

  it('reads dates', () => {
    expect(parseDate('2026-12-06 10:23:45')).toBe('2026-12-06')
    expect(parseDate('2026-12-06T10:23:45Z')).toBe('2026-12-06')
    expect(parseDate('06/12/2026')).toBe('2026-12-06')
    expect(parseDate('12/31/2026', 'mdy')).toBe('2026-12-31')
    expect(parseDate('6.12.26')).toBe('2026-12-06')
    expect(parseDate('6 Dec 2026')).toBe('2026-12-06')
    expect(parseDate('Dec 6, 2026')).toBe('2026-12-06')
    expect(parseDate('31/02/2026')).toBeNull()
    expect(parseDate('hello')).toBeNull()
  })

  it('detects month-first dates', () => {
    expect(detectDateOrder(['01/02/2026', '12/31/2026'])).toBe('mdy')
    expect(detectDateOrder(['31/12/2026', '01/02/2026'])).toBe('dmy')
    expect(detectDateOrder(['01/02/2026'])).toBe('dmy')
  })
})

const REVOLUT = `Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance
CARD_PAYMENT,Current,2026-11-02 09:12:01,2026-11-03 10:00:00,Starbucks,-18.00,0.00,SAR,COMPLETED,982.00
CARD_PAYMENT,Current,2026-11-04 12:00:00,2026-11-05 08:00:00,"Tamimi Markets, Olaya",-120.50,0.00,SAR,COMPLETED,861.50
TOPUP,Current,2026-11-01 08:00:00,2026-11-01 08:00:01,Top-Up by *1234,1000.00,0.00,SAR,COMPLETED,1000.00
EXCHANGE,Current,2026-11-06 08:00:00,2026-11-06 08:00:00,Exchanged to GBP,-100.00,0.00,SAR,COMPLETED,761.50
TRANSFER,Current,2026-11-07 08:00:00,2026-11-07 08:00:00,To pocket SAR Holiday,-50.00,0.00,SAR,COMPLETED,711.50
CARD_PAYMENT,Current,2026-11-08 08:00:00,,Uber,-32.50,0.00,SAR,PENDING,
ATM,Current,2026-11-09 08:00:00,2026-11-09 08:00:00,Cash at ATM,-200.00,2.50,GBP,COMPLETED,10.00
CARD_REFUND,Current,2026-11-10 08:00:00,2026-11-10 09:00:00,Amazon,45.00,0.00,SAR,COMPLETED,756.50
CARD_PAYMENT,Current,2026-11-11 08:00:00,2026-11-11 09:00:00,Starbucks,-18.00,0.00,SAR,COMPLETED,738.50
CARD_PAYMENT,Current,2026-11-11 10:00:00,2026-11-11 11:00:00,Starbucks,-18.00,0.00,SAR,COMPLETED,720.50
`

describe('Revolut', () => {
  const rows = parseCsv(REVOLUT)

  it('recognises the header', () => {
    expect(isRevolut(rows[0])).toBe(true)
    expect(isRevolut(['Date', 'Description', 'Amount'])).toBe(false)
  })

  it('reads completed spending as positive, refunds as money in, fees as spending', () => {
    const r = readRevolut(rows, { includeInternal: false, categories: CATS, fallbackCurrency: 'SAR' })
    expect(r.rows.map((x) => [x.date, x.amount, x.currency, x.description, x.category])).toEqual([
      ['2026-11-03', 18, 'SAR', 'Starbucks', 'Coffee'],
      ['2026-11-05', 120.5, 'SAR', 'Tamimi Markets, Olaya', 'Groceries'],
      ['2026-11-09', 202.5, 'GBP', 'Cash at ATM', 'Other'],
      ['2026-11-10', -45, 'SAR', 'Amazon', 'Shopping'],
      ['2026-11-11', 18, 'SAR', 'Starbucks', 'Coffee'],
      ['2026-11-11', 18, 'SAR', 'Starbucks', 'Coffee'],
    ])
    expect(r.skipped).toEqual(
      expect.arrayContaining([
        { reason: SKIP_NOT_COMPLETED, count: 1 },
        { reason: SKIP_INTERNAL, count: 3 },
      ]),
    )
  })

  it('can include top-ups, exchanges and pocket moves', () => {
    const r = readRevolut(rows, { includeInternal: true, categories: CATS, fallbackCurrency: 'SAR' })
    expect(r.rows).toHaveLength(9)
    expect(r.rows.find((x) => x.description.startsWith('Top-Up'))?.amount).toBe(-1000)
  })

  it('gives stable, unique ids', () => {
    const a = readRevolut(rows, { includeInternal: false, categories: CATS, fallbackCurrency: 'SAR' }).rows
    const b = readRevolut(parseCsv(REVOLUT), { includeInternal: false, categories: CATS, fallbackCurrency: 'SAR' }).rows
    expect(a.map((x) => x.id)).toEqual(b.map((x) => x.id))
    expect(new Set(a.map((x) => x.id)).size).toBe(a.length)
    // Private (lib/privateId.ts), so two people importing the same coffee don't clash.
    expect(a[0].id).toMatch(/^#imp-[a-z0-9]+$/)
    expect(importId('2026-11-03', 18, ' Starbucks ', 'sar')).toBe(importId('2026-11-03', 18, 'starbucks', 'SAR'))
    expect(importId('2026-11-03', 18, 'Starbucks', 'SAR', 1)).not.toBe(importId('2026-11-03', 18, 'Starbucks', 'SAR'))
  })
})

describe('generic CSV', () => {
  it('guesses columns from the header and reads rows', () => {
    const rows = parseCsv(`Date,Details,Amount,Balance
06/12/2026,STARBUCKS RIYADH,-18.00,900.00
05/12/2026,"SALARY, ACME",5000.00,918.00
31/11/2026,bad date,-1,0
04/12/2026,Uber trip,-32.50,-4082.00
`)
    const map = guessMapping(rows)
    expect(map).toEqual({ hasHeader: true, date: 0, description: 1, amount: 2, moneyIn: -1, currency: -1, spendingNegative: true })
    const r = readGeneric(rows, map, { categories: CATS, fallbackCurrency: 'SAR' })
    expect(r.rows.map((x) => [x.date, x.amount, x.currency, x.category])).toEqual([
      ['2026-12-06', 18, 'SAR', 'Coffee'],
      ['2026-12-05', -5000, 'SAR', 'Other'],
      ['2026-12-04', 32.5, 'SAR', 'Transport'],
    ])
    expect(r.skipped).toEqual([{ reason: 'No readable date or amount', count: 1 }])
  })

  it('reads separate money out / money in columns', () => {
    const rows = parseCsv(`Posting Date,Description,Debit,Credit,Currency
2026-12-01,Panda,250.00,,SAR
2026-12-02,Transfer in,,1000.00,SAR
2026-12-03,Netflix,9.99,,USD
`)
    const map = guessMapping(rows)
    expect(map).toMatchObject({ date: 0, description: 1, amount: 2, moneyIn: 3, currency: 4 })
    const r = readGeneric(rows, map, { categories: CATS, fallbackCurrency: 'SAR' })
    expect(r.rows.map((x) => [x.amount, x.currency, x.category])).toEqual([
      [250, 'SAR', 'Groceries'],
      [-1000, 'SAR', 'Other'],
      [9.99, 'USD', 'Bills'],
    ])
  })

  it('handles files without a header and spending shown positive', () => {
    const rows = parseCsv('2026-12-01,coffee shop,18\n2026-12-02,lunch,45\n')
    const map = guessMapping(rows)
    expect(map.hasHeader).toBe(false)
    expect(map.date).toBe(0)
    expect(map.amount).toBe(2)
    expect(map.description).toBe(1)
    expect(map.spendingNegative).toBe(false)
    const r = readGeneric(rows, map, { categories: CATS, fallbackCurrency: 'SAR' })
    expect(r.rows.map((x) => x.amount)).toEqual([18, 45])
  })

  it('picks the description, not the transaction type or id (Lloyds, Nationwide, Monzo, Starling)', () => {
    const lloyds = parseCsv(`Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance
06/12/2026,DEB,'30-00-00,12345678,TESCO STORES 1234,12.50,,987.50
`)
    const map = guessMapping(lloyds)
    expect(map).toMatchObject({ date: 0, description: 4, amount: 5, moneyIn: 6 })
    // Plain numbers: the main currency, unless the statement's currency is picked.
    expect(map.fixedCurrency).toBeUndefined()
    expect(readGeneric(lloyds, map, { categories: CATS, fallbackCurrency: 'SAR' }).rows[0].currency).toBe('SAR')
    expect(readGeneric(lloyds, { ...map, fixedCurrency: 'GBP' }, { categories: CATS, fallbackCurrency: 'SAR' }).rows[0]).toMatchObject({
      currency: 'GBP',
      amount: 12.5,
      description: 'TESCO STORES 1234',
    })
    const monzo = parseCsv(`Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Local amount,Local currency,Notes and #tags,Address,Receipt,Description,Category split,Money Out,Money In
tx_0001,06/12/2026,10:00:00,Card payment,Pret A Manger,,Eating out,-4.50,GBP,-4.50,GBP,,,,PRET A MANGER LONDON,,-4.50,
`)
    expect(guessMapping(monzo)).toMatchObject({ date: 1, description: 14, amount: 16, moneyIn: 17, currency: 8 })
    const starling = parseCsv(`Date,Counter Party,Reference,Type,Amount (GBP),Balance (GBP),Spending Category,Notes
06/12/2026,Sainsbury's,SAINSBURYS S/MKTS,CONTACTLESS,-23.10,500.00,GROCERIES,
`)
    expect(guessMapping(starling)).toMatchObject({ date: 0, description: 1, amount: 4 })
  })

  it('skips the account lines some banks put above the table (Nationwide)', () => {
    const rows = dropPreamble(
      parseCsv(`"Account Name:","FlexStudent ****1234"
"Account Balance:","£1,234.56"
"Available Balance: ","£1,234.56"

"Date","Transaction type","Description","Paid out","Paid in","Balance"
"06 Dec 2026","Contactless Payment","TFL TRAVEL CH","£2.80","","£1,234.56"
"05 Dec 2026","Bank credit","STUDENT LOAN","","£3,000.00","£1,237.36"
`),
    )
    expect(rows[0][0]).toBe('Date')
    const map = guessMapping(rows)
    expect(map).toMatchObject({ hasHeader: true, date: 0, description: 2, amount: 3, moneyIn: 4 })
    // The £ in the amounts says it's in pounds, whatever the main currency.
    expect(map.fixedCurrency).toBe('GBP')
    const r = readGeneric(rows, map, { categories: CATS, fallbackCurrency: 'SAR' })
    expect(r.rows.map((x) => [x.date, x.amount, x.currency, x.description])).toEqual([
      ['2026-12-06', 2.8, 'GBP', 'TFL TRAVEL CH'],
      ['2026-12-05', -3000, 'GBP', 'STUDENT LOAN'],
    ])
    // Files without a preamble, or with a trailing empty cell, are left alone.
    const plain = parseCsv('Date,Description,Amount\n06/12/2026,Tesco,-12.50,\n05/12/2026,Boots,-3.00,\n')
    expect(dropPreamble(plain)).toEqual(plain)
    const bare = parseCsv('06/12/2026,Tesco,-12.50,\n05/12/2026,Boots,-3.00,9.00\n')
    expect(dropPreamble(bare)).toEqual(bare)
  })

  it('reads the currency an amount is written in', () => {
    expect(currencyOfAmount('£2.80')).toBe('GBP')
    expect(currencyOfAmount('-€3,99')).toBe('EUR')
    expect(currencyOfAmount('GBP 12.50')).toBe('GBP')
    expect(currencyOfAmount('12.50 sar')).toBe('SAR')
    expect(currencyOfAmount('$4')).toBe('USD')
    expect(currencyOfAmount('12.50')).toBeUndefined()
    expect(currencyOfAmount('12.50 CR')).toBeUndefined()
  })

  it('reads Arabic headers', () => {
    const rows = parseCsv('التاريخ,البيان,مدين,دائن\n2026-12-01,بنده,50,\n')
    expect(guessMapping(rows)).toMatchObject({ hasHeader: true, date: 0, description: 1, amount: 2, moneyIn: 3 })
  })
})

describe('preview', () => {
  const rows = readRevolut(parseCsv(REVOLUT), { includeInternal: false, categories: CATS, fallbackCurrency: 'SAR' }).rows

  it('counts, spans and totals per currency', () => {
    expect(previewStats(rows)).toEqual({
      count: 6,
      from: '2026-11-03',
      to: '2026-11-11',
      totals: [
        { currency: 'GBP', spent: 202.5, income: 0 },
        { currency: 'SAR', spent: 174.5, income: 45 },
      ],
    })
  })

  it('spots rows already typed in by hand', () => {
    const typed: Expense[] = [
      { id: 'm1', amount: 18, currency: 'SAR', category: 'Coffee', date: '2026-11-02', source: 'manual', createdAt: 0, updatedAt: 0 },
      { id: 'm2', amount: 18, currency: 'SAR', category: 'Coffee', date: '2026-11-20', source: 'manual', createdAt: 0, updatedAt: 0 },
      { id: 'm3', amount: 120.5, currency: 'SAR', category: 'Groceries', date: '2026-11-05', source: 'import', createdAt: 0, updatedAt: 0 },
    ]
    const hits = matchTyped(rows, typed)
    expect([...hits]).toEqual([rows[0].id])
  })

  it('also spots rows logged from Apple Pay', () => {
    const paid: Expense[] = [
      { id: 'pay-x', amount: 120.5, currency: 'SAR', category: 'Groceries', date: '2026-11-05', source: 'import', via: 'Mada', createdAt: 0, updatedAt: 0 },
    ]
    const hit = rows.find((r) => r.amount === 120.5 && r.currency === 'SAR')!
    expect([...matchTyped(rows, paid)]).toEqual([hit.id])
  })

  it('allows a few days between an Apple Pay tap and the statement, and picks the closest', () => {
    // Tapped on the 2nd, settled (statement date) on the 5th.
    const paid: Expense[] = [
      { id: 'pay-a', amount: 120.5, currency: 'SAR', category: 'Groceries', date: '2026-11-02', source: 'import', via: 'Revolut', createdAt: 0, updatedAt: 0 },
    ]
    const hit = rows.find((r) => r.amount === 120.5)!
    expect([...matchTyped(rows, paid)]).toEqual([hit.id])
    // Typed by hand: still within a day only.
    expect([...matchTyped(rows, [{ ...paid[0], id: 'm', source: 'manual' }])]).toEqual([])
    // Two coffees on the 11th, two taps on the 10th and 11th: both rows match, each to one tap.
    const taps: Expense[] = ['2026-11-10', '2026-11-11'].map((date, i) => ({
      id: `pay-${i}`, amount: 18, currency: 'SAR', category: 'Coffee', date, source: 'import' as const, createdAt: 0, updatedAt: 0,
    }))
    const coffees = rows.filter((r) => r.date === '2026-11-11')
    expect(matchTyped(coffees, taps)).toEqual(new Set(coffees.map((c) => c.id)))
  })
})

describe('awkward bank columns', () => {
  it('never takes Value Date for the amount', () => {
    const rows = parseCsv('Date,Value Date,Description,Amount\n01/12/2026,02/12/2026,Tesco,-12.50\n03/12/2026,04/12/2026,Uber,-8.00\n')
    expect(guessMapping(rows)).toMatchObject({ date: 0, description: 2, amount: 3 })
  })
  it('reads one Debit/Credit column as a direction, not two amounts', () => {
    const rows = parseCsv('Date,Description,Debit/Credit,Amount\n01/12/2026,Tesco,Debit,12.50\n03/12/2026,Uber,Debit,8.00\n')
    expect(guessMapping(rows)).toMatchObject({ amount: 3, moneyIn: -1 })
  })
})
