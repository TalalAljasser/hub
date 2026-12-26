import { Check, X } from 'lucide-react'
import { useEffect, useInsertionEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type RefObject } from 'react'
import { msg, t } from '../i18n'
import { COLORS, type ColorName, type Priority } from '../types'
import { DOT } from '../lib/colors'
import { haptic } from '../lib/haptics'

export function cx(...c: (string | false | 0 | null | undefined)[]): string {
  return c.filter(Boolean).join(' ')
}

/**
 * `relative` plus a touch area of at least 44 × 44px (`tap-target` in index.css) for a
 * control drawn smaller. A caller that positions the control itself keeps its position.
 */
function tapArea(className?: string): string {
  return /(^|\s)(absolute|fixed|sticky)(\s|$)/.test(className ?? '') ? 'tap-target' : 'relative tap-target'
}

type BtnVariant = 'primary' | 'ghost' | 'subtle' | 'danger'

const VARIANTS: Record<BtnVariant, string> = {
  primary: 'bg-accent-600 text-white hover:bg-accent-700 active:bg-accent-800 disabled:bg-accent-600/50',
  subtle:
    'bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700',
  ghost: 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
  danger: 'text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10',
}

export function Button({
  variant = 'subtle',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition duration-150 select-none active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100',
        tapArea(className),
        size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm',
        VARIANTS[variant],
        className,
      )}
    />
  )
}

export function IconButton({
  label,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={cx(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition duration-150 select-none hover:bg-slate-100 hover:text-slate-800 active:scale-90 disabled:active:scale-100 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
        tapArea(className),
        className,
      )}
    />
  )
}

export function Card({
  title,
  icon,
  action,
  children,
  className,
}: {
  title?: ReactNode
  icon?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cx('card p-4', className)}>
      {(title || action) && (
        <header className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            {icon}
            {title}
          </h2>
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

/** The row under a section's title bar: a short summary and the section's main action. */
export function PageHeader({ subtitle, action }: { title?: string; subtitle?: ReactNode; action?: ReactNode }) {
  if (!subtitle && !action) return null
  return (
    <div className="mb-4 flex min-h-9 items-center justify-between gap-3">
      {subtitle ? <p className="text-sm text-slate-500 dark:text-slate-400">{subtitle}</p> : <span />}
      {action}
    </div>
  )
}

/* ---------- Focus in sheets and panels ---------- */

/** What Tab can land on. */
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  'iframe',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',')

function tabbable(box: HTMLElement): HTMLElement[] {
  return Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0 && !el.closest('[inert]'))
}

/** Open sheets and panels, newest last. Only the newest keeps Tab inside itself. */
const openDialogs: HTMLElement[] = []
/** How many open sheets or panels made each element inert. Anything made inert elsewhere is left alone. */
const inertCount = new WeakMap<Element, number>()
const NEVER_INERT = new Set(['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE', 'NOSCRIPT'])

/**
 * Makes everything in the app around `dialog` inert, so taps, Tab and screen readers
 * can't reach what's behind it. Toasts (live regions) stay usable for their Undo, and
 * nothing outside the app's root is touched (a library's sign-in window keeps working).
 * Returns the undo.
 */
function inertAround(dialog: HTMLElement): () => void {
  const root = dialog.closest('#root') ?? document.body
  const changed: HTMLElement[] = []
  for (let node: HTMLElement = dialog; node !== root && node.parentElement; node = node.parentElement) {
    for (const el of Array.from(node.parentElement.children)) {
      if (el === node || !(el instanceof HTMLElement) || NEVER_INERT.has(el.tagName) || el.hasAttribute('aria-live')) continue
      const n = inertCount.get(el)
      if (n === undefined && el.inert) continue
      inertCount.set(el, (n ?? 0) + 1)
      el.inert = true
      changed.push(el)
    }
  }
  return () => {
    for (const el of changed) {
      const n = (inertCount.get(el) ?? 1) - 1
      if (n > 0) {
        inertCount.set(el, n)
      } else {
        inertCount.delete(el)
        el.inert = false
      }
    }
  }
}

/**
 * For a sheet or panel while `open`: moves focus into it (unless something inside already
 * has it, like an autoFocus field), keeps Tab inside it, makes the rest of the app inert,
 * and when it closes puts focus back where it was. `ref` is the dialog's outer element,
 * which needs tabIndex={-1} so it can take focus itself.
 */
export function useModal(ref: RefObject<HTMLElement | null>, open: boolean) {
  const openerRef = useRef<HTMLElement | null>(null)
  // Noted before an autoFocus field inside takes focus, which happens ahead of ordinary effects.
  useInsertionEffect(() => {
    if (open) openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }, [open])
  useEffect(() => {
    const box = ref.current
    if (!open || !box) return
    const opener = openerRef.current
    openDialogs.push(box)
    const undoInert = inertAround(box)
    if (!box.contains(document.activeElement)) box.focus({ preventScroll: true })

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || openDialogs[openDialogs.length - 1] !== box) return
      const active = document.activeElement
      // Focus is in something drawn on top that isn't ours (a library's sign-in window): leave it be.
      if (active && active !== document.body && !box.contains(active)) return
      const items = tabbable(box)
      if (items.length === 0) {
        e.preventDefault()
        box.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const outside = !active || !box.contains(active) || active === box
      if (e.shiftKey && (outside || active === first)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (outside || active === last)) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      const i = openDialogs.lastIndexOf(box)
      if (i >= 0) openDialogs.splice(i, 1)
      undoInert()
      if (opener && opener !== document.body && opener.isConnected && !opener.closest('[inert]')) opener.focus({ preventScroll: true })
    }
  }, [ref, open])
}

