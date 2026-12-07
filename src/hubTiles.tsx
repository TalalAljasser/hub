import { ArrowDown, ArrowUp, ChevronRight, Eye, EyeOff } from 'lucide-react'
import { Component, type ComponentType, type ReactNode } from 'react'
import { TileLookContext } from './components/Tile'
import { Button, IconButton, Sheet, cx } from './components/ui'
import { MusicTile, WeatherTile } from './features/connect/tiles'
import { IdeasTile, PrayerTile, TasksTile, UpNextTile, WeekTile } from './features/core/tiles'
import { QuranTile, RamadanTile } from './features/faith/tiles'
import { HabitsTile, RecoveryTile, WorkoutTile } from './features/health/tiles'
import { ComingUpTile, JournalTile } from './features/life/tiles'
import { MoneyTile } from './features/money/tiles'
import { ExamsTile, StudyTile } from './features/school/tiles'
import type { TileProps } from './features/types'
import { useSetting, type Go } from './lib/hooks'
import { SECTION_BY_ROUTE, type Section } from './sections'

export interface HubTile {
  id: string
  /** Name in the "Edit hub" list */
  name: string
  Component: ComponentType<TileProps>
}

/** A section's preview on the hub: rows of one or two tiles. */
export interface HubSection {
  id: Section['route']
  rows: HubTile[][]
}

const t = (id: string, name: string, Component: ComponentType<TileProps>): HubTile => ({ id, name, Component })

const ramadan = t('ramadan', 'Ramadan (only in Ramadan)', RamadanTile)
const prayer = t('prayer', 'Next prayer', PrayerTile)
const quran = t('quran', 'Quran', QuranTile)
const upnext = t('upnext', 'Up next', UpNextTile)
const weather = t('weather', 'Weather', WeatherTile)
const week = t('week', 'This week', WeekTile)
const tasks = t('tasks', 'Tasks', TasksTile)
const exams = t('exams', 'Next exam', ExamsTile)
const study = t('study', 'Study timer', StudyTile)
const habits = t('habits', 'Habits', HabitsTile)
const workout = t('workout', 'Workout', WorkoutTile)
const recovery = t('recovery', 'Whoop recovery', RecoveryTile)
const money = t('money', 'Money', MoneyTile)
const comingup = t('comingup', 'Coming up (birthdays, renewals)', ComingUpTile)
const journal = t('journal', 'Journal', JournalTile)
const music = t('music', 'Music', MusicTile)
const ideas = t('ideas', 'Ideas', IdeasTile)

/** Every section preview the hub can show, in the default order. */
export const HUB_SECTIONS: HubSection[] = [
  { id: 'prayer', rows: [[ramadan], [prayer, quran]] },
  { id: 'calendar', rows: [[upnext, weather], [week]] },
  { id: 'tasks', rows: [[tasks]] },
  { id: 'school', rows: [[exams, study]] },
  { id: 'health', rows: [[habits], [workout, recovery]] },
  { id: 'money', rows: [[money]] },
  { id: 'life', rows: [[comingup], [journal], [music]] },
  { id: 'ideas', rows: [[ideas]] },
]

const BY_ID = new Map(HUB_SECTIONS.map((s) => [s.id as string, s]))

export interface HubLayout {
  /** Section ids */
  order: string[]
  /** Hidden section ids and tile ids */
  hidden: string[]
}

const DEFAULT_LAYOUT: HubLayout = { order: [], hidden: [] }

/** Saved order, with sections added in later versions slotted in at their default place. */
export function arrange(layout: HubLayout): HubSection[] {
  const out = layout.order.filter((id) => BY_ID.has(id))
  HUB_SECTIONS.forEach((s, i) => {
    if (out.includes(s.id)) return
    // Put a new section after the one that comes before it by default.
    const before = HUB_SECTIONS.slice(0, i)
      .reverse()
      .find((b) => out.includes(b.id))
    out.splice(before ? out.indexOf(before.id) + 1 : 0, 0, s.id)
  })
  return out.map((id) => BY_ID.get(id)!)
}

