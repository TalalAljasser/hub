import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRecitation } from './useRecitation'

// The hook run by hand: state in an array, effects' cleanups kept for "leaving".
const react = vi.hoisted(() => ({ state: [] as unknown[], at: 0, cleanups: [] as (() => void)[] }))
vi.mock('react', () => ({
  useRef: (v: unknown) => ({ current: v }),
  useState: (v: unknown) => {
    const i = react.at++
    react.state[i] = v
    return [v, (next: unknown) => (react.state[i] = next)]
  },
  useCallback: (f: unknown) => f,
  useEffect: (f: () => void | (() => void)) => {
    const off = f()
    if (off) react.cleanups.push(off)
  },
}))

const toasts = vi.hoisted(() => [] as string[])
vi.mock('../../components/Toast', () => ({ toast: (text: string) => toasts.push(text) }))

const links = vi.hoisted(() => ({ wait: null as null | Promise<string[]> }))
vi.mock('./quranApi', () => ({
  fetchAudio: () => links.wait ?? Promise.resolve(['u1', 'u2']),
  ayahRef: () => '1:1',
  surahName: () => 'S',
}))

/** An audio element that buffers for ever: a new src or a pause rejects the waiting play(). */
class SlowAudio {
  static last: SlowAudio
  preload = ''
  paused = true
  ended = false
  played: string[] = []
  onended: null | (() => void) = null
  onerror: null | (() => void) = null
  onplay: null | (() => void) = null
  onpause: null | (() => void) = null
  private url = ''
  private reject: null | ((e: Error) => void) = null
  constructor() {
    SlowAudio.last = this
  }
  private abort() {
    this.reject?.(new DOMException('The play() request was interrupted.', 'AbortError'))
    this.reject = null
  }
  set src(v: string) {
    this.abort()
    this.url = v
    this.paused = true
  }
  play() {
    this.paused = false
    this.played.push(this.url)
    return new Promise<void>((_, reject) => (this.reject = reject))
  }
  pause() {
    this.paused = true
    this.abort()
    this.onpause?.()
  }
  removeAttribute() {
    this.url = ''
  }
}

const tick = () => new Promise((r) => setTimeout(r))
const rewind = () => void (react.at = 0)
/** state: playing, paused, loading */
function useMounted() {
  rewind()
  return useRecitation(1, 'r', 'Reciter', 2)
}

beforeEach(() => {
  react.state = []
  react.cleanups = []
  toasts.length = 0
  links.wait = null
  vi.stubGlobal('Audio', SlowAudio)
})

describe('useRecitation while an ayah is still buffering', () => {
  it('skips to the next without an error or losing the player', async () => {
    const audio = useMounted()
    void audio.play(1)
    await tick()
    void audio.play(2)
    await tick()
    expect(toasts).toEqual([])
    expect(react.state[0]).toBe(2)
  })

  it('pauses without an error, and follows a pause from the system', async () => {
    const audio = useMounted()
    void audio.play(1)
    await tick()
    SlowAudio.last.pause()
    await tick()
    expect(toasts).toEqual([])
    expect(react.state).toEqual([1, true, false])
  })

  it('plays nothing when closed before the links arrive', async () => {
    let arrive: (list: string[]) => void = () => undefined
    links.wait = new Promise((r) => (arrive = r))
    SlowAudio.last = undefined as unknown as SlowAudio
    const audio = useMounted()
    void audio.play(1)
    react.cleanups.forEach((off) => off())
    arrive(['u1', 'u2'])
    await tick()
    expect(SlowAudio.last.played).toEqual([])
    expect(react.state).toEqual([null, false, false])
  })
})
