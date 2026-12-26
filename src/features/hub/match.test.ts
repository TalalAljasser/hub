import { describe, expect, it } from 'vitest'
import { fold } from '../../lib/fold'
import { bestMatches, matches } from './match'

describe('search matching', () => {
  it('finds Arabic words however hamza and vowel marks were typed', () => {
    expect(matches(fold('احمد'), 'أحمد')).toBe(true)
    expect(matches(fold('محمد'), undefined, 'مُحَمَّد علي')).toBe(true)
    expect(matches(fold('سارة'), 'أحمد')).toBe(false)
  })

  it('ranks before cutting, so a good match found late survives', () => {
    const found = [...Array.from({ length: 100 }, (_, i) => ({ title: `Task ${i} gym` })), { title: 'Gym' }]
    const out = bestMatches(found, fold('gym'), 40)
    expect(out).toHaveLength(40)
    expect(out[0].title).toBe('Gym')
    expect(out[1].title).toBe('Task 0 gym')
  })
})
