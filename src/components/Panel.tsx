import { ChevronLeft, X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { t } from '../i18n'
import { IconButton, cx, useModal } from './ui'

/**
 * A section opened from the hub: full screen on a phone, a large floating
 * panel on a laptop. Escape, the backdrop, "Hub" or × close it. While `closing`
 * it animates away and ignores input (App keeps it mounted for that moment).
 * `back` swaps "Hub" for a step back inside the section (Settings → Notifications).
 */
export function Panel({
  title,
  onClose,
  closing,
  back,
  children,
}: {
  title: string
  onClose: () => void
  closing?: boolean
  back?: { label: string; onClick: () => void }
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  useModal(box, !closing)

  useEffect(() => {
    if (closing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Let an open editor sheet handle Escape first.
      if (document.querySelector('[role="dialog"][aria-modal="true"]:not([data-panel]):not([data-closing])')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose, closing])

  // Start each section (and each page inside one) at the top. Focus left on a button
  // that has gone with the old page comes back to the panel, so the keyboard isn't lost.
  useEffect(() => {
    scroller.current?.scrollTo(0, 0)
    const el = box.current
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
  }, [title])

  return (
    <div
      ref={box}
      tabIndex={-1}
      className={cx('fixed inset-0 z-40 flex outline-none md:items-center md:justify-center md:p-6 lg:p-10', closing && 'pointer-events-none')}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-panel
      data-closing={closing || undefined}
    >
      <div className={cx('absolute inset-0 hidden bg-slate-950/45 backdrop-blur-sm md:block', closing ? 'animate-fade-out' : 'animate-fade')} onClick={onClose} />
      <div
        className={cx(
          'relative flex h-full w-full flex-col overflow-hidden bg-slate-50 md:h-full md:max-h-[920px] md:max-w-5xl md:rounded-3xl md:border md:border-slate-200/70 md:shadow-2xl dark:bg-slate-950 md:dark:border-slate-800',
          closing ? 'animate-panel-out' : 'animate-panel',
        )}
      >
        <header className="pt-safe shrink-0 border-b border-slate-200/70 bg-slate-50/90 backdrop-blur dark:border-slate-800/70 dark:bg-slate-950/90">
          <div className="relative flex h-12 items-center justify-between gap-2 px-2 md:h-14 md:px-4">
            <button
              type="button"
              onClick={back ? back.onClick : onClose}
              className={cx(
                'tap-target relative z-10 flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[17px] text-accent-600 transition active:opacity-60 dark:text-accent-400',
                !back && 'md:hidden',
              )}
            >
              <ChevronLeft size={24} strokeWidth={2.25} className="rtl:-scale-x-100" /> {back ? back.label : t('Hub')}
            </button>
            <h1 className="pointer-events-none absolute inset-x-0 text-center text-[17px] font-semibold md:static md:flex-1 md:text-start md:text-xl md:font-bold md:tracking-tight">
              {title}
            </h1>
            <span className="hidden md:block">
              <IconButton label={t('Close')} onClick={onClose}>
                <X size={20} />
              </IconButton>
            </span>
          </div>
        </header>
        <div ref={scroller} className="flex-1 overflow-y-auto overscroll-contain">
          <div className="pb-safe mx-auto w-full max-w-5xl px-4 pt-4 pb-10 md:px-6 md:pt-5">{children}</div>
        </div>
      </div>
    </div>
  )
}
