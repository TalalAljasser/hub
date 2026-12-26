import { useEffect, useRef, useState, type TouchEvent } from 'react'
import { isRtl } from '../../i18n'
import { swipeDir } from './nav'

/** True while a media query matches (e.g. a laptop-wide screen). */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const change = () => setOn(mq.matches)
    mq.addEventListener('change', change)
    return () => mq.removeEventListener('change', change)
  }, [query])
  return on
}

/** A touch starting on a swipe row, or on a sheet opened from one, is theirs: not a change of days. */
export function swipeTaken(target: EventTarget, root: Element): boolean {
  const own = (target as Element).closest?.('[data-swipe], [role="dialog"]')
  // Only inside the swiped area: the whole page sits in a dialog too.
  return !!own && root.contains(own)
}

/**
 * Touch handlers for swiping between days, weeks or months (mirrored in right-to-left
 * layouts: see swipeDir). `blocked` is checked when the finger lifts (e.g. while an
 * event is being dragged).
 */
export function useSwipe(onSwipe: (dir: 1 | -1) => void, blocked: () => boolean) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null)
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0]
      start.current = e.touches.length === 1 && t && !swipeTaken(e.target, e.currentTarget) ? { x: t.clientX, y: t.clientY, t: Date.now() } : null
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = start.current
      start.current = null
      const t = e.changedTouches[0]
      if (!s || !t || blocked()) return
      const dir = swipeDir(t.clientX - s.x, t.clientY - s.y, Date.now() - s.t, s.x, isRtl, window.innerWidth)
      if (dir) onSwipe(dir)
    },
    onTouchCancel: () => {
      start.current = null
    },
  }
}
