import type { LucideIcon } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { SquareSize } from '../features/types'
import { t } from '../i18n'
import { haptic } from '../lib/haptics'
import type { Go } from '../lib/hooks'
import { SECTION_BY_ROUTE, type Section } from '../sections'
import { cx } from './ui'

/** Grid cells each size takes (the grid is two across on a phone, four on a laptop). */
export const SIZE_CLASS: Record<SquareSize, string> = {
  small: '',
  wide: 'col-span-2',
  large: 'col-span-2 row-span-2',
}

/**
 * One square on the hub grid: its icon and name over a glimpse of what's in it.
 * Tapping a section's square opens the section (with `params`, e.g. a tab); a square
 * that isn't a section (Countdowns, Routines) gives its own `head` and `onOpen`.
 * It's a div, not a button, so it can hold its own buttons (call e.stopPropagation()
 * in those). `size` sets how many grid cells it covers; squares show more when bigger.
 */
export function Square({
  section,
  go,
  params,
  head,
  onOpen,
  meta,
  size = 'small',
  children,
}: {
  section?: Section['route']
  go?: Go
  params?: Record<string, string>
  head?: { title: string; icon: LucideIcon; tone: string }
  onOpen?: () => void
  meta?: ReactNode
  size?: SquareSize
  children: ReactNode
}) {
  const { title: english, icon: Icon, tone } = head ?? SECTION_BY_ROUTE[section ?? 'tasks']
  // Titles are English marked with msg() (a section's, Countdowns, Routines); one already translated stays as it is.
  const title = t(english)
  const open = () => {
    haptic()
    if (onOpen) onOpen()
    else if (section && go) go(section, params)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      open()
    }
  }
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={t('Open {title}', { title })}
      onClick={open}
      onKeyDown={onKey}
      className={cx(
        'card relative flex h-full min-h-0 min-w-0 cursor-pointer flex-col overflow-hidden p-3.5 text-start transition duration-150 outline-none select-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-accent-500 active:scale-[0.97] md:p-4 dark:hover:border-slate-700',
        SIZE_CLASS[size],
      )}
    >
      <span aria-hidden className={cx('pointer-events-none absolute inset-0 opacity-[0.10] [mask-image:linear-gradient(to_bottom,black,transparent_75%)] dark:opacity-[0.16]', tone)} />
      <div className="relative flex items-center gap-2">
        <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white', tone)}>
          <Icon size={16} strokeWidth={2.25} />
        </span>
        <span className="shrink-0 text-[15px] font-semibold tracking-tight">{title}</span>
        {meta && <span className="ms-auto flex min-w-0 items-center gap-1 truncate text-xs text-slate-400 tabular-nums dark:text-slate-500">{meta}</span>}
      </div>
      <div className="relative mt-3 flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  )
}
