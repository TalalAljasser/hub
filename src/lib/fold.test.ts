import { describe, expect, it } from 'vitest'
import { fold } from './fold'

describe('fold', () => {
  it('ignores capitals and accents', () => {
    expect(fold('Café Zoë')).toBe('cafe zoe')
  })

  it('treats the ways an Arabic word is typed alike', () => {
    expect(fold('أحمد')).toBe(fold('احمد'))
    expect(fold('إلى')).toBe(fold('الي'))
    expect(fold('مدرسة')).toBe(fold('مدرسه'))
    expect(fold('مُحَمَّد')).toBe(fold('محمد'))
    expect(fold('كتـــاب')).toBe(fold('كتاب'))
  })

  it('reads every kind of digit the same', () => {
    expect(fold('غرفة ١٢')).toBe(fold('غرفه 12'))
    expect(fold('۱۲')).toBe('12')
  })
})
