import { Check, ChevronDown } from 'lucide-react'
import { useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { useMedia } from '../features/calendar/hooks'
import { formatNumber, t } from '../i18n'
import { haptic } from '../lib/haptics'
import { GRID_COLUMNS, nextTabIndex, planTabs, selectedPill } from './tabLayout'
import { Sheet, cx } from './ui'

export interface TabItem<T extends string = string> {
  value: T
  label: string
  /** Shown before the label, e.g. a list's colour dot. */
  icon?: ReactNode
  /** Shown after the label, e.g. how many tasks are due. Hidden when 0. */
  count?: number
  /**
   * Tabs belong to groups (Tasks: its views, then your lists). Where the group changes,
   * bigger screens draw a divider and the More sheet shows the group's name as a heading.
   */
  group?: string
}

/** A button after the tabs that does something rather than opening a tab, e.g. Tasks' "New list". */
export interface TabAction {
  label: string
  icon?: ReactNode
  onClick: () => void
}

const PILL =
  'inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-full border py-1.5 text-center leading-tight font-medium break-words hyphens-auto transition duration-150 outline-none select-none active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950'
const ON = 'border-accent-600 bg-accent-600 text-white shadow-sm'
const OFF =
  'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white'

/**
 * A page's tabs, all of them findable: on a phone they sit in balanced rows of equal
 * pills (no sideways scrolling), and past six the last pill is More, which opens a
 * sheet with the rest. On bigger screens every tab shows and the row wraps. Left and
 * right arrows move between tabs (the other way round in right-to-left layouts), Home
 * and End jump to the ends, and Enter or Space opens one.
 */
export function TabBar<T extends string>({
  label,
  tabs,
  value,
  onChange,
  action,
  className,
}: {
  /** What the tabs are, for screen readers and as the More sheet's title, e.g. "Money sections". */
  label: string
  tabs: TabItem<T>[]
  value: T
  onChange: (value: T) => void
  action?: TabAction
  className?: string
}) {
  const narrow = useMedia('(max-width: 767px)')
  const plan = planTabs(tabs.length, narrow)
  const index = tabs.findIndex((t) => t.value === value)
  const marked = selectedPill(index, plan)
  const inMore = plan.more && marked === plan.shown
  const [sheet, setSheet] = useState(false)
  const list = useRef<HTMLDivElement>(null)

  const pick = (v: T) => {
    if (v !== value) haptic()
    onChange(v)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const pills = [...(list.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])]
    const at = pills.indexOf(document.activeElement as HTMLElement)
    if (at < 0) return
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const next = nextTabIndex(at, e.key, pills.length, rtl)
    if (next === null) return
    e.preventDefault()
    pills[next].focus()
  }

  const shown = tabs.slice(0, plan.shown)
  const rest = tabs.slice(plan.shown)
  const span = (i: number): CSSProperties | undefined => (plan.spans[i] ? { gridColumn: `span ${plan.spans[i]} / span ${plan.spans[i]}` } : undefined)
  // Padding and text size: roomy on bigger screens, tighter on a phone, and tightest when four share a row.
  const fit = (i: number) => (!narrow ? 'px-4 text-sm' : plan.spans[i] <= GRID_COLUMNS / 4 ? 'px-1 text-[13px]' : 'px-2 text-sm')

  const tablist = (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      aria-orientation="horizontal"
      onKeyDown={onKeyDown}
      className={narrow ? 'grid gap-1.5' : 'flex min-w-0 flex-wrap gap-1.5'}
      style={narrow ? { gridTemplateColumns: `repeat(${GRID_COLUMNS}, minmax(0, 1fr))` } : undefined}
    >
      {shown.map((t, i) => (
        <TabPill
          key={t.value}
          tab={t}
          selected={i === index}
          focusable={i === marked}
          divider={!narrow && i > 0 && t.group !== shown[i - 1].group}
          fit={fit(i)}
          style={span(i)}
          onClick={() => pick(t.value)}
        />
      ))}
      {plan.more && (
        <button
          type="button"
          role="tab"
          aria-selected={inMore}
          aria-haspopup="dialog"
          aria-expanded={sheet}
          tabIndex={inMore ? 0 : -1}
          onClick={() => {
            haptic()
            setSheet(true)
          }}
          style={span(plan.shown)}
          className={cx(PILL, fit(plan.shown), 'gap-1', inMore ? ON : OFF)}
        >
          {inMore ? (
            <>
              {/* The open tab is behind More, so More shows its name (without its icon, to leave room). */}
              <span className="sr-only">{t('More:')} </span>
              <span className="min-w-0 truncate">{tabs[index].label}</span>
            </>
          ) : (
            <span>{t('More')}</span>
          )}
          <ChevronDown size={14} aria-hidden className="shrink-0 opacity-70" />
        </button>
      )}
    </div>
  )

  const actionButton = action && !plan.more && (
    <button type="button" onClick={action.onClick} className={cx(PILL, OFF, 'border-dashed px-4 text-sm', narrow && 'w-full')}>
      {action.icon}
      {action.label}
    </button>
  )

  return (
    <div className={cx(narrow ? 'space-y-1.5' : 'flex flex-wrap items-start gap-1.5', className)}>
      {tablist}
      {actionButton}
      {plan.more && (
        <Sheet open={sheet} onClose={() => setSheet(false)} title={label}>
          <ul className="space-y-0.5">
            {rest.map((t, i) => {
              const heading = t.group && (i === 0 || t.group !== rest[i - 1].group) ? t.group : null
              const on = t.value === value
              return (
                <li key={t.value}>
                  {heading && <h3 className="mt-3 mb-1 px-3 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{heading}</h3>}
                  <button
                    type="button"
                    aria-current={on ? 'page' : undefined}
                    onClick={() => {
                      setSheet(false)
                      pick(t.value)
                    }}
                    className={cx(
                      'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-start text-[15px] font-medium transition active:scale-[0.99]',
                      on ? 'bg-accent-50 text-accent-700 dark:bg-accent-500/15 dark:text-accent-300' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800',
                    )}
                  >
                    {t.icon}
                    <span className="min-w-0 flex-1 truncate">{t.label}</span>
                    {!!t.count && <span className="text-sm text-slate-400 tabular-nums dark:text-slate-500">{formatNumber(t.count)}</span>}
                    {on && <Check size={18} aria-hidden className="shrink-0" />}
                  </button>
                </li>
              )
            })}
          </ul>
          {action && (
            <button
              type="button"
              onClick={() => {
                setSheet(false)
                action.onClick()
              }}
              className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-xl border border-dashed border-slate-300 px-3 text-start text-[15px] font-medium text-slate-600 transition hover:bg-slate-100 active:scale-[0.99] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {action.icon}
              {action.label}
            </button>
          )}
        </Sheet>
      )}
    </div>
  )
}

function TabPill<T extends string>({
  tab,
  selected,
  focusable,
  divider,
  fit,
  style,
  onClick,
}: {
  tab: TabItem<T>
  selected: boolean
  /** The one pill the Tab key lands on (the rest are reached with the arrow keys). */
  focusable: boolean
  divider: boolean
  /** Padding and text size classes. */
  fit: string
  style?: CSSProperties
  onClick: () => void
}) {
  return (
    <>
      {divider && <span aria-hidden className="mx-1 w-px shrink-0 self-stretch bg-slate-200 dark:bg-slate-800" />}
      <button
        type="button"
        role="tab"
        aria-selected={selected}
        tabIndex={focusable ? 0 : -1}
        onClick={onClick}
        style={style}
        className={cx(PILL, fit, selected ? ON : OFF)}
      >
        {tab.icon}
        <span className="min-w-0">{tab.label}</span>
        {!!tab.count && <span className={cx('text-xs tabular-nums', selected ? 'text-white/80' : 'text-slate-400 dark:text-slate-500')}>{formatNumber(tab.count)}</span>}
      </button>
    </>
  )
}
