import { ChevronRight } from 'lucide-react'
import { createContext, useContext, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './ui'

/**
 * How tiles draw themselves. 'card': a card of its own. 'part': one part of a
 * section preview on the hub (the section card draws the frame and title);
 * 'solo': the only part of its section, so it shows no label of its own.
 */
export type TileLook = 'card' | 'part' | 'solo'
export const TileLookContext = createContext<TileLook>('card')

/**
 * A hub tile: a glimpse of a section with a label. Tapping it opens the section.
 * Tiles are a div, not a button, so they can hold their own buttons (call
 * e.stopPropagation() in those).
 */
export function Tile({
  label,
  icon,
  tone,
  meta,
  onOpen,
  className,
  children,
}: {
  label: string
  icon: ReactNode
  tone: string
  meta?: ReactNode
  onOpen: () => void
  className?: string
  children: ReactNode
}) {
  const look = useContext(TileLookContext)
  // A div, not a button, so tiles can hold their own buttons (like task ticks).
  const onKey = (e: KeyboardEvent) => {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      onOpen()
    }
  }
  if (look !== 'card') {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label={`Open ${label}`}
        onClick={onOpen}
        onKeyDown={onKey}
        className="flex min-w-0 flex-1 cursor-pointer flex-col px-4 pt-3 pb-4 text-left transition outline-none hover:bg-slate-50 focus-visible:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/40 dark:focus-visible:bg-slate-800/40 dark:active:bg-slate-800/70"
      >
        {look === 'part' ? (
          <div className="mb-2 flex items-center gap-2">
            <span className="truncate text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">{label}</span>
            {meta && <span className="ml-auto shrink-0 text-xs text-slate-400 dark:text-slate-500">{meta}</span>}
          </div>
        ) : (
          // Alone in its section: the meta sits up by the section's title (the section card is `relative`).
          meta && <span className="absolute top-5 right-11 text-xs leading-4 text-slate-400 dark:text-slate-500">{meta}</span>
        )}
        <div className="flex flex-1 flex-col">{children}</div>
      </div>
    )
  }
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open ${label}`}
      onClick={onOpen}
      onKeyDown={onKey}
      className={cx(
        'card group flex min-h-36 cursor-pointer flex-col p-4 text-left transition outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-accent-500 active:scale-[0.99] dark:hover:border-slate-700',
        className,
      )}
    >
      <div className="mb-3 flex items-center gap-2">
        <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] text-white', tone)}>{icon}</span>
        <span className="truncate text-[13px] font-semibold text-slate-600 dark:text-slate-300">{label}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
          {meta}
          <ChevronRight size={15} className="transition group-hover:translate-x-0.5" />
        </span>
      </div>
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  )
}

