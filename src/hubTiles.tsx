import { ArrowDown, ArrowUp, Eye, EyeOff, RectangleHorizontal, Square as SquareIcon, type LucideIcon } from 'lucide-react'
import { Component, type ComponentType, type ReactNode } from 'react'
import { Button, IconButton, Sheet, cx } from './components/ui'
import { CalendarSquare, IdeasSquare, TasksSquare } from './features/core/tiles'
import { FaithSquare } from './features/faith/tiles'
import { HealthSquare } from './features/health/tiles'
import { COUNTDOWN_LOOK, CountdownsSquare } from './features/hub/CountdownsSheet'
import { ROUTINE_LOOK, RoutinesSquare } from './features/hub/RoutinesSheet'
import { LifeSquare } from './features/life/tiles'
import { MailSquare } from './features/mail/tiles'
import { MoneySquare } from './features/money/tiles'
import { useSectionState } from './features/profile/hooks'
import { SchoolSquare } from './features/school/tiles'
import type { SquareProps, SquareSize } from './features/types'
import { msg, t } from './i18n'
import { reportCrash } from './lib/crash'
import { haptic } from './lib/haptics'
import { useSetting } from './lib/hooks'
import { SECTION_BY_ROUTE, type Section } from './sections'

/** A square on the hub grid: a section's, or one of the hub's own (Countdowns, Routines). */
export interface HubSquare {
  id: string
  /** English, marked with msg(): show it with t(). */
  title: string
  icon: LucideIcon
  tone: string
  Component: ComponentType<SquareProps>
  /** The section it belongs to: its square is only offered while that section is on (Faith, School). */
  section?: Section['route']
}

function section(id: Section['route'], Component: ComponentType<SquareProps>): HubSquare {
  const { title, icon, tone } = SECTION_BY_ROUTE[id]
  return { id, title, icon, tone, Component, section: id }
}

/** Every square the hub can show, in the default order (two per row on a phone). */
export const HUB_SQUARES: HubSquare[] = [
  section('prayer', FaithSquare),
  section('calendar', CalendarSquare),
  section('tasks', TasksSquare),
  section('mail', MailSquare),
  section('school', SchoolSquare),
  section('health', HealthSquare),
  section('money', MoneySquare),
  section('life', LifeSquare),
  section('ideas', IdeasSquare),
  { id: 'countdowns', ...COUNTDOWN_LOOK, Component: CountdownsSquare },
  { id: 'routines', ...ROUTINE_LOOK, Component: RoutinesSquare },
]

const BY_ID = new Map(HUB_SQUARES.map((s) => [s.id, s]))

export interface HubLayout {
  /** Square ids */
  order: string[]
  /** Hidden square ids */
  hidden: string[]
  /** Square id -> size; missing means small */
  sizes?: Record<string, SquareSize>
}

const DEFAULT_LAYOUT: HubLayout = { order: [], hidden: [], sizes: {} }

/** Saved order, with squares added in later versions slotted in at their default place. */
export function arrange(layout: HubLayout, squares: HubSquare[] = HUB_SQUARES): HubSquare[] {
  const ids = new Set(squares.map((s) => s.id))
  const out = layout.order.filter((id) => ids.has(id) && BY_ID.has(id))
  squares.forEach((s, i) => {
    if (out.includes(s.id)) return
    // Put a new square after the one that comes before it by default.
    const before = squares
      .slice(0, i)
      .reverse()
      .find((b) => out.includes(b.id))
    out.splice(before ? out.indexOf(before.id) + 1 : 0, 0, s.id)
  })
  return out.map((id) => BY_ID.get(id)!)
}

/**
 * Which squares this device offers (none for a section that's turned off, see
 * features/profile/sections.ts), in its order, plus the layout and a way to save it.
 * Each device can differ.
 */
export function useHubLayout(): [HubSquare[], HubLayout, (l: HubLayout) => void] {
  const [layout, setLayout] = useSetting<HubLayout>('hub-grid', DEFAULT_LAYOUT)
  const { enabled, loaded } = useSectionState()
  // No squares until the profile has loaded, so Faith and School never flash in or out.
  const offered = loaded ? HUB_SQUARES.filter((s) => !s.section || enabled.has(s.section)) : []
  return [arrange(layout, offered), layout, (l) => void setLayout(l)]
}

