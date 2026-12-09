import { useRef, useState, type ReactNode } from 'react'
import { haptic } from '../lib/haptics'
import { cx } from './ui'

export interface SwipeAction {
  label: string
  icon: ReactNode
  /** Background class, e.g. 'bg-emerald-500' */
  tone: string
  onAction: () => void
}

const TRIGGER = 72

/**
 * A row you can swipe: right reveals `right` (e.g. Done), left reveals `left` (e.g.
 * Snooze or Delete). Past the trigger point it ticks (haptic) and runs on release.
 * Vertical scrolling still works; taps pass through to the children.
 */
export function SwipeRow({ children, left, right, className }: { children: ReactNode; left?: SwipeAction; right?: SwipeAction; className?: string }) {
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number; id: number; locked: 'x' | 'y' | null } | null>(null)
  const armed = useRef(false)

  const reset = () => {
    start.current = null
    armed.current = false
    setDragging(false)
    setDx(0)
  }

  const action = dx > 0 ? right : dx < 0 ? left : undefined
  return (
    <div className={cx('relative overflow-hidden', className)}>
      {action && (
        <div
          aria-hidden="true"
          className={cx('absolute inset-0 flex items-center px-5 text-sm font-medium text-white', action.tone, dx > 0 ? 'justify-start' : 'justify-end')}
        >
          <span className={cx('flex items-center gap-2 transition-transform', Math.abs(dx) >= TRIGGER && 'scale-110')}>
            {action.icon}
            {action.label}
          </span>
        </div>
      )}
      <div
        className={cx('relative bg-inherit', !dragging && 'transition-transform duration-200 ease-out')}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, touchAction: 'pan-y' }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, locked: null }
        }}
        onPointerMove={(e) => {
          const s = start.current
          if (!s || s.id !== e.pointerId) return
          const mx = e.clientX - s.x
          const my = e.clientY - s.y
          if (!s.locked) {
            if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
            s.locked = Math.abs(mx) > Math.abs(my) ? 'x' : 'y'
            if (s.locked === 'x') {
              setDragging(true)
              ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
            }
          }
          if (s.locked !== 'x') return
          const allowed = (mx > 0 && right) || (mx < 0 && left) ? mx : mx / 6
          const next = Math.max(-160, Math.min(160, allowed))
          const isArmed = Math.abs(next) >= TRIGGER && !!((next > 0 && right) || (next < 0 && left))
          if (isArmed !== armed.current) {
            armed.current = isArmed
            if (isArmed) haptic()
          }
          setDx(next)
        }}
        onPointerUp={() => {
          const a = armed.current ? (dx > 0 ? right : left) : undefined
          reset()
          if (a) a.onAction()
        }}
        onPointerCancel={reset}
        onClickCapture={(e) => {
          // A swipe shouldn't also count as a tap on the row.
          if (dragging || Math.abs(dx) > 4) {
            e.stopPropagation()
            e.preventDefault()
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}
