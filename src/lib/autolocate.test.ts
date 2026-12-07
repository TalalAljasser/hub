import { describe, expect, it } from 'vitest'
import { methodForCountry } from './autolocate'

describe('methodForCountry', () => {
  it('picks the usual method', () => {
    expect(methodForCountry('SA')).toBe('UmmAlQura')
    expect(methodForCountry('gb')).toBe('MoonsightingCommittee')
    expect(methodForCountry('AE')).toBe('Dubai')
    expect(methodForCountry('FR')).toBe('MuslimWorldLeague')
  })
})