/** Which sections and tiles this device shows, and in what order (each device can differ). */
export function useHubLayout(): [HubSection[], HubLayout, (l: HubLayout) => void] {
  const [layout, setLayout] = useSetting<HubLayout>('hub-layout', DEFAULT_LAYOUT)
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

/** One section on the hub: its name (tap to open it) over a live preview of what's in it. */
export function SectionPreview({ section, hidden, go, now }: { section: HubSection; hidden: string[]; go: Go; now: Date }) {
  const { route, title, icon: Icon, tone } = SECTION_BY_ROUTE[section.id]
  const rows = section.rows.map((r) => r.filter((tile) => !hidden.includes(tile.id))).filter((r) => r.length > 0)
  if (rows.length === 0) return null
  const solo = rows.length === 1 && rows[0].length === 1
  return (
    <section aria-label={title} className="card relative mb-3 break-inside-avoid overflow-hidden md:mb-4">
      <button
        type="button"
        onClick={() => go(route)}
        className="group relative flex w-full items-center gap-2.5 border-b border-slate-100 px-4 py-3 text-left outline-none dark:border-slate-800/80"
      >
        <span aria-hidden className={cx('absolute inset-0 opacity-[0.07] dark:opacity-[0.12]', tone)} />
        <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white', tone)}>
          <Icon size={16} strokeWidth={2.25} />
        </span>
        <span className="text-[17px] font-semibold tracking-tight group-focus-visible:underline">{title}</span>
        <ChevronRight size={18} className="ml-auto text-slate-300 transition group-hover:translate-x-0.5 dark:text-slate-600" />
      </button>
      <TileLookContext.Provider value={solo ? 'solo' : 'part'}>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {rows.map((row) => (
            <div key={row.map((tile) => tile.id).join()} className="flex divide-x divide-slate-100 empty:hidden dark:divide-slate-800/80">
              {row.map(({ id, Component: Part }) => (
                <TileBoundary key={id}>
                  <Part go={go} now={now} />
                </TileBoundary>
              ))}
            </div>
          ))}
        </div>
      </TileLookContext.Provider>
    </section>
  )
}

export function EditHubSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [sections, layout, setLayout] = useHubLayout()
  const ids = sections.map((s) => s.id as string)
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
        Choose what your hub shows and in what order. This device only, so your phone and laptop can differ.
      </p>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {sections.map((s, i) => {
          const { title, icon: Icon, tone } = SECTION_BY_ROUTE[s.id]
          const off = layout.hidden.includes(s.id)
          const tiles = s.rows.flat()
          return (
            <li key={s.id} className="py-2">
              <div className="flex items-center gap-2">
                <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white', tone, off && 'opacity-40')}>
                  <Icon size={16} />
                </span>
                <span className={cx('min-w-0 flex-1 truncate font-medium', off && 'text-slate-400 line-through dark:text-slate-500')}>{title}</span>
                <EyeToggle name={title} hidden={off} onToggle={() => toggle(s.id)} />
                <IconButton label={`Move ${title} up`} onClick={() => move(s.id, -1)} disabled={i === 0} className="disabled:opacity-30">
                  <ArrowUp size={16} />
                </IconButton>
                <IconButton label={`Move ${title} down`} onClick={() => move(s.id, 1)} disabled={i === sections.length - 1} className="disabled:opacity-30">
                  <ArrowDown size={16} />
                </IconButton>
              </div>
              {!off && tiles.length > 1 && (
                <ul className="mt-1 ml-9">
                  {tiles.map((tile) => {
                    const hidden = layout.hidden.includes(tile.id)
                    return (
                      <li key={tile.id} className="flex items-center gap-1">
                        <EyeToggle name={tile.name} hidden={hidden} onToggle={() => toggle(tile.id)} />
                        <span
                          className={cx(
                            'min-w-0 flex-1 truncate text-sm',
                            hidden ? 'text-slate-400 line-through dark:text-slate-500' : 'text-slate-600 dark:text-slate-300',
                          )}
                        >
                          {tile.name}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}

function EyeToggle({ name, hidden, onToggle }: { name: string; hidden: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={!hidden}
      aria-label={hidden ? `Show ${name}` : `Hide ${name}`}
      className={cx(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition',
        hidden
          ? 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          : 'text-accent-600 hover:bg-accent-50 dark:text-accent-400 dark:hover:bg-slate-800',
      )}
    >
      {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
    </button>
  )
}
