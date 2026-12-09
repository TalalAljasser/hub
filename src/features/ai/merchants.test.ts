import { beforeEach, describe, expect, it, vi } from 'vitest'
import { categoriseMerchants, chunk, mapMerchantAnswers, merchantSchema, spreadToSpellings, uniqueMerchants } from './merchants'

const { aiJson } = vi.hoisted(() => ({ aiJson: vi.fn() }))
vi.mock('../../lib/ai', () => ({
  aiJson,
  dataBlock: (tag: string, value: string) => `<${tag}>\n${value}\n</${tag}>`,
}))

const cats = ['Groceries', 'Transport', 'Other']

describe('helpers', () => {
  it('keeps unique names in order', () => {
    expect(uniqueMerchants([' TESCO ', 'tesco', '', 'Uber', 'TESCO'])).toEqual(['TESCO', 'Uber'])
  })
  it('chunks', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })
  it('limits categories to the user’s own in the schema', () => {
    expect(merchantSchema(cats).properties.items.items.properties.category.enum).toEqual(cats)
  })
  it('maps numbered answers back to names, dropping unknowns', () => {
    const out = mapMerchantAnswers(
      ['Tesco', 'Uber'],
      {
        items: [
          { n: 1, category: 'groceries' },
          { n: 2, category: 'Flights' },
          { n: 7, category: 'Other' },
          { n: 1, category: 'Other' },
        ],
      },
      cats,
    )
    expect(out).toEqual({ Tesco: 'Groceries' })
  })
  it('gives every spelling the same answer', () => {
    expect(spreadToSpellings({ Tesco: 'Groceries' }, ['TESCO', ' tesco ', 'Uber'])).toEqual({ TESCO: 'Groceries', tesco: 'Groceries' })
  })
})

describe('categoriseMerchants', () => {
  beforeEach(() => {
    aiJson.mockReset()
  })

  it('asks in batches and returns a category per merchant', async () => {
    const names = Array.from({ length: 85 }, (_, i) => `Shop ${i + 1}`)
    aiJson.mockImplementation(async ({ prompt }: { prompt: string }) => {
      const count = (prompt.match(/^\d+\. /gm) ?? []).length
      return { items: Array.from({ length: count }, (_, i) => ({ n: i + 1, category: 'Other' })) }
    })
    const out = await categoriseMerchants(names, cats)
    expect(aiJson).toHaveBeenCalledTimes(2)
    expect(aiJson.mock.calls[0][0]).toMatchObject({ effort: 'low' })
    expect(Object.keys(out)).toHaveLength(85)
    expect(out['Shop 85']).toBe('Other')
  })

  it('does nothing without merchants or categories', async () => {
    expect(await categoriseMerchants([], cats)).toEqual({})
    expect(await categoriseMerchants(['Tesco'], [])).toEqual({})
    expect(aiJson).not.toHaveBeenCalled()
  })

  it('passes on errors', async () => {
    aiJson.mockRejectedValue(new Error('No Claude key'))
    await expect(categoriseMerchants(['Tesco'], cats)).rejects.toThrow('No Claude key')
  })
})
