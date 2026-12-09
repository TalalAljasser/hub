import { toast } from '../../components/Toast'
import { reducedMotion } from '../../components/ui'
import { haptic } from '../../lib/haptics'

/**
 * A small celebration: a success haptic and a light burst of confetti (a canvas, no
 * library). Call it when something worth a moment is finished: all of today's tasks,
 * every habit ring, a routine. With reduced motion (or celebrations off in Settings)
 * there's no confetti, just the haptic and the message. Calls close together count once.
 */

const KEY = 'hub-celebrate'
let lastAt = 0

export function celebrationsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setCelebrationsOn(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    /* private mode */
  }
}

export interface CelebrateOptions {
  /** Also shown as a toast, e.g. "All done for today" */
  message?: string
  /** Where the burst starts, in viewport pixels (default: a third of the way down, centred) */
  origin?: { x: number; y: number }
}

export function celebrate(opts: CelebrateOptions = {}): void {
  const now = Date.now()
  if (now - lastAt < 2500) return
  lastAt = now
  haptic('success')
  if (opts.message) toast(opts.message, { tone: 'success', ms: 3500 })
  if (typeof document === 'undefined' || !celebrationsOn() || reducedMotion()) return
  try {
    burst(opts.origin)
  } catch {
    /* no canvas: the haptic and message are enough */
  }
}

interface Bit {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  vr: number
  w: number
  h: number
  color: string
  round: boolean
}

const COLOURS = ['#F59E0B', '#F43F5E', '#0EA5E9', '#10B981', '#8B5CF6', '#FACC15']
const LIFE = 1700

function burst(origin?: { x: number; y: number }) {
  const w = window.innerWidth
  const h = window.innerHeight
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = `position:fixed;inset:0;width:${w}px;height:${h}px;pointer-events:none;z-index:70`
  document.body.append(canvas)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    canvas.remove()
    return
  }
  ctx.scale(dpr, dpr)

  const accent = getComputedStyle(document.documentElement).getPropertyValue('--a-500').trim()
  const colours = accent ? [accent, accent, ...COLOURS] : COLOURS
  const ox = origin?.x ?? w / 2
  const oy = origin?.y ?? h * 0.35
  const count = w < 500 ? 70 : 100
  const bits: Bit[] = Array.from({ length: count }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1
    const speed = 0.45 + Math.random() * 0.75
    return {
      x: ox,
      y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.15,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.02,
      w: 5 + Math.random() * 5,
      h: 3 + Math.random() * 4,
      color: colours[Math.floor(Math.random() * colours.length)],
      round: Math.random() < 0.3,
    }
  })

  const start = performance.now()
  let prev = start
  const done = () => canvas.remove()
  // If the page is hidden, frames stop; make sure the canvas still goes.
  const fallback = setTimeout(done, LIFE + 500)
  const frame = (t: number) => {
    const dt = Math.min(32, t - prev)
    prev = t
    const age = t - start
    ctx.clearRect(0, 0, w, h)
    const alpha = age > LIFE - 450 ? Math.max(0, (LIFE - age) / 450) : 1
    ctx.globalAlpha = alpha
    for (const b of bits) {
      b.vy += 0.0016 * dt
      b.vx *= 0.992
      b.vy *= 0.992
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.r += b.vr * dt
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.rotate(b.r)
      ctx.fillStyle = b.color
      if (b.round) {
        ctx.beginPath()
        ctx.arc(0, 0, b.h / 1.6, 0, Math.PI * 2)
        ctx.fill()
      } else {
        // A flat piece of paper turning over: its height wobbles.
        ctx.fillRect(-b.w / 2, (-b.h / 2) * Math.cos(b.r * 3), b.w, b.h * Math.cos(b.r * 3))
      }
      ctx.restore()
    }
    if (age < LIFE) requestAnimationFrame(frame)
    else {
      clearTimeout(fallback)
      done()
    }
  }
  requestAnimationFrame(frame)
}
