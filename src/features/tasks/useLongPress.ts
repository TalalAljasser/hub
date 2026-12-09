import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react'
import { haptic } from '../../lib/haptics'

/**
 * Press and hold (touch) or right-click (mouse) to open a menu. Spread `handlers` on the
 * element and call `consumed()` first thing in its onClick: it's true for the click that
 * ends a long press, which shouldn't also count as a tap.
 */
export function useLongPress(onLong: () => void, ms = 480) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)

  useEffect(() => () => clearTimeout(timer.current), [])

  const cancel = () => {
    clearTimeout(timer.current)
    origin.current = null
  }

  const handlers = {
    onPointerDown: (e: PointerEvent) => {
      fired.current = false
      if (e.pointerType === 'mouse') return
      origin.current = { x: e.clientX, y: e.clientY }
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        fired.current = true
        origin.current = null
        haptic()
        onLong()
      }, ms)
    },
    onPointerMove: (e: PointerEvent) => {
      const o = origin.current
      if (o && Math.hypot(e.clientX - o.x, e.clientY - o.y) > 8) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault()
      if (fired.current) return
      fired.current = true
      cancel()
      onLong()
    },
  }

  const consumed = () => {
    const f = fired.current
    fired.current = false
    return f
  }

  return { handlers, consumed }
}
