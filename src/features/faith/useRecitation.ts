import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from '../../components/Toast'
import { fetchAudio, surahMeta } from './quranApi'

/** The one audio element, made on first use. */
function element(ref: { current: HTMLAudioElement | null }): HTMLAudioElement {
  if (!ref.current) {
    ref.current = new Audio()
    ref.current.preload = 'auto'
  }
  return ref.current
}

/**
 * Plays a surah's recitation ayah by ayah, carrying on to the next until the end or
 * Stop. One audio element is reused, so after the first tap iPhone lets it carry on.
 * The links are fetched when the reader opens, so a tap can start playing at once.
 */
export function useRecitation(surah: number, reciter: string, reciterName: string, count: number) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const next = useRef<(n: number) => void>(() => undefined)
  const urls = useRef<{ key: string; list: string[] } | null>(null)
  const [playing, setPlaying] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [loading, setLoading] = useState(false)
  const key = `${surah}:${reciter}`

  const stop = useCallback(() => {
    const a = audio.current
    if (a) {
      a.onended = null
      a.onerror = null
      a.pause()
      a.removeAttribute('src')
    }
    setPlaying(null)
    setPaused(false)
  }, [])

  // Fetch the links ahead (quietly: playing reports any problem).
  useEffect(() => {
    if (!reciter || (typeof navigator !== 'undefined' && !navigator.onLine)) return
    let live = true
    fetchAudio(surah, reciter)
      .then((list) => {
        if (live) urls.current = { key: `${surah}:${reciter}`, list }
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [surah, reciter])

  // A different surah or reciter stops what's playing; leaving stops it too.
  useEffect(() => stop, [key, stop])

  const play = useCallback(
    async (n: number) => {
      const a = element(audio)
      try {
        let list = urls.current?.key === key ? urls.current.list : null
        if (!list) {
          setLoading(true)
          list = await fetchAudio(surah, reciter)
          urls.current = { key, list }
        }
        const url = list[n - 1]
        if (!url) throw new Error('There’s no recitation for this ayah.')
        a.onended = () => {
          if (n < count) next.current(n + 1)
          else stop()
        }
        a.onerror = () => {
          toast('The recitation stopped: check your internet.', { tone: 'error' })
          stop()
        }
        a.src = url
        setPlaying(n)
        setPaused(false)
        await a.play()
        if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
          const meta = surahMeta(surah)
          navigator.mediaSession.metadata = new MediaMetadata({ title: `${meta?.name ?? 'Surah'} ${surah}:${n}`, artist: reciterName, album: 'Quran' })
        }
      } catch (e) {
        const blocked = e instanceof DOMException && e.name === 'NotAllowedError'
        toast(blocked ? 'Tap play again to start the recitation.' : e instanceof Error && e.message ? e.message : 'Couldn’t play the recitation.', { tone: blocked ? 'default' : 'error' })
        setPlaying(null)
      } finally {
        setLoading(false)
      }
    },
    [key, surah, reciter, reciterName, count, stop],
  )
  useEffect(() => {
    next.current = (n) => void play(n)
  }, [play])

  const toggle = useCallback(() => {
    const a = audio.current
    if (!a || playing === null) return
    if (a.paused) {
      void a.play().then(() => setPaused(false))
    } else {
      a.pause()
      setPaused(true)
    }
  }, [playing])

  return { playing, paused, loading, play, toggle, stop }
}
