import { LANG, msg, t } from '../../i18n'
import type { MediaItem, MediaKind } from '../../types'

/**
 * Watch and read lists. Searching uses free services that need no account and allow web
 * pages to ask them directly: Wikipedia for films (Apple's iTunes search no longer returns
 * films), TVmaze for TV, the iTunes Search API for podcasts and Open Library for books.
 */

export interface MediaResult {
  kind: MediaKind
  title: string
  creator?: string
  year?: number
  poster?: string
  externalId: string
}

/**
 * The words for each kind, English marked with msg(): show them with t(). `search` is the
 * search box's placeholder, `named` the box's placeholder when the kind can't be searched.
 */
export const MEDIA_KINDS: Record<MediaKind, { label: string; plural: string; want: string; doing: string; done: string; search: string; named: string; searchable: boolean }> = {
  movie: { label: msg('Film'), plural: msg('Films'), want: msg('Want to watch'), doing: msg('Watching'), done: msg('Watched'), search: msg('Search films'), named: msg('Film name'), searchable: true },
  tv: { label: msg('TV'), plural: msg('TV'), want: msg('Want to watch'), doing: msg('Watching'), done: msg('Watched'), search: msg('Search tv'), named: msg('TV name'), searchable: true },
  book: { label: msg('Book'), plural: msg('Books'), want: msg('Want to read'), doing: LANG === 'ar' ? msg('Reading (book)') : msg('Reading'), done: LANG === 'ar' ? msg('Read (finished book)') : msg('Read'), search: msg('Search books'), named: msg('Book name'), searchable: true },
  podcast: { label: msg('Podcast'), plural: msg('Podcasts'), want: msg('Want to listen'), doing: msg('Listening'), done: msg('Listened'), search: msg('Search podcasts'), named: msg('Podcast name'), searchable: true },
  game: { label: msg('Game'), plural: msg('Games'), want: msg('Want to play'), doing: msg('Playing'), done: msg('Played'), search: msg('Search games'), named: msg('Game name'), searchable: false },
}

export const MEDIA_ORDER: MediaKind[] = ['movie', 'tv', 'book', 'podcast', 'game']

/** "Want to read", "Watching", "Played": in the app's language. */
export function statusLabel(kind: MediaKind, status: MediaItem['status']): string {
  return t(MEDIA_KINDS[kind][status])
}

const yearOf = (s: string | undefined | null) => {
  const m = /\b(1[89]\d{2}|20\d{2})\b/.exec(s ?? '')
  return m ? Number(m[1]) : undefined
}

/* ---------- Parsing each service ---------- */

interface WikiPage {
  pageid?: number
  title?: string
  index?: number
  description?: string
  thumbnail?: { source?: string }
}

/** Wikipedia search restricted to articles with a film infobox, with their poster. */
export function parseWikipediaFilms(raw: unknown): MediaResult[] {
  const pages = (raw as { query?: { pages?: Record<string, WikiPage> } } | null)?.query?.pages
  if (!pages) return []
  return Object.values(pages)
    .filter((p) => p.title && p.pageid)
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .map((p) => {
      const desc = p.description ?? ''
      const by = /\bfilm (?:by|directed by) (.+)$/i.exec(desc)?.[1]
      return {
        kind: 'movie' as const,
        title: p.title!.replace(/\s*\((?:\d{4} )?(?:[\w-]+ )?film\)$/i, ''),
        creator: by?.trim(),
        year: yearOf(desc) ?? yearOf(/\((\d{4})/.exec(p.title!)?.[1]),
        poster: p.thumbnail?.source?.replace(/\?.*$/, ''),
        externalId: `wiki:${p.pageid}`,
      }
    })
}

interface TvmazeHit {
  show?: {
    id?: number
    name?: string
    premiered?: string | null
    network?: { name?: string } | null
    webChannel?: { name?: string } | null
    image?: { medium?: string; original?: string } | null
  }
}

export function parseTvmaze(raw: unknown): MediaResult[] {
  if (!Array.isArray(raw)) return []
  return (raw as TvmazeHit[])
    .map((h) => h.show)
    .filter((s): s is NonNullable<TvmazeHit['show']> => !!s?.id && !!s.name)
    .map((s) => ({
      kind: 'tv' as const,
      title: s.name!,
      creator: s.network?.name ?? s.webChannel?.name ?? undefined,
      year: yearOf(s.premiered),
      poster: s.image?.medium?.replace(/^http:/, 'https:'),
      externalId: `tvmaze:${s.id}`,
    }))
}

interface ItunesHit {
  collectionId?: number
  collectionName?: string
  trackName?: string
  artistName?: string
  artworkUrl600?: string
  artworkUrl100?: string
}

export function parseItunesPodcasts(raw: unknown): MediaResult[] {
  const results = (raw as { results?: ItunesHit[] } | null)?.results
  if (!Array.isArray(results)) return []
  return results
    .filter((r) => r.collectionId && (r.collectionName || r.trackName))
    .map((r) => ({
      kind: 'podcast' as const,
      title: (r.collectionName || r.trackName)!,
      creator: r.artistName,
      poster: r.artworkUrl600 ?? r.artworkUrl100,
      externalId: `itunes:${r.collectionId}`,
    }))
}

interface OpenLibraryDoc {
  key?: string
  title?: string
  author_name?: string[]
  first_publish_year?: number
  cover_i?: number
}

export function parseOpenLibrary(raw: unknown): MediaResult[] {
  const docs = (raw as { docs?: OpenLibraryDoc[] } | null)?.docs
  if (!Array.isArray(docs)) return []
  return docs
    .filter((d) => d.key && d.title)
    .map((d) => ({
      kind: 'book' as const,
      title: d.title!,
      creator: d.author_name?.slice(0, 2).join(', '),
      year: d.first_publish_year,
      poster: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : undefined,
      externalId: `ol:${d.key}`,
    }))
}

/* ---------- Searching ---------- */

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error(t('You’re offline. You can still add it by name.'))
  let res: Response
  try {
    res = await fetch(url, { signal })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new Error(t('Couldn’t search right now. You can still add it by name.'))
  }
  if (!res.ok) throw new Error(t('Search didn’t work ({status}). You can still add it by name.', { status: String(res.status) }))
  return res.json()
}

