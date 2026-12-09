import { describe, expect, it } from 'vitest'
import { guessCategory, keywordCategory, matchCategoryName } from './categories'
import { parseQuickAdd, readNumber } from './parse'

// Same as DEFAULT_MONEY_PREFS.categories (lib/prefs pulls in the database).
const CATS = ['Food', 'Coffee', 'Groceries', 'Transport', 'Shopping', 'Bills', 'Fun', 'Health', 'Education', 'Other']
// Monday, Dec 7 2026
const NOW = new Date(2026, 11, 7, 10, 0)

describe('readNumber', () => {
  it('reads plain, decimal and grouped numbers', () => {
    expect(readNumber('18')).toBe(18)
    expect(readNumber('32.5')).toBe(32.5)
    expect(readNumber('.5')).toBe(0.5)
    expect(readNumber('1,250.50')).toBe(1250.5)
    expect(readNumber('12,000')).toBe(12000)
    expect(readNumber('32,5')).toBe(32.5)
    expect(readNumber('abc')).toBeNaN()
    expect(readNumber('1,2,3')).toBeNaN()
  })
})

describe('parseQuickAdd', () => {
  it('reads "coffee 18" and "18 coffee"', () => {
    const a = parseQuickAdd('coffee 18', CATS, NOW)
    expect(a).toEqual({ amount: 18, note: 'coffee', category: 'Coffee', currency: undefined, date: '2026-12-07' })
    expect(parseQuickAdd('18 coffee', CATS, NOW)).toEqual(a)
  })

  it('guesses categories from keywords', () => {
    expect(parseQuickAdd('uber 32.5', CATS, NOW)).toMatchObject({ amount: 32.5, note: 'uber', category: 'Transport' })
    expect(parseQuickAdd('starbucks 21', CATS, NOW)?.category).toBe('Coffee')
    expect(parseQuickAdd('albaik 34', CATS, NOW)?.category).toBe('Food')
    expect(parseQuickAdd('netflix 45', CATS, NOW)?.category).toBe('Bills')
    expect(parseQuickAdd('nahdi 60', CATS, NOW)?.category).toBe('Health')
    expect(parseQuickAdd('udemy course 50', CATS, NOW)?.category).toBe('Education')
    expect(parseQuickAdd('steam 80', CATS, NOW)?.category).toBe('Fun')
    expect(parseQuickAdd('noon 199', CATS, NOW)?.category).toBe('Shopping')
    expect(parseQuickAdd('something 10', CATS, NOW)?.category).toBe('Other')
  })

  it('matches a category name typed in the text', () => {
    expect(parseQuickAdd('groceries 120 tamimi', CATS, NOW)).toMatchObject({ amount: 120, note: 'groceries tamimi', category: 'Groceries' })
    expect(parseQuickAdd('fun night out 200', CATS, NOW)).toMatchObject({ note: 'fun night out', category: 'Fun' })
    // A typed category name wins over a keyword.
    expect(parseQuickAdd('health uber to clinic 40', CATS, NOW)).toMatchObject({ category: 'Health', note: 'health uber to clinic' })
  })

  it('treats a leading + as money in', () => {
    expect(parseQuickAdd('+5000 salary', CATS, NOW)).toMatchObject({ amount: -5000, note: 'salary', category: 'Income' })
    expect(parseQuickAdd('salary +5,000', CATS, NOW)?.amount).toBe(-5000)
  })

  it('supports decimals and thousands', () => {
    expect(parseQuickAdd('rent 1,250.50', CATS, NOW)).toMatchObject({ amount: 1250.5, category: 'Bills' })
    expect(parseQuickAdd('lunch 45.75', CATS, NOW)?.amount).toBe(45.75)
  })

  it('picks the most likely amount when there are several numbers', () => {
    expect(parseQuickAdd('2 coffees 30', CATS, NOW)).toMatchObject({ amount: 30, note: '2 coffees' })
    expect(parseQuickAdd('18 coffee for 2', CATS, NOW)).toMatchObject({ amount: 18, note: 'coffee for 2' })
    expect(parseQuickAdd('room 2 £40', CATS, NOW)).toMatchObject({ amount: 40, currency: 'GBP' })
  })

  it('reads a typed currency and yesterday', () => {
    expect(parseQuickAdd('latte 4.5 gbp', CATS, NOW)).toMatchObject({ amount: 4.5, currency: 'GBP', note: 'latte' })
    expect(parseQuickAdd('$12 lunch', CATS, NOW)).toMatchObject({ amount: 12, currency: 'USD', category: 'Food' })
    expect(parseQuickAdd('taxi 20aed', CATS, NOW)).toMatchObject({ amount: 20, currency: 'AED' })
    expect(parseQuickAdd('dinner 90 yesterday', CATS, NOW)).toMatchObject({ date: '2026-12-06', note: 'dinner' })
    // "try" is a word, not Turkish lira.
    expect(parseQuickAdd('try new burger place 40', CATS, NOW)).toMatchObject({ currency: undefined, note: 'try new burger place' })
  })

  it('reads Arabic digits', () => {
    expect(parseQuickAdd('قهوة ١٨', CATS, NOW)?.amount).toBe(18)
  })

  it('returns null without an amount', () => {
    expect(parseQuickAdd('coffee', CATS, NOW)).toBeNull()
    expect(parseQuickAdd('', CATS, NOW)).toBeNull()
    expect(parseQuickAdd('coffee 0', CATS, NOW)).toBeNull()
  })

  it('uses the user’s categories', () => {
    const mine = ['Eating out', 'Car', 'Car wash', 'Misc']
    expect(parseQuickAdd('car wash 25', mine, NOW)).toMatchObject({ category: 'Car wash', note: 'car wash' })
    // Keyword category the user removed → Other (not in their list either, so plain 'Other').
    expect(parseQuickAdd('coffee 18', mine, NOW)?.category).toBe('Other')
  })
})