let scrollLocks = 0

/**
 * Keeps the page behind from scrolling while `on`. Counted, because these overlap: search
 * can open a section and leave after it, and each used to put back what it had found.
 */
export function useScrollLock(on: boolean) {
  useEffect(() => {
    if (!on) return
    if (scrollLocks++ === 0) document.body.style.overflow = 'hidden'
    return () => {
      if (--scrollLocks === 0) document.body.style.overflow = ''
    }
  }, [on])
}

/** When an open sheet last went away without closing (swapped for another). */
let sheetSwappedAt = -Infinity

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
}) {
  const { mounted, closing } = usePresence(open, 180)
  // While it slides away, keep showing what it showed (callers often clear their state on close).
  const last = useRef({ title, children, footer })
  if (open) last.current = { title, children, footer }
  const shown = open ? { title, children, footer } : last.current
  const [drag, setDrag] = useState(0)
  const dragStart = useRef<{ y: number; id: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useModal(box, open)
  // One open sheet swapped for another (a list for its editor) shouldn't replay the
  // entrance. Layout effects, so the old one's cleanup runs before the new one checks,
  // and the class comes off before anything is painted.
  const [swapped, setSwapped] = useState(false)
  if (!mounted && swapped) setSwapped(false)
  const openNow = useRef(open)
  useLayoutEffect(() => {
    openNow.current = open
  })
  useLayoutEffect(() => {
    if (openNow.current && performance.now() - sheetSwappedAt < 100) setSwapped(true)
    return () => {
      if (openNow.current) sheetSwappedAt = performance.now()
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  useScrollLock(open)

  if (!mounted) return null
  return (
    <div
      ref={box}
      tabIndex={-1}
      className={cx('fixed inset-0 z-50 flex items-end justify-center outline-none md:items-center', closing && 'pointer-events-none')}
      role="dialog"
      aria-modal="true"
      aria-label={shown.title}
      data-closing={closing || undefined}
    >
      <div className={cx('absolute inset-0 bg-slate-950/40 backdrop-blur-[2px]', closing ? 'animate-fade-out' : !swapped && 'animate-fade')} onClick={onClose} />
      <div
        className={cx(
          'pb-safe relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl md:max-w-lg md:rounded-2xl md:pb-0 dark:bg-slate-900',
          closing ? 'animate-sheet-out' : !swapped && 'animate-sheet',
          drag === 0 && 'transition-transform duration-200 ease-out',
        )}
        style={drag ? { transform: `translateY(${drag}px)` } : undefined}
      >
        {/* Pull the top of the sheet down to close it (phones). */}
        <header
          className="relative flex touch-none items-center justify-between border-b border-slate-100 px-4 py-3 select-none dark:border-slate-800"
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('button')) return
            dragStart.current = { y: e.clientY, id: e.pointerId }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const s = dragStart.current
            if (!s || s.id !== e.pointerId) return
            const dy = e.clientY - s.y
            setDrag(dy > 0 ? dy : dy / 8)
          }}
          onPointerUp={() => {
            const far = drag > 90
            dragStart.current = null
            setDrag(0)
            if (far) {
              haptic()
              onClose()
            }
          }}
          onPointerCancel={() => {
            dragStart.current = null
            setDrag(0)
          }}
        >
          <span aria-hidden className="absolute top-1.5 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-slate-200 md:hidden dark:bg-slate-700" />
          <h2 className="font-semibold">{shown.title}</h2>
          <IconButton label={t('Close')} onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">{shown.children}</div>
        {shown.footer && (
          <footer className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
            {shown.footer}
          </footer>
        )}
      </div>
    </div>
  )
}

/** The user asked for less motion. */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

type ScrollCall = (this: unknown, ...args: unknown[]) => void
let scrollCalmed = false

/**
 * Smooth scrolls started from code (scrollIntoView, scrollTo, scrollBy with
 * behavior: 'smooth') jump instead for people who asked for less motion. CSS can't reach
 * those calls, so App runs this once at start and every caller gets it, unchanged.
 */
export function instantScrollWhenReduced() {
  if (scrollCalmed || typeof window === 'undefined' || typeof Element === 'undefined') return
  scrollCalmed = true
  const calm = (call: ScrollCall): ScrollCall =>
    function (this: unknown, ...args: unknown[]) {
      const [options] = args
      if (options && typeof options === 'object' && (options as ScrollOptions).behavior === 'smooth' && reducedMotion()) args[0] = { ...options, behavior: 'auto' }
      call.apply(this, args)
    }
  for (const target of [Element.prototype, window] as unknown as Record<string, ScrollCall>[]) {
    for (const name of ['scrollIntoView', 'scrollTo', 'scrollBy']) if (typeof target[name] === 'function') target[name] = calm(target[name])
  }
}

/**
 * Keeps something on screen for `ms` after it closes so it can animate out.
 * `closing` is true during that time.
 */
export function usePresence(open: boolean, ms = 200): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  useEffect(() => {
    if (open || !mounted) return
    const t = setTimeout(() => setMounted(false), reducedMotion() ? 0 : ms)
    return () => clearTimeout(t)
  }, [open, mounted, ms])
  return { mounted: open || mounted, closing: !open && mounted }
}

