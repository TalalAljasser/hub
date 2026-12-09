import { describe, expect, it } from 'vitest'
import { guessCurrency, localeRegion } from './prefs'

describe('localeRegion', () => {
  it('reads the region from a language tag', () => {
    expect(localeRegion('en-AU')).toBe('AU')
    expect(localeRegion('fr-CA')).toBe('CA')
    expect(localeRegion('es-419')).toBe('419')
    expect(localeRegion('ar')).toBe('')
  })

  it('works out the likely region when asked', () => {
    expect(localeRegion('fr', true)).toBe('FR')
    expect(localeRegion('ja', true)).toBe('JP')
  })

  it('copes with nonsense', () => {
    expect(localeRegion('')).toBe('')
    expect(localeRegion('not a language!', true)).toBe('')
  })
})

describe('guessCurrency', () => {
  it('follows the region in the language setting first', () => {
    expect(guessCurrency('en-AU', 'America/New_York')).toBe('AUD')
    expect(guessCurrency('fr-CA', 'Europe/Paris')).toBe('CAD')
    expect(guessCurrency('ar-EG', 'UTC')).toBe('EGP')
    expect(guessCurrency('de-AT', '')).toBe('EUR')
    expect(guessCurrency('ja-JP', 'UTC')).toBe('JPY')
  })

  it('uses the time zone when the language names no region', () => {
    expect(guessCurrency('ar', 'Asia/Dubai')).toBe('AED')
    expect(guessCurrency('en', 'Europe/Dublin')).toBe('EUR')
    expect(guessCurrency('es', 'America/Mexico_City')).toBe('MXN')
    expect(guessCurrency('en', 'Australia/Sydney')).toBe('AUD')
  })

  it('then the language’s likely region, then US dollars', () => {
    expect(guessCurrency('fr', 'UTC')).toBe('EUR')
    expect(guessCurrency('ko', '')).toBe('KRW')
    expect(guessCurrency('es-419', 'America/Bogota')).toBe('COP')
    expect(guessCurrency('es-419', 'UTC')).toBe('USD')
    expect(guessCurrency('', '')).toBe('USD')
    expect(guessCurrency('zz', 'Etc/GMT+5')).toBe('USD')
  })
})
