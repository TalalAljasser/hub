import { ChevronRight } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import { cx } from './ui'

/**
 * A hub tile: a card with a coloured icon, a label and a glimpse of a section.
 * Tapping it opens the section. Put it in a grid cell; `className` can add
 * `col-span-2` etc. Tiles are a div, not a button, so they can hold their own
 * buttons (call e.stopPropagation() in those).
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
  // A div, not a button, so tiles can hold their own buttons (like task ticks).
  const onKey = (e: KeyboardEvent) => {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      onOpen()
    }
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

