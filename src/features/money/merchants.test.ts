import { describe, expect, it } from 'vitest'
import { batches, cachedCategory, categorySchema, merchantKey, spendingCategories, unknownMerchants } from './merchants'

describe('merchantKey', () => {
  it.each([
    ['SQ *Blue Bottle Coffee', 'blue bottle coffee'],
    ['Blue Bottle Coffee 0231', 'blue bottle coffee'],
    ['PAYPAL *SPOTIFY', 'spotify'],
    ['CRV*Costa Coffee', 'costa coffee'],
    ['SumUp *Market Stall', 'market stall'],
    ['TESCO STORES 3021 LONDON GB', 'tesco stores london'],
    ['Amazon.co.uk*AB12CD34E', 'amazon.co.uk'],
    ['UBER *EATS', 'uber eats'],
    ['Pret A Manger', 'pret a manger'],
    ['  McDonald’s   #1234 ', 'mcdonald’s'],
    ['Refund · Amazon', 'amazon'],
    ['Starbucks · amount missing', 'starbucks'],
    ['12345', ''],
  ])('%s → %s', (text, key) => {
    expect(merchantKey(text)).toBe(key)
  })
})

describe('cache helpers', () => {
  const cache = { tesco: { c: 'Groceries' }, 'blue bottle coffee': { c: 'coffee', user: 1 as const }, gone: { c: 'Deleted' } }
  const cats = ['Food', 'Coffee', 'Groceries', 'Other', 'Income']

  it('finds a remembered category in your own spelling, and skips removed ones', () => {
    expect(cachedCategory('TESCO 3021', cache, cats)).toBe('Groceries')
    expect(cachedCategory('SQ *Blue Bottle Coffee', cache, cats)).toBe('Coffee')
    expect(cachedCategory('Gone', cache, cats)).toBeUndefined()
    expect(cachedCategory(undefined, cache, cats)).toBeUndefined()
  })

  it('lists each unknown shop once', () => {
    expect(unknownMerchants(['Tesco 1', 'Lidl 22', 'LIDL 23', 'Boots · amount missing'], cache)).toEqual([
      { key: 'lidl', text: 'Lidl 22' },
      { key: 'boots', text: 'Boots' },
    ])
  })

  it('offers only spending categories, in batches', () => {
    expect(spendingCategories(cats)).toEqual(['Food', 'Coffee', 'Groceries', 'Other'])
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    const schema = categorySchema(['Food', 'Other']) as { properties: { items: { items: { properties: { category: { enum: string[] } } } } } }
    expect(schema.properties.items.items.properties.category.enum).toEqual(['Food', 'Other'])
  })
})