export async function searchMedia(kind: MediaKind, query: string, signal?: AbortSignal): Promise<MediaResult[]> {
  const q = query.trim()
  if (q.length < 2 || !MEDIA_KINDS[kind].searchable) return []
  const e = encodeURIComponent
  switch (kind) {
    case 'movie':
      return parseWikipediaFilms(
        await getJson(
          `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${e(`${q} hastemplate:"Infobox film"`)}&gsrlimit=12&prop=pageimages|description&piprop=thumbnail&pithumbsize=342&pilicense=any&redirects=1`,
          signal,
        ),
      )
    case 'tv':
      return parseTvmaze(await getJson(`https://api.tvmaze.com/search/shows?q=${e(q)}`, signal))
    case 'podcast':
      return parseItunesPodcasts(await getJson(`https://itunes.apple.com/search?media=podcast&entity=podcast&limit=12&term=${e(q)}`, signal))
    case 'book':
      return parseOpenLibrary(await getJson(`https://openlibrary.org/search.json?limit=12&fields=key,title,author_name,first_publish_year,cover_i&q=${e(q)}`, signal))
    default:
      return []
  }
}

/* ---------- Moving from watch/read lists ---------- */

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, '')
    .replace(/^the\s+/, '')
    // Letters of any alphabet, so two Arabic titles aren't both reduced to nothing.
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()

/** For telling two titles apart: a title that's only symbols ("!!!") is compared as written. */
const titleKey = (s: string) => norm(s) || s.trim()

/** A list item's text as a title: no bullets, numbering or "(2010)". */
export function cleanTitle(text: string): { title: string; year?: number } {
  const year = yearOf(/\((\d{4})\)\s*$/.exec(text)?.[1])
  const title = text
    .replace(/^\s*(?:[-*•]|\d+[.)](?!\d))\s*/, '')
    .replace(/\s*\(\d{4}\)\s*$/, '')
    .trim()
  return { title, year }
}

/** The kind to show: All once nothing of the chosen kind is left, as its chip is gone too. */
export function activeFilter<K extends string>(filter: K | 'all', kindsHere: readonly K[]): K | 'all' {
  return filter !== 'all' && kindsHere.includes(filter) ? filter : 'all'
}

/** The search result that's clearly the same title (and year, if known); undefined if none is. */
export function bestMatch(results: MediaResult[], title: string, year?: number): MediaResult | undefined {
  const t = norm(title)
  if (!t) return undefined
  const same = results.filter((r) => norm(r.title) === t)
  return (year ? same.find((r) => r.year === year) : undefined) ?? same[0]
}

/** Is this already on your list? (same service id, or same kind and title) */
export function alreadyHave(items: Pick<MediaItem, 'kind' | 'title' | 'externalId'>[], r: Pick<MediaResult, 'kind' | 'title' | 'externalId'>): boolean {
  return items.some((i) => (i.externalId && i.externalId === r.externalId) || (i.kind === r.kind && titleKey(i.title) === titleKey(r.title)))
}
