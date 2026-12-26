import { describe, expect, it } from 'vitest'
import { cacheFits, distanceMeters, findMosques, formatDistance, mapsUrl, overpassQuery, parseOverpass, radiusLabel, usesMiles } from './mosques'

const here = { lat: 48.8566, lng: 2.3522 }

describe('overpassQuery', () => {
  it('asks for Muslim places of worship around a point', () => {
    const q = overpassQuery(48.85661234, 2.35222222, 2000)
    expect(q).toContain('["amenity"="place_of_worship"]["religion"="muslim"]')
    expect(q).toContain('around:2000,48.857,2.352')
    expect(q).toContain('out center')
  })
})

describe('parseOverpass', () => {
  const json = {
    elements: [
      { type: 'way', id: 2, center: { lat: 48.87, lon: 2.36 }, tags: { name: 'Grande Mosquée', 'name:en': 'Great Mosque', 'addr:street': 'Rue X', 'addr:housenumber': '2', 'addr:city': 'Paris' } },
      { type: 'node', id: 1, lat: 48.8567, lon: 2.3523, tags: { name: 'Masjid Near' } },
      { type: 'node', id: 3, lat: 48.87001, lon: 2.36001, tags: { 'name:en': 'Great Mosque' } },
      { type: 'node', id: 4, lat: 48.9, lon: 2.4, tags: {} },
      { type: 'relation', id: 5, tags: { name: 'No location' } },
    ],
  }

  it('gives mosques nearest first, merging one mapped twice', () => {
    const list = parseOverpass(json, here)
    expect(list.map((m) => m.name)).toEqual(['Masjid Near', 'Great Mosque', 'Mosque'])
    expect(list[0].distance).toBeLessThan(20)
    expect(list[1].address).toBe('2 Rue X, Paris')
    expect(list[1].id).toBe('way2')
  })

  it('throws on an error page', () => {
    expect(() => parseOverpass({ remark: 'runtime error' }, here)).toThrow()
    expect(() => parseOverpass(null, here)).toThrow()
  })
})

describe('distances', () => {
  it('measures and formats', () => {
    expect(Math.round(distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) / 1000)).toBe(111)
    expect(formatDistance(347, false)).toBe('350 m')
    expect(formatDistance(1234, false)).toBe('1.2 km')
    expect(formatDistance(15_400, false)).toBe('15 km')
    expect(formatDistance(1609.344 * 0.42, true)).toBe('0.4 mi')
    expect(formatDistance(50, true)).toBe('50 yd')
    expect(radiusLabel(5000, false)).toBe('5 km')
    expect(radiusLabel(5000, true)).toBe('3 mi')
    expect(usesMiles('gb')).toBe(true)
    expect(usesMiles('SA')).toBe(false)
  })
})

describe('mapsUrl', () => {
  it('opens Apple Maps on Apple devices and Google Maps elsewhere', () => {
    const m = { name: 'East London Mosque', lat: 51.5176, lng: -0.0652 }
    expect(mapsUrl(m, true)).toBe('https://maps.apple.com/?q=East%20London%20Mosque&ll=51.517600,-0.065200')
    expect(mapsUrl(m, false)).toBe('https://www.google.com/maps/search/?api=1&query=51.517600%2C-0.065200')
  })
})

describe('findMosques', () => {
  it('tries the next server when one fails', async () => {
    const calls: string[] = []
    const fake = (async (url: string) => {
      calls.push(url)
      if (calls.length === 1) return new Response('busy', { status: 504 })
      return new Response(JSON.stringify({ elements: [{ type: 'node', id: 9, lat: 48.857, lon: 2.353, tags: { name: 'A' } }] }))
    }) as unknown as typeof fetch
    const list = await findMosques(here.lat, here.lng, 2000, fake)
    expect(calls.length).toBe(2)
    expect(list[0].name).toBe('A')
  })

  it('says so when no server answers', async () => {
    const fail = (async () => {
      throw new TypeError('offline')
    }) as unknown as typeof fetch
    await expect(findMosques(here.lat, here.lng, 2000, fail)).rejects.toThrow(/busy or out of reach/)
  })
})

describe('cacheFits', () => {
  it('fits the same place and radius only', () => {
    const c = { ...here, radius: 2000, at: 0, items: [] }
    expect(cacheFits(c, here.lat + 0.001, here.lng, 2000)).toBe(true)
    expect(cacheFits(c, here.lat + 0.01, here.lng, 2000)).toBe(false)
    expect(cacheFits(c, here.lat, here.lng, 5000)).toBe(false)
    expect(cacheFits(null, here.lat, here.lng, 2000)).toBe(false)
  })
})

describe('a query that gave up', () => {
  it('is not an empty list of mosques', () => {
    const from = { lat: 51.5, lng: -0.1 }
    expect(() => parseOverpass({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1' }, from)).toThrow()
    expect(parseOverpass({ elements: [] }, from)).toEqual([])
  })
})