/** A grey placeholder line while something loads. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cx('skeleton block h-3', className)} />
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label
      className="block"
      // A label passes a tap on its blank space to its first control. In a row of buttons
      // (colours, Weekly/Monthly) that would pick the first one.
      onClick={(e) => {
        if (e.currentTarget.control?.tagName === 'BUTTON' && !(e.target as Element).closest('button, a, input, select, textarea')) e.preventDefault()
      }}
    >
      <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400 dark:text-slate-500">{hint}</span>}
    </label>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        haptic()
        onChange(!checked)
      }}
      className={cx(
        'tap-target relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition duration-200 disabled:opacity-50',
        checked ? 'bg-accent-600' : 'bg-slate-300 dark:bg-slate-700',
      )}
    >
      <span
        className={cx(
          'inline-block h-5 w-5 shrink-0 rounded-full bg-white shadow transition duration-200 ease-[cubic-bezier(0.3,1.4,0.5,1)]',
          checked ? 'translate-x-5.5 rtl:-translate-x-5.5' : 'translate-x-0.5 rtl:-translate-x-0.5',
        )}
      />
    </button>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
}) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => {
            if (o.value !== value) haptic()
            onChange(o.value)
          }}
          className={cx(
            'tap-target relative rounded-md px-3 py-1 text-sm font-medium transition duration-150 select-none active:scale-95',
            value === o.value
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

const RING: Record<Priority, string> = {
  0: 'border-slate-300 dark:border-slate-600',
  1: 'border-sky-500',
  2: 'border-amber-500',
  3: 'border-rose-500',
}

export function CheckCircle({
  checked,
  onToggle,
  priority = 0,
  label,
}: {
  checked: boolean
  onToggle: () => void
  priority?: Priority
  label: string
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation()
        haptic()
        onToggle()
      }}
      className={cx(
        // A bigger invisible target than the circle itself, for thumbs.
        'group relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition duration-150 before:absolute before:-inset-2 active:scale-90',
        checked ? 'border-accent-600 bg-accent-600 text-white' : RING[priority],
      )}
    >
      <Check
        size={12}
        strokeWidth={3}
        className={cx('transition', checked ? 'animate-pop opacity-100' : 'opacity-0 group-hover:opacity-40')}
      />
    </button>
  )
}

/** Each colour's name, for screen readers. */
const COLOR_NAMES: Record<ColorName, string> = {
  teal: msg('teal'),
  sky: msg('sky'),
  violet: msg('violet'),
  rose: msg('rose'),
  amber: msg('amber'),
  lime: msg('lime'),
  slate: msg('slate'),
}

export function ColorPicker({ value, onChange }: { value: ColorName; onChange: (c: ColorName) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {COLORS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={t(COLOR_NAMES[c])}
          aria-pressed={value === c}
          onClick={() => onChange(c)}
          className={cx(
            'h-7 w-7 shrink-0 rounded-full ring-offset-2 transition ring-offset-white dark:ring-offset-slate-900',
            DOT[c],
            value === c && 'ring-2 ring-slate-900 dark:ring-white',
          )}
        />
      ))}
    </div>
  )
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      {icon && <div className="mb-3 text-slate-300 dark:text-slate-600">{icon}</div>}
      <p className="font-medium text-slate-600 dark:text-slate-300">{title}</p>
      {children && <div className="mt-1 max-w-xs text-sm text-slate-400 dark:text-slate-500">{children}</div>}
    </div>
  )
}

export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium', className)}>
      {children}
    </span>
  )
}
