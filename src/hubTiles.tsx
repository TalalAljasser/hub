import { ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-react'
import { Component, type ComponentType, type ReactNode } from 'react'
import { Button, IconButton, Sheet, cx } from './components/ui'
import { MusicTile, WeatherTile } from './features/connect/tiles'
import { IdeasTile, PrayerTile, TasksTile, UpNextTile, WeekTile } from './features/core/tiles'
import { QuranTile, RamadanTile } from './features/faith/tiles'
import { HabitsTile, RecoveryTile, WorkoutTile } from './features/health/tiles'
import { ComingUpTile, JournalTile } from './features/life/tiles'
import { MoneyTile } from './features/money/tiles'
import { ExamsTile, StudyTile } from './features/school/tiles'
import type { TileProps } from './features/types'
import { useSetting } from './lib/hooks'

export interface HubTile {
  id: string
  /** Name in the "Edit hub" list */
  name: string
  /** Grid size: '' = one column, otherwise e.g. 'col-span-2' */
  span: string
  Component: ComponentType<TileProps>
}

/** Every tile the hub can show, in the default order. */
export const HUB_TILES: HubTile[] = [
  { id: 'ramadan', name: 'Ramadan (only in Ramadan)', span: 'col-span-2', Component: RamadanTile },
  { id: 'prayer', name: 'Next prayer', span: '', Component: PrayerTile },
  { id: 'upnext', name: 'Up next', span: '', Component: UpNextTile },
  { id: 'tasks', name: 'Tasks', span: 'col-span-2 md:row-span-2', Component: TasksTile },
  { id: 'week', name: 'This week', span: 'col-span-2', Component: WeekTile },
  { id: 'weather', name: 'Weather', span: '', Component: WeatherTile },
  { id: 'exams', name: 'Next exam', span: '', Component: ExamsTile },
  { id: 'comingup', name: 'Coming up (birthdays, renewals)', span: 'col-span-2', Component: ComingUpTile },
  { id: 'habits', name: 'Habits', span: 'col-span-2', Component: HabitsTile },
  { id: 'recovery', name: 'Whoop recovery', span: 'col-span-2', Component: RecoveryTile },
  { id: 'money', name: 'Money', span: '', Component: MoneyTile },
  { id: 'journal', name: 'Journal', span: '', Component: JournalTile },
  { id: 'study', name: 'Study timer', span: '', Component: StudyTile },
  { id: 'workout', name: 'Workout', span: '', Component: WorkoutTile },
  { id: 'quran', name: 'Quran', span: '', Component: QuranTile },
  { id: 'music', name: 'Music', span: 'col-span-2', Component: MusicTile },
  { id: 'ideas', name: 'Ideas', span: 'col-span-2', Component: IdeasTile },
]

const BY_ID = new Map(HUB_TILES.map((t) => [t.id, t]))

export interface HubLayout {
  order: string[]
  hidden: string[]
}

const DEFAULT_LAYOUT: HubLayout = { order: [], hidden: [] }

/** Saved order, with tiles added in later versions slotted in at their default place. */
export function arrange(layout: HubLayout): HubTile[] {
  const known = layout.order.filter((id) => BY_ID.has(id))
  const out = [...known]
  HUB_TILES.forEach((t, i) => {
    if (out.includes(t.id)) return
    // Put a new tile after the tile that comes before it by default.
    const before = HUB_TILES.slice(0, i)
      .reverse()
      .find((b) => out.includes(b.id))
    out.splice(before ? out.indexOf(before.id) + 1 : 0, 0, t.id)
  })
  return out.map((id) => BY_ID.get(id)!)
}

/** Which tiles this device shows, and in what order (each device can differ). */
export function useHubLayout(): [HubTile[], HubLayout, (l: HubLayout) => void] {
  const [layout, setLayout] = useSetting<HubLayout>('hub-tiles', DEFAULT_LAYOUT)
  return [arrange(layout), layout, (l) => void setLayout(l)]
}

/** A tile that breaks shouldn't take the whole hub down with it. */
export class TileBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.warn('Tile failed:', e)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export function EditHubSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tiles, layout, setLayout] = useHubLayout()
  const ids = tiles.map((t) => t.id)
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
        Choose the tiles on your hub and their order. This device only, so your phone and laptop can differ.
      </p>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {tiles.map((t, i) => {
          const hidden = layout.hidden.includes(t.id)
          return (
            <li key={t.id} className="flex items-center gap-2 py-1.5">
              <button
                onClick={() => toggle(t.id)}
                aria-pressed={!hidden}
                aria-label={hidden ? `Show ${t.name}` : `Hide ${t.name}`}
                className={cx(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition',
                  hidden ? 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800' : 'text-accent-600 hover:bg-accent-50 dark:text-accent-400 dark:hover:bg-slate-800',
                )}
              >
                {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
              <span className={cx('min-w-0 flex-1 truncate text-[15px]', hidden && 'text-slate-400 line-through dark:text-slate-500')}>{t.name}</span>
              <IconButton label={`Move ${t.name} up`} onClick={() => move(t.id, -1)} disabled={i === 0} className="disabled:opacity-30">
                <ArrowUp size={16} />
              </IconButton>
              <IconButton label={`Move ${t.name} down`} onClick={() => move(t.id, 1)} disabled={i === tiles.length - 1} className="disabled:opacity-30">
                <ArrowDown size={16} />
              </IconButton>
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}
