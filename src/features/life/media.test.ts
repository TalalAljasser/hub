import { describe, expect, it } from 'vitest'
import { alreadyHave, bestMatch, cleanTitle, parseItunesPodcasts, parseOpenLibrary, parseTvmaze, parseWikipediaFilms } from './media'

describe('parsing search results', () => {
  it('reads Wikipedia films with their posters, in search order', () => {
    const list = parseWikipediaFilms({
      query: {
        pages: {
          '2': { pageid: 2, title: 'Paprika (2006 film)', index: 2, description: '2006 Japanese anime film', thumbnail: { source: 'https://upload.wikimedia.org/p.jpg?utm_source=x' } },
          '1': { pageid: 1, title: 'Inception', index: 1, description: '2010 film by Christopher Nolan', thumbnail: { source: 'https://upload.wikimedia.org/i.jpg' } },
          '3': { pageid: 3, title: 'Alien (film)', index: 3 },
        },
      },
    })
    expect(list).toEqual([
      { kind: 'movie', title: 'Inception', creator: 'Christopher Nolan', year: 2010, poster: 'https://upload.wikimedia.org/i.jpg', externalId: 'wiki:1' },
      { kind: 'movie', title: 'Paprika', creator: undefined, year: 2006, poster: 'https://upload.wikimedia.org/p.jpg', externalId: 'wiki:2' },
      { kind: 'movie', title: 'Alien', creator: undefined, year: undefined, poster: undefined, externalId: 'wiki:3' },
    ])
    expect(parseWikipediaFilms({ batchcomplete: '' })).toEqual([])
  })

  it('reads TVmaze shows', () => {
    const list = parseTvmaze([
      { score: 0.9, show: { id: 44933, name: 'Severance', premiered: '2022-02-18', webChannel: { name: 'Apple TV' }, image: { medium: 'http://static.tvmaze.com/s.jpg' } } },
      { score: 0.1, show: { id: 1, name: 'No image', premiered: null, network: null, image: null } },
      { score: 0.1 },
    ])
    expect(list).toEqual([
      { kind: 'tv', title: 'Severance', creator: 'Apple TV', year: 2022, poster: 'https://static.tvmaze.com/s.jpg', externalId: 'tvmaze:44933' },
      { kind: 'tv', title: 'No image', creator: undefined, year: undefined, poster: undefined, externalId: 'tvmaze:1' },
    ])
  })

  it('reads iTunes podcasts', () => {
    expect(
      parseItunesPodcasts({ resultCount: 1, results: [{ collectionId: 120, collectionName: 'The Daily', artistName: 'The New York Times', artworkUrl600: 'https://is1.mzstatic.com/600.jpg' }, { trackName: 'no id' }] }),
    ).toEqual([{ kind: 'podcast', title: 'The Daily', creator: 'The New York Times', poster: 'https://is1.mzstatic.com/600.jpg', externalId: 'itunes:120' }])
  })

  it('reads Open Library books with covers', () => {
    expect(parseOpenLibrary({ docs: [{ key: '/works/OL893414W', title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965, cover_i: 11481354 }, { key: '/works/x', title: 'No cover' }] })).toEqual([
      { kind: 'book', title: 'Dune', creator: 'Frank Herbert', year: 1965, poster: 'https://covers.openlibrary.org/b/id/11481354-M.jpg', externalId: 'ol:/works/OL893414W' },
      { kind: 'book', title: 'No cover', creator: undefined, year: undefined, poster: undefined, externalId: 'ol:/works/x' },
    ])
    expect(parseOpenLibrary(null)).toEqual([])
  })
})

describe('moving from lists', () => {
  it('tidies list text into a title', () => {
    expect(cleanTitle('- Inception (2010)')).toEqual({ title: 'Inception', year: 2010 })
    expect(cleanTitle('3. The Bear')).toEqual({ title: 'The Bear', year: undefined })
  })

  it('only matches the same title', () => {
    const results = [
      { kind: 'movie' as const, title: 'Dune', year: 1984, externalId: 'a' },
      { kind: 'movie' as const, title: 'Dune', year: 2021, externalId: 'b' },
      { kind: 'movie' as const, title: 'Dune: Part Two', year: 2024, externalId: 'c' },
    ]
    expect(bestMatch(results, 'dune', 2021)?.externalId).toBe('b')
    expect(bestMatch(results, 'Dune')?.externalId).toBe('a')
    expect(bestMatch(results, 'Dune Part Two')?.externalId).toBe('c')
    expect(bestMatch(results, 'Arrival')).toBeUndefined()
    expect(bestMatch(results, 'The Dune')?.externalId).toBe('a')
  })

  it('knows what you already have', () => {
    const items = [{ kind: 'book' as const, title: 'Dune', externalId: 'ol:/works/1' }]
    expect(alreadyHave(items, { kind: 'book', title: 'dune', externalId: 'ol:/works/2' })).toBe(true)
    expect(alreadyHave(items, { kind: 'movie', title: 'Dune', externalId: 'wiki:1' })).toBe(false)
    expect(alreadyHave(items, { kind: 'movie', title: 'Other', externalId: 'ol:/works/1' })).toBe(true)
  })
})

describe('titles in other alphabets', () => {
  it('tells two Arabic titles apart', () => {
    const items = [{ kind: 'book' as const, title: 'الأيام' }]
    expect(alreadyHave(items, { kind: 'book', title: 'البخلاء', externalId: 'ol:/works/9' })).toBe(false)
    expect(alreadyHave(items, { kind: 'book', title: 'الأيام', externalId: 'ol:/works/8' })).toBe(true)
  })
})
