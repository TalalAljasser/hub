import type { KeyboardEvent, ReactNode } from 'react'
import type { Go } from '../lib/hooks'
import { SECTION_BY_ROUTE, type Section } from '../sections'
import { cx } from './ui'

/**
 * One section on the hub grid: its icon and name over a glimpse of what's in it.
 * Tapping it opens the section (with `params`, e.g. a tab). It's a div, not a
 * button, so it can hold its own buttons (call e.stopPropagation() in those).
 */
export function Square({
  section,
  go,
  params,
  meta,
  children,
}: {
  section: Section['route']
  go: Go
  params?: Record<string, string>
  meta?: ReactNode
  children: ReactNode
}) {
  const { title, icon: Icon, tone } = SECTION_BY_ROUTE[section]
  const open = () => go(section, params)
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
      aria-label={`Open ${title}`}
      onClick={open}
      onKeyDown={onKey}
      className="card relative flex aspect-square min-w-0 cursor-pointer flex-col overflow-hidden p-3.5 text-left transition outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-accent-500 active:scale-[0.98] md:p-4 dark:hover:border-slate-700"
    >
      <span aria-hidden className={cx('pointer-events-none absolute inset-0 opacity-[0.10] [mask-image:linear-gradient(to_bottom,black,transparent_75%)] dark:opacity-[0.16]', tone)} />
      <div className="relative flex items-center gap-2">
        <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white', tone)}>
          <Icon size={16} strokeWidth={2.25} />
        </span>
        <span className="shrink-0 text-[15px] font-semibold tracking-tight">{title}</span>
        {meta && <span className="ml-auto flex min-w-0 items-center gap-1 truncate text-xs text-slate-400 tabular-nums dark:text-slate-500">{meta}</span>}
      </div>
      <div className="relative mt-3 flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  )
}
