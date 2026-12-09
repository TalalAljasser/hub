import { ArrowDown, ArrowUp, MapPin, Plus, RefreshCw, Settings2, TrainFront, X } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, Empty, IconButton, cx } from '../../components/ui'
import { toast } from '../../components/Toast'
import { formatClock } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useOnline } from '../../lib/hooks'
import { inLondon, useProfile } from '../../lib/profile'
import { stopDetail, useLineStatuses, useTransitPrefs, type SavedStop } from './live'
import { LinePicker } from './LinePicker'
import { RainNotice } from './RainNotice'
import { StopSearch } from './StopSearch'
import { LineRow, StopArrivals, StopIcon } from './TransitParts'

/** Life → Getting around: your lines' status and live arrivals at your stops (London, TfL). */
export function GettingAround() {
  const [profile] = useProfile()
  const [prefs, setPrefs, loaded] = useTransitPrefs()
  const online = useOnline()
  const london = inLondon(profile)
  const lines = useLineStatuses(prefs.lines, london)
  const [sheet, setSheet] = useState<'lines' | 'stop' | null>(null)

  if (!loaded) return null
  if (!london) {
    return (
      <div className="card">
        <Empty icon={<TrainFront size={40} />} title="Live travel is for London for now">
          It uses Transport for London. If you live there, set your country and city in Settings.
        </Empty>
      </div>
    )
  }

  async function removeStop(stop: SavedStop) {
    const before = prefs.stops
    await setPrefs({ stops: before.filter((s) => s.id !== stop.id) })
    haptic('warning')
    toast(`Removed ${stop.name}`, { undo: () => setPrefs({ stops: before }) })
  }

  async function moveStop(i: number, dir: -1 | 1) {
    const next = [...prefs.stops]
    const j = i + dir
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    haptic()
    await setPrefs({ stops: next })
  }

  return (
    <div className="space-y-4">
      <RainNotice />
      {!online && <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">You’re offline, so nothing here is live right now.</p>}

      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <Card
          title="Line status"
          icon={<TrainFront size={15} className="text-rose-500" />}
          action={
            <div className="flex items-center gap-1">
              {prefs.lines.length > 0 && (
                <IconButton
                  label="Refresh"
                  onClick={() => {
                    haptic()
                    lines.refresh()
                  }}
                  className="h-8 w-8"
                >
                  <RefreshCw size={15} className={cx(lines.loading && 'animate-spin')} />
                </IconButton>
              )}
              <Button size="sm" onClick={() => setSheet('lines')}>
                <Settings2 size={14} /> {prefs.lines.length ? 'Lines' : 'Choose lines'}
              </Button>
            </div>
          }
        >
          {!prefs.lines.length ? (
            <Empty title="No lines yet">Choose the tube, Elizabeth line, Overground, DLR lines and buses you use, and see if they’re running well.</Empty>
          ) : !lines.data ? (
            <p className="px-2 py-4 text-sm text-slate-400">{lines.error || 'Checking your lines…'}</p>
          ) : (
            <>
              <ul className="-mx-2">
                {lines.data.map((l) => (
                  <LineRow key={l.id} line={l} />
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
                {lines.error ? `${lines.error} ` : ''}Updated {formatClock(new Date(lines.at))}
              </p>
            </>
          )}
        </Card>

        <Card
          title="Your stops"
          icon={<MapPin size={15} className="text-sky-500" />}
          action={
            <Button size="sm" onClick={() => setSheet('stop')}>
              <Plus size={14} /> Add stop
            </Button>
          }
        >
          {!prefs.stops.length ? (
            <Empty title="No stops yet">Add a station or bus stop to see what’s arriving next. The first one also shows on the hub.</Empty>
          ) : (
            <ul className="space-y-4">
              {prefs.stops.map((s, i) => (
                <li key={s.id} className={cx(i > 0 && 'border-t border-slate-100 pt-3 dark:border-slate-800')}>
                  <div className="mb-1.5 flex items-start gap-2">
                    <span className="mt-0.5 text-slate-400">
                      <StopIcon stop={s} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{s.name}</span>
                      {stopDetail(s) && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{stopDetail(s)}</span>}
                    </span>
                    {prefs.stops.length > 1 && (
                      <>
                        <IconButton label={`Move ${s.name} up`} disabled={i === 0} onClick={() => void moveStop(i, -1)} className="h-8 w-8 disabled:opacity-30">
                          <ArrowUp size={15} />
                        </IconButton>
                        <IconButton label={`Move ${s.name} down`} disabled={i === prefs.stops.length - 1} onClick={() => void moveStop(i, 1)} className="h-8 w-8 disabled:opacity-30">
                          <ArrowDown size={15} />
                        </IconButton>
                      </>
                    )}
                    <IconButton label={`Remove ${s.name}`} onClick={() => void removeStop(s)} className="h-8 w-8 hover:text-rose-600 dark:hover:text-rose-400">
                      <X size={15} />
                    </IconButton>
                  </div>
                  <StopArrivals stop={s} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">Powered by TfL Open Data</p>

      {sheet === 'lines' && <LinePicker chosen={prefs.lines} onSave={(ids) => setPrefs({ lines: ids })} onClose={() => setSheet(null)} />}
      {sheet === 'stop' && (
        <StopSearch
          saved={prefs.stops}
          onPick={async (stop) => {
            await setPrefs({ stops: [...prefs.stops.filter((s) => s.id !== stop.id), stop] })
            haptic('success')
            toast(`Added ${stop.name}`)
            setSheet(null)
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  )
}
