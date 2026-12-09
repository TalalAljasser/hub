import type { MusicApp } from '../../lib/profile'

/**
 * Playlists from YouTube Music, Spotify or Apple Music. None of them lets a web app
 * play music, so each button opens the playlist in its own app: the https link opens
 * the app when it's installed (and the website when it isn't).
 */

export type MusicService = Exclude<MusicApp, 'none'>

export const MUSIC_SERVICES: MusicService[] = ['youtube', 'spotify', 'apple']

export const SERVICE_NAME: Record<MusicService, string> = {
  youtube: 'YouTube Music',
  spotify: 'Spotify',
  apple: 'Apple Music',
}

/** How to copy a playlist link in each app. */
export const COPY_LINK_HELP: Record<MusicService, string> = {
  youtube: 'Open the playlist, tap ⋮ (or Share), then Copy link.',
  spotify: 'Open the playlist, tap ⋯ → Share → Copy link.',
  apple: 'Open the playlist, tap ⋯ → Share → Copy Link. On a Mac: ⋯ → Share → Copy Link.',
}

/** An example link, shown as the placeholder. */
export const EXAMPLE_LINK: Record<MusicService, string> = {
  youtube: 'https://music.youtube.com/playlist?list=…',
  spotify: 'https://open.spotify.com/playlist/…',
  apple: 'https://music.apple.com/…/playlist/…',
}

/** Which app a link belongs to, or null if it isn't a music link Hub knows. */
export function detectMusicService(raw: string): MusicService | null {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '')
  if (host === 'music.youtube.com' || host === 'youtube.com' || host === 'youtu.be') return 'youtube'
  if (host === 'open.spotify.com' || host === 'spotify.link' || host === 'spotify.app.link') return 'spotify'
  if (host === 'music.apple.com' || host === 'itunes.apple.com' || host === 'embed.music.apple.com') return 'apple'
  return null
}

/**
 * The link to save: https, without tracking bits that don't change what opens
 * (Spotify's ?si=, YouTube's &si=). Null when it isn't a music link.
 */
export function cleanPlaylistUrl(raw: string): string | null {
  if (!detectMusicService(raw)) return null
  const url = new URL(raw.trim())
  url.protocol = 'https:'
  url.searchParams.delete('si')
  url.searchParams.delete('feature')
  return url.toString()
}

