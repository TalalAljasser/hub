import { ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-react'
import { Component, type ComponentType, type ReactNode } from 'react'
import { Button, IconButton, Sheet, cx } from './components/ui'
import { CalendarSquare, IdeasSquare, TasksSquare } from './features/core/tiles'
import { FaithSquare } from './features/faith/tiles'
import { HealthSquare } from './features/health/tiles'
import { LifeSquare } from './features/life/tiles'
import { MailSquare } from './features/mail/tiles'
import { MoneySquare } from './features/money/tiles'
import { SchoolSquare } from './features/school/tiles'
import type { SquareProps } from './features/types'
import { useSetting } from './lib/hooks'
import { SECTION_BY_ROUTE, type Section } from './sections'

/** A section's square on the hub grid. */
export interface HubSquare {
  id: Section['route']
  Component: ComponentType<SquareProps>
}

/** Every square the hub can show, in the default order (two per row on a phone). */
export const HUB_SQUARES: HubSquare[] = [
  { id: 'prayer', Component: FaithSquare },
  { id: 'calendar', Component: CalendarSquare },
  { id: 'tasks', Component: TasksSquare },
  { id: 'mail', Component: MailSquare },
  { id: 'school', Component: SchoolSquare },
  { id: 'health', Component: HealthSquare },
  { id: 'money', Component: MoneySquare },
  { id: 'life', Component: LifeSquare },
  { id: 'ideas', Component: IdeasSquare },
]

const BY_ID = new Map(HUB_SQUARES.map((s) => [s.id as string, s]))

export interface HubLayout {
  /** Section ids */
  order: string[]
  /** Hidden section ids */
  hidden: string[]
}

const DEFAULT_LAYOUT: HubLayout = { order: [], hidden: [] }

/** Saved order, with squares added in later versions slotted in at their default place. */
export function arrange(layout: HubLayout): HubSquare[] {
  const out = layout.order.filter((id) => BY_ID.has(id))
  HUB_SQUARES.forEach((s, i) => {
    if (out.includes(s.id)) return
    // Put a new square after the one that comes before it by default.
    const before = HUB_SQUARES.slice(0, i)
      .reverse()
      .find((b) => out.includes(b.id))
    out.splice(before ? out.indexOf(before.id) + 1 : 0, 0, s.id)
  })
  return out.map((id) => BY_ID.get(id)!)
}

/** Which squares this device shows, and in what order (each device can differ). */
export function useHubLayout(): [HubSquare[], HubLayout, (l: HubLayout) => void] {
  const [layout, setLayout] = useSetting<HubLayout>('hub-grid', DEFAULT_LAYOUT)
  return [arrange(layout), layout, (l) => void setLayout(l)]
}

/** A square that breaks shouldn't take the whole hub down with it. */
export class TileBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.warn('Hub square failed:', e)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export function EditHubSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [squares, layout, setLayout] = useHubLayout()
  const ids = squares.map((s) => s.id as string)
  const move = (id: string, by: number) => {
    const i = ids.indexOf(id)
    const j = i + by
    if (j < 0 || j >= ids.length) return
    const next = [...ids]
    ;[next[i], next[j]] = [next[j], next[i]]
    setLayout({ ...layout, order: next })
  }
  const toggle = (id: string) => {
    const hidden = layout.hidden.includes(id) ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id]
    setLayout({ order: ids, hidden })
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Edit hub"
      footer={
        <>
          <Button variant="ghost" onClick={() => setLayout(DEFAULT_LAYOUT)}>
            Reset
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
        Choose the sections on your hub and their order. This device only, so your phone and laptop can differ. A hidden section still opens from search (⌘K).
      </p>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {squares.map((s, i) => {
          const { title, icon: Icon, tone } = SECTION_BY_ROUTE[s.id]
          const hidden = layout.hidden.includes(s.id)
          return (
            <li key={s.id} className="flex items-center gap-2 py-1.5">
              <button
                type="button"
                onClick={() => toggle(s.id)}
                aria-pressed={!hidden}
                aria-label={hidden ? `Show ${title}` : `Hide ${title}`}
                className={cx(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition',
                  hidden ? 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800' : 'text-accent-600 hover:bg-accent-50 dark:text-accent-400 dark:hover:bg-slate-800',
                )}
              >
                {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
              <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white', tone, hidden && 'opacity-40')}>
                <Icon size={16} />
              </span>
              <span className={cx('min-w-0 flex-1 truncate text-[15px]', hidden && 'text-slate-400 line-through dark:text-slate-500')}>{title}</span>
              <IconButton label={`Move ${title} up`} onClick={() => move(s.id, -1)} disabled={i === 0} className="disabled:opacity-30">
                <ArrowUp size={16} />
              </IconButton>
              <IconButton label={`Move ${title} down`} onClick={() => move(s.id, 1)} disabled={i === squares.length - 1} className="disabled:opacity-30">
                <ArrowDown size={16} />
              </IconButton>
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}