describe('categories', () => {
  it('matches whole words only', () => {
    expect(matchCategoryName('funny thing', CATS)).toBeNull()
    expect(matchCategoryName('funny fun', CATS)).toEqual({ category: 'Fun', match: 'fun', index: 6 })
  })

  it('matches keyword prefixes and whole-word keywords', () => {
    expect(keywordCategory('McDonald’s Olaya')).toBe('Food')
    expect(keywordCategory('Uber Eats')).toBe('Food')
    expect(keywordCategory('UBER *TRIP')).toBe('Transport')
    expect(keywordCategory('personal training')).toBeUndefined()
    expect(keywordCategory('Panda Retail Co')).toBe('Groceries')
    expect(keywordCategory('Apple.com/bill')).toBe('Bills')
  })

  it('knows worldwide brands as well as local shops', () => {
    expect(keywordCategory('STARBUCKS #1234 SEATTLE')).toBe('Coffee')
    expect(keywordCategory('DoorDash*Chipotle')).toBe('Food')
    expect(keywordCategory('Walmart Supercenter')).toBe('Groceries')
    expect(keywordCategory('Shell Oil 5741')).toBe('Transport')
    expect(keywordCategory('LYFT *RIDE')).toBe('Transport')
    expect(keywordCategory('eBay O*12-34567')).toBe('Shopping')
    expect(keywordCategory('Google One')).toBe('Bills')
    expect(keywordCategory('Netflix.com')).toBe('Bills')
    expect(keywordCategory('Ticketmaster')).toBe('Fun')
    expect(keywordCategory('CVS/pharmacy')).toBe('Health')
    expect(keywordCategory('Tesco Stores')).toBe('Groceries')
    expect(keywordCategory('Tamimi Markets')).toBe('Groceries')
  })

  it('falls back to Other', () => {
    expect(guessCategory('ZZZ', CATS)).toBe('Other')
  })
})
