import { afterEach, describe, expect, it, vi } from 'vitest'
import { cityFromTimeZone, distanceKm, nearestPlace, parseGeocode, pickForTimeZone, placeAt, placeHere, placeLabel, typedCoordinate, type Place } from './places'

const SAMPLE = {
  results: [
    { id: 1, name: 'London', latitude: 51.50853, longitude: -0.12574, country_code: 'GB', admin1: 'England', timezone: 'Europe/London' },
    { id: 2, name: 'London', latitude: 42.98339, longitude: -81.23304, country_code: 'CA', admin1: 'Ontario', timezone: 'America/Toronto' },
    { id: 3, name: 'Broken', latitude: 'x', longitude: 1 },
  ],
}

describe('parseGeocode', () => {
  it('reads places and skips broken ones', () => {
    const places = parseGeocode(SAMPLE)
    expect(places).toHaveLength(2)
    expect(places[0]).toEqual({ name: 'London', region: 'England', country: 'GB', lat: 51.5085, lng: -0.1257, timezone: 'Europe/London' })
  })

  it('copes with nothing found', () => {
    expect(parseGeocode({})).toEqual([])
    expect(parseGeocode(null)).toEqual([])
  })
})

describe('cityFromTimeZone', () => {
  it('finds the city a time zone is named after', () => {
    expect(cityFromTimeZone('Europe/London')).toBe('London')
    expect(cityFromTimeZone('America/Argentina/Buenos_Aires')).toBe('Buenos Aires')
    expect(cityFromTimeZone('Asia/Kuala_Lumpur')).toBe('Kuala Lumpur')
    expect(cityFromTimeZone('UTC')).toBe('')
    expect(cityFromTimeZone('Etc/GMT+3')).toBe('')
  })
})

describe('pickForTimeZone', () => {
  it('prefers the place in the same time zone', () => {
    const places = parseGeocode(SAMPLE)
    expect(pickForTimeZone(places, 'America/Toronto')?.country).toBe('CA')
    expect(pickForTimeZone(places, 'Asia/Tokyo')?.country).toBe('GB')
    expect(pickForTimeZone([], 'Europe/London')).toBeUndefined()
  })
})

describe('distances', () => {
  const london: Place = { name: 'London', country: 'GB', lat: 51.5085, lng: -0.1257 }
  const paris: Place = { name: 'Paris', country: 'FR', lat: 48.8534, lng: 2.3488 }

  it('measures roughly right', () => {
    const km = distanceKm(london, paris)
    expect(km).toBeGreaterThan(330)
    expect(km).toBeLessThan(350)
  })

  it('finds the nearest place within reach', () => {
    expect(nearestPlace([london, paris], { lat: 51.45, lng: -0.2 })?.name).toBe('London')
    expect(nearestPlace([london, paris], { lat: 40.7, lng: -74 })).toBeUndefined()
  })
})

describe('placeAt', () => {
  const leeds: Place = { name: 'Leeds', country: 'GB', lat: 53.7965, lng: -1.5478, timezone: 'Europe/London' }

  it('names the spot after a known place nearby', () => {
    expect(placeAt({ lat: 53.81, lng: -1.56 }, [null, leeds])).toMatchObject({ name: 'Leeds', country: 'GB', lat: 53.81, lng: -1.56 })
  })

  it('falls back to “My location” in the guessed country', () => {
    expect(placeAt({ lat: 50.37, lng: -4.14 }, [leeds])).toMatchObject({ name: 'My location', country: 'GB', timezone: 'Europe/London' })
    expect(placeAt({ lat: 1, lng: 1 }, [])).toMatchObject({ name: 'My location', country: '' })
  })
})

describe('placeHere', () => {
  const london: Place = { name: 'London', country: 'GB', lat: 51.5085, lng: -0.1257, timezone: 'Europe/London' }
  const lyon = { lat: 45.764, lng: 4.8357 }

  afterEach(() => vi.unstubAllGlobals())

  function stubSearch(results: unknown[]) {
    vi.stubGlobal('navigator', { onLine: true, language: 'en' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ results }))))
  }

  it('drops a chosen place you’re no longer near, and guesses the country again', async () => {
    stubSearch([{ name: 'Paris', latitude: 48.8534, longitude: 2.3488, country_code: 'FR', timezone: 'Europe/Paris' }])
    expect(await placeHere(lyon, london, [], 'Europe/Paris')).toMatchObject({ name: 'My location', country: 'FR', timezone: 'Europe/Paris' })
  })

  it('keeps the chosen place while you’re within reach of it', async () => {
    stubSearch([])
    expect(await placeHere({ lat: 51.45, lng: -0.2 }, london, [], 'Europe/Paris')).toMatchObject({ name: 'London', country: 'GB', timezone: 'Europe/London' })
  })

  it('leaves the country unknown offline rather than keeping the old one', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    expect(await placeHere(lyon, london, [london], 'Europe/Paris')).toMatchObject({ name: 'My location', country: '', timezone: undefined })
  })
})

describe('typedCoordinate', () => {
  it('reads Arabic digits and either decimal mark', () => {
    expect(typedCoordinate('٢٤٫٧')).toBe(24.7)
    expect(typedCoordinate('24,7')).toBe(24.7)
    expect(typedCoordinate('٤٦،٧')).toBe(46.7)
    expect(typedCoordinate('−45.6789')).toBe(-45.6789)
    expect(typedCoordinate(' 24.7° ')).toBe(24.7)
  })

  it('tells an emptied box from one that can’t be read', () => {
    expect(typedCoordinate('  ')).toBeUndefined()
    expect(typedCoordinate('24.7, 46.7')).toBeNull()
    expect(typedCoordinate('north')).toBeNull()
  })
})

describe('placeLabel', () => {
  it('joins the parts without repeats', () => {
    expect(placeLabel({ name: 'Leeds', region: 'England', country: 'GB' })).toMatch(/^Leeds, England, United Kingdom$/)
    expect(placeLabel({ name: 'Singapore', region: 'Singapore', country: '' })).toBe('Singapore')
  })
})
