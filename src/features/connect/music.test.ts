import { describe, expect, it } from 'vitest'
import { cleanPlaylistUrl, detectMusicService } from './music'

describe('detectMusicService', () => {
  it('knows YouTube Music links', () => {
    expect(detectMusicService('https://music.youtube.com/playlist?list=PL123')).toBe('youtube')
    expect(detectMusicService('https://www.youtube.com/playlist?list=PL123')).toBe('youtube')
    expect(detectMusicService('https://m.youtube.com/playlist?list=PL123')).toBe('youtube')
    expect(detectMusicService('https://youtu.be/abc')).toBe('youtube')
  })

  it('knows Spotify links', () => {
    expect(detectMusicService('https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd?si=abc')).toBe('spotify')
    expect(detectMusicService('https://spotify.link/AbCdEf')).toBe('spotify')
  })

  it('knows Apple Music links', () => {
    expect(detectMusicService('https://music.apple.com/gb/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb')).toBe('apple')
    expect(detectMusicService('  https://music.apple.com/us/album/x/123  ')).toBe('apple')
  })

  it('turns down anything else', () => {
    expect(detectMusicService('https://example.com/playlist')).toBeNull()
    expect(detectMusicService('spotify:playlist:123')).toBeNull()
    expect(detectMusicService('not a link')).toBeNull()
    expect(detectMusicService('https://notspotify.com/playlist/1')).toBeNull()
    expect(detectMusicService('https://music.youtube.com.evil.io/x')).toBeNull()
  })
})

describe('cleanPlaylistUrl', () => {
  it('drops share tracking and keeps what matters', () => {
    expect(cleanPlaylistUrl('https://open.spotify.com/playlist/37i9?si=abc')).toBe('https://open.spotify.com/playlist/37i9')
    expect(cleanPlaylistUrl('https://music.youtube.com/playlist?list=PL1&si=xyz')).toBe('https://music.youtube.com/playlist?list=PL1')
    expect(cleanPlaylistUrl('http://music.apple.com/gb/playlist/x/pl.1')).toBe('https://music.apple.com/gb/playlist/x/pl.1')
    expect(cleanPlaylistUrl('https://example.com')).toBeNull()
  })
})