export function sizeOf(layout: HubLayout, id: string): SquareSize {
  return layout.sizes?.[id] ?? 'small'
}

/** A square that breaks shouldn't take the whole hub down with it. */
export class TileBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.warn('Hub square failed:', e)
    reportCrash(e)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** A small square, a wide rectangle, a big square. `aria` names the button, with the square's {title}. */
const SIZES: { value: SquareSize; label: string; aria: string; icon: LucideIcon; px: number }[] = [
  { value: 'small', label: msg('Small'), aria: msg('Small {title}'), icon: SquareIcon, px: 11 },
  { value: 'wide', label: msg('Wide'), aria: msg('Wide {title}'), icon: RectangleHorizontal, px: 17 },
  { value: 'large', label: msg('Large'), aria: msg('Large {title}'), icon: SquareIcon, px: 17 },
]

export function EditHubSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [squares, layout, setLayout] = useHubLayout()
  const ids = squares.map((s) => s.id)
  const move = (id: string, by: number) => {
    const i = ids.indexOf(id)
    const j = i + by
    if (j < 0 || j >= ids.length) return
    const next = [...ids]
    ;[next[i], next[j]] = [next[j], next[i]]
    haptic()
    setLayout({ ...layout, order: next })
  }
  const toggle = (id: string) => {
    const hidden = layout.hidden.includes(id) ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id]
    haptic()
    setLayout({ ...layout, order: ids, hidden })
  }
  const resize = (id: string, size: SquareSize) => {
    haptic()
    setLayout({ ...layout, order: ids, sizes: { ...layout.sizes, [id]: size } })
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('Edit hub')}
      footer={
        <>
          <Button variant="ghost" onClick={() => setLayout(DEFAULT_LAYOUT)}>
            {t('Reset')}
          </Button>
          <Button variant="primary" onClick={onClose}>
            {t('Done')}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
        {t('Choose the squares on your hub, their order and size: small, wide or large (bigger ones show more). This device only, so your phone and laptop can differ. A hidden section still opens from search (⌘K).')}
      </p>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {squares.map((s, i) => {
          const { icon: Icon, tone } = s
          const title = t(s.title)
          const hidden = layout.hidden.includes(s.id)
          const size = sizeOf(layout, s.id)
          return (
            <li key={s.id} className="flex items-center gap-1.5 py-1.5">
              <button
                type="button"
                onClick={() => toggle(s.id)}
                aria-pressed={!hidden}
                aria-label={hidden ? t('Show {title}', { title }) : t('Hide {title}', { title })}
                className={cx(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition active:scale-90',
                  hidden ? 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800' : 'text-accent-600 hover:bg-accent-50 dark:text-accent-400 dark:hover:bg-slate-800',
                )}
              >
                {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
              <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white', tone, hidden && 'opacity-40')}>
                <Icon size={16} />
              </span>
              <span className={cx('min-w-0 flex-1 truncate text-[15px]', hidden && 'text-slate-400 line-through dark:text-slate-500')}>{title}</span>
              <span role="group" aria-label={t('{title} size', { title })} className={cx('flex shrink-0 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800', hidden && 'opacity-40')}>
                {SIZES.map(({ value, label, aria, icon: SizeIcon, px }) => (
                  <button
                    key={value}
                    type="button"
                    disabled={hidden}
                    onClick={() => resize(s.id, value)}
                    aria-pressed={size === value}
                    aria-label={t(aria, { title })}
                    title={t(label)}
                    className={cx(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition active:scale-90',
                      size === value ? 'bg-white text-accent-600 shadow-sm dark:bg-slate-600 dark:text-white' : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200',
                    )}
                  >
                    <SizeIcon size={px} strokeWidth={size === value ? 2.5 : 2} />
                  </button>
                ))}
              </span>
              <IconButton label={t('Move {title} up', { title })} onClick={() => move(s.id, -1)} disabled={i === 0} className="h-8 w-8 shrink-0 disabled:opacity-30">
                <ArrowUp size={16} />
              </IconButton>
              <IconButton label={t('Move {title} down', { title })} onClick={() => move(s.id, 1)} disabled={i === squares.length - 1} className="h-8 w-8 shrink-0 disabled:opacity-30">
                <ArrowDown size={16} />
              </IconButton>
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}
