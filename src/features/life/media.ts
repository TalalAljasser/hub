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

export const MEDIA_KINDS: Record<MediaKind, { label: string; plural: string; want: string; doing: string; done: string; searchable: boolean }> = {
  movie: { label: 'Film', plural: 'Films', want: 'Want to watch', doing: 'Watching', done: 'Watched', searchable: true },
  tv: { label: 'TV', plural: 'TV', want: 'Want to watch', doing: 'Watching', done: 'Watched', searchable: true },
  book: { label: 'Book', plural: 'Books', want: 'Want to read', doing: 'Reading', done: 'Read', searchable: true },
  podcast: { label: 'Podcast', plural: 'Podcasts', want: 'Want to listen', doing: 'Listening', done: 'Listened', searchable: true },
  game: { label: 'Game', plural: 'Games', want: 'Want to play', doing: 'Playing', done: 'Played', searchable: false },
}

export const MEDIA_ORDER: MediaKind[] = ['movie', 'tv', 'book', 'podcast', 'game']

export function statusLabel(kind: MediaKind, status: MediaItem['status']): string {
  return MEDIA_KINDS[kind][status]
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
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('You’re offline. You can still add it by name.')
  let res: Response
  try {
    res = await fetch(url, { signal })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new Error('Couldn’t search right now. You can still add it by name.')
  }
  if (!res.ok) throw new Error(`Search didn’t work (${res.status}). You can still add it by name.`)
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
    .replace(/[̀-ͯ]/g, '')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** A list item's text as a title: no bullets, numbering or "(2010)". */
export function cleanTitle(text: string): { title: string; year?: number } {
  const year = yearOf(/\((\d{4})\)\s*$/.exec(text)?.[1])
  const title = text
    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '')
    .replace(/\s*\(\d{4}\)\s*$/, '')
    .trim()
  return { title, year }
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
  return items.some((i) => (i.externalId && i.externalId === r.externalId) || (i.kind === r.kind && norm(i.title) === norm(r.title)))
}
