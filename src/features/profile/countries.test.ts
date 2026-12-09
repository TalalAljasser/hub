import { describe, expect, it } from 'vitest'
import { countryCodes, countryForTimeZone, countryName, countryOptions, currencyForCountry, currencyName, currencyOptions } from './countries'

describe('currencyForCountry', () => {
  it('knows the usual currency', () => {
    expect(currencyForCountry('GB')).toBe('GBP')
    expect(currencyForCountry('sa')).toBe('SAR')
    expect(currencyForCountry('DE')).toBe('EUR')
    expect(currencyForCountry('JP')).toBe('JPY')
    expect(currencyForCountry('ZZ')).toBeUndefined()
  })

  it('uses real ISO codes', () => {
    for (const c of countryCodes()) {
      expect(c).toMatch(/^[A-Z]{2}$/)
      expect(currencyForCountry(c)).toMatch(/^[A-Z]{3}$/)
    }
  })
})

describe('countryForTimeZone', () => {
  it('finds the country of a time zone', () => {
    expect(countryForTimeZone('Europe/Paris')).toBe('FR')
    expect(countryForTimeZone('Asia/Tokyo')).toBe('JP')
    expect(countryForTimeZone('America/Los_Angeles')).toBe('US')
    expect(countryForTimeZone('Asia/Calcutta')).toBe('IN')
    expect(countryForTimeZone('America/Argentina/Salta')).toBe('AR')
    expect(countryForTimeZone('America/Indiana/Knox')).toBe('US')
  })

  it('gives nothing for zones that aren’t one country', () => {
    expect(countryForTimeZone('UTC')).toBe('')
    expect(countryForTimeZone('Etc/GMT+3')).toBe('')
    expect(countryForTimeZone('')).toBe('')
  })

  it('covers most zones, and only names countries it has a currency for', () => {
    const zones = Intl.supportedValuesOf('timeZone')
    const found = zones.map(countryForTimeZone).filter(Boolean)
    for (const c of found) expect(currencyForCountry(c)).toMatch(/^[A-Z]{3}$/)
    expect(found.length / zones.length).toBeGreaterThan(0.9)
  })
})

describe('countryName', () => {
  it('names countries, falling back to the code', () => {
    expect(countryName('FR')).toMatch(/France/)
    expect(countryName('')).toBe('')
  })

  it('sorts the picker by name', () => {
    const list = countryOptions()
    expect(list.length).toBeGreaterThan(200)
    const names = list.map((c) => c.name)
    expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names)
  })
})

describe('currencyOptions', () => {
  it('puts the chosen one first, without repeats', () => {
    const list = currencyOptions('jpy', 'GBP')
    expect(list[0]).toBe('JPY')
    expect(list[1]).toBe('GBP')
    expect(new Set(list).size).toBe(list.length)
    expect(list).toContain('NZD')
  })
})

describe('currencyName', () => {
  it('names every currency in the list, even newer ones', () => {
    expect(currencyName('gbp')).toMatch(/pound/i)
    expect(currencyName('SLE')).toMatch(/leone/i)
    expect(currencyName('XCG')).toMatch(/guilder/i)
    expect(currencyName('')).toBe('')
  })
})
