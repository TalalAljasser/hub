import { useEffect, useRef, useState, type ReactNode } from 'react'
import { isRtl } from '../i18n'
import { haptic } from '../lib/haptics'
import { cx, reducedMotion } from './ui'

export interface SwipeAction {
  label: string
  icon: ReactNode
  /** Background class, e.g. 'bg-emerald-500' */
  tone: string
  onAction: () => void
  /** Slide the row away before running (for Delete, Archive, Done): it's leaving the list. */
  exit?: boolean
}

const TRIGGER = 72
const MAX = 200

/** Towards the end of the line (right, or left in right-to-left layouts) counts as positive. */
const FORWARD = isRtl ? -1 : 1

/**
 * A row you can swipe: right reveals `right` (e.g. Done), left reveals `left` (e.g.
 * Snooze or Delete). In right-to-left layouts it's mirrored: left reveals `right` and
 * right reveals `left`, each from the side the line starts or ends on. The colour fills
 * in as you drag; past the trigger point it ticks (haptic) and runs on release. A quick
 * flick counts too. Vertical scrolling still works; taps pass through to the children.
 */
export function SwipeRow({
  children,
  left,
  right,
  className,
  disabled,
}: {
  children: ReactNode
  left?: SwipeAction
  right?: SwipeAction
  className?: string
  disabled?: boolean
}) {
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [leaving, setLeaving] = useState<'left' | 'right' | null>(null)
  const start = useRef<{ x: number; y: number; id: number; t: number; locked: 'x' | 'y' | null } | null>(null)
  const last = useRef<{ x: number; t: number } | null>(null)
  const armed = useRef(false)
  // Set once a drag goes sideways, so the click that follows isn't a tap on the row.
  const swiped = useRef(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const reset = () => {
    start.current = null
    last.current = null
    armed.current = false
    setDragging(false)
    setDx(0)
  }

  const run = (a: SwipeAction, dir: 'left' | 'right') => {
    if (a.exit && !reducedMotion()) {
      setLeaving(dir)
      setDragging(false)
      timer.current = window.setTimeout(() => {
        a.onAction()
        // If the row is still here (e.g. it was undone straight away), bring it back.
        setLeaving(null)
        setDx(0)
      }, 200)
    } else {
      reset()
      a.onAction()
    }
  }

  // dx is on screen (positive = moved right); `along` is the same along the line, so RTL mirrors.
  const along = dx * FORWARD
  const action = along > 0 ? right : along < 0 ? left : undefined
  const reveal = Math.min(1, Math.abs(dx) / TRIGGER)
  const offset = leaving ? (leaving === 'right' ? '110%' : '-110%') : dx ? `${dx}px` : undefined
  return (
    <div className={cx('relative overflow-hidden', className)}>
      {action && (
        <div
          aria-hidden="true"
          className={cx('absolute inset-0 flex items-center px-5 text-sm font-medium text-white', action.tone, along > 0 ? 'justify-start' : 'justify-end')}
          style={{ opacity: leaving ? 1 : 0.35 + reveal * 0.65 }}
        >
          <span
            className={cx('flex items-center gap-2 transition-transform duration-150', Math.abs(dx) >= TRIGGER || leaving ? 'scale-110' : 'scale-95')}
            style={{ opacity: reveal }}
          >
            {action.icon}
            {action.label}
          </span>
        </div>
      )}
      <div
        className={cx('relative bg-inherit', !dragging && 'transition-transform duration-300 ease-[cubic-bezier(0.2,0.9,0.3,1.15)]', leaving && 'duration-200 ease-in')}
        style={{ transform: offset ? `translateX(${offset})` : undefined, touchAction: 'pan-y' }}
        // Tells the calendar that a sideways swipe here is this row's.
        data-swipe={!disabled && (left || right) ? '' : undefined}
        onPointerDown={(e) => {
          if (disabled || leaving || (e.pointerType === 'mouse' && e.button !== 0)) return
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, t: e.timeStamp, locked: null }
          swiped.current = false
          last.current = { x: e.clientX, t: e.timeStamp }
        }}
        onPointerMove={(e) => {
          const s = start.current
          if (!s || s.id !== e.pointerId) return
          const mx = e.clientX - s.x
          const my = e.clientY - s.y
          if (!s.locked) {
            if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
            s.locked = Math.abs(mx) > Math.abs(my) * 1.2 ? 'x' : 'y'
            if (s.locked === 'x') {
              swiped.current = true
              setDragging(true)
              ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
            }
          }
          if (s.locked !== 'x') return
          last.current = { x: e.clientX, t: e.timeStamp }
          const has = (mx * FORWARD > 0 && right) || (mx * FORWARD < 0 && left)
          // Free up to the trigger, then it gets heavier; no action that way: barely moves.
          const abs = Math.abs(mx)
          const eased = !has ? abs / 6 : abs <= TRIGGER ? abs : TRIGGER + (abs - TRIGGER) * 0.45
          const next = Math.sign(mx) * Math.min(MAX, eased)
          const isArmed = Math.abs(next) >= TRIGGER && !!has
          if (isArmed !== armed.current) {
            armed.current = isArmed
            if (isArmed) haptic()
          }
          setDx(next)
        }}
        onPointerUp={(e) => {
          const s = start.current
          // A quick flick past a little way counts as a full swipe.
          const v = s && last.current ? (e.clientX - s.x) / Math.max(1, e.timeStamp - s.t) : 0
          const flick = s?.locked === 'x' && Math.abs(v) > 0.6 && Math.abs(dx) > 32
          const dir = dx > 0 ? 'right' : 'left'
          const a = armed.current || flick ? (along > 0 ? right : along < 0 ? left : undefined) : undefined
          if (a) {
            if (!armed.current) haptic()
            start.current = null
            armed.current = false
            run(a, dir)
          } else reset()
        }}
        onPointerCancel={reset}
        onClickCapture={(e) => {
          // A swipe shouldn't also count as a tap on the row.
          if (swiped.current || leaving) {
            swiped.current = false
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
