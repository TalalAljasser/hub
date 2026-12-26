import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from '../../components/Toast'
import { t } from '../../i18n'
import { ayahRef, fetchAudio, surahName } from './quranApi'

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
  // Bumped by every play and stop: an earlier play that resumes late then does nothing.
  const run = useRef(0)
  const [playing, setPlaying] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [loading, setLoading] = useState(false)
  const key = `${surah}:${reciter}`

  const stop = useCallback(() => {
    run.current++
    setLoading(false)
    const a = audio.current
    if (a) {
      a.onended = null
      a.onerror = null
      a.onplay = null
      a.onpause = null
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
      const mine = ++run.current
      try {
        let list = urls.current?.key === key ? urls.current.list : null
        setLoading(!list)
        if (!list) {
          list = await fetchAudio(surah, reciter)
          if (run.current !== mine) return
          urls.current = { key, list }
        }
        const url = list[n - 1]
        if (!url) throw new Error(t('There’s no recitation for this ayah.'))
        a.onended = () => {
          if (n < count) next.current(n + 1)
          else stop()
        }
        a.onerror = () => {
          toast(t('The recitation stopped: check your internet.'), { tone: 'error' })
          stop()
        }
        // The system can pause or resume too (earbuds out, the lock screen). An ayah
        // ending also pauses, on the way to the next one.
        a.onplay = () => setPaused(false)
        a.onpause = () => {
          if (!a.ended) setPaused(true)
        }
        a.src = url
        setPlaying(n)
        setPaused(false)
        await a.play()
        if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
          navigator.mediaSession.metadata = new MediaMetadata({ title: `${surahName(surah) || t('Surah')} ${ayahRef(surah, n)}`, artist: reciterName, album: t('Quran') })
        }
      } catch (e) {
        // Pausing while it buffers rejects play() too: that's no failure.
        if (run.current !== mine || (e instanceof DOMException && e.name === 'AbortError')) return
        const blocked = e instanceof DOMException && e.name === 'NotAllowedError'
        // A browser's own message is in English: only ours are shown.
        const ours = e instanceof Error && !(e instanceof DOMException) && e.message
        toast(blocked ? t('Tap play again to start the recitation.') : ours || t('Couldn’t play the recitation.'), { tone: blocked ? 'default' : 'error' })
        setPlaying(null)
      } finally {
        if (run.current === mine) setLoading(false)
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
      // A failed load is reported by onerror, and pausing again is no failure.
      void a.play().then(
        () => setPaused(false),
        () => undefined,
      )
    } else {
      a.pause()
      setPaused(true)
    }
  }, [playing])

  return { playing, paused, loading, play, toggle, stop }
}
