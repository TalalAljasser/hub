import { Bus, ChevronDown, TrainFront } from 'lucide-react'
import { useState } from 'react'
import { cx } from '../../components/ui'
import { t } from '../../i18n'
import { formatClock } from '../../lib/dates'
import { useArrivals, type SavedStop } from './live'
import { arrivalWords, groupArrivals, lineColour, lineLabel, statusText, type LineStatus } from './tfl'
import { TONE_TEXT } from './tones'

/** The line's colour as a small rounded bar. */
export function LineSwatch({ id, mode, className }: { id: string; mode: string; className?: string }) {
  return <span aria-hidden className={cx('inline-block w-1.5 shrink-0 rounded-full', className ?? 'h-8')} style={{ background: lineColour(id, mode) }} />
}

/** A line, its status, and (tap) why. */
export function LineRow({ line }: { line: LineStatus }) {
  const [open, setOpen] = useState(false)
  const canOpen = !!line.reason && line.tone !== 'good'
  return (
    <li>
      <button
        type="button"
        disabled={!canOpen}
        aria-expanded={canOpen ? open : undefined}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition enabled:hover:bg-slate-50 dark:enabled:hover:bg-slate-800/60"
      >
        <LineSwatch id={line.id} mode={line.mode} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{lineLabel(line)}</span>
          <span className={cx('block truncate text-xs', TONE_TEXT[line.tone])}>{statusText(line.status)}</span>
        </span>
        {canOpen && <ChevronDown size={16} className={cx('shrink-0 text-slate-400 transition', open && 'rotate-180')} />}
      </button>
      {open && line.reason && <p className="mx-2 mb-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed whitespace-pre-line text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">{line.reason}</p>}
    </li>
  )
}

export function StopIcon({ stop, size = 16 }: { stop: Pick<SavedStop, 'modes'>; size?: number }) {
  return stop.modes.includes('bus') && stop.modes.length === 1 ? <Bus size={size} /> : <TrainFront size={size} />
}

/** Live arrivals at one stop, by line and destination. */
export function StopArrivals({ stop, max = 6, compact }: { stop: SavedStop; max?: number; compact?: boolean }) {
  const live = useArrivals(stop.id)
  const groups = live.data ? groupArrivals(live.data).slice(0, max) : []
  if (!live.data) {
    return <p className="px-1 py-1.5 text-xs text-slate-400">{live.error || t('Loading arrivals…')}</p>
  }
  if (!groups.length) {
    return <p className="px-1 py-1.5 text-xs text-slate-400">{live.error || t('Nothing due in the next half hour.')}</p>
  }
  return (
    <div>
      <ul className={cx(compact ? 'space-y-1' : 'space-y-1.5')}>
        {groups.map((g) => (
          <li key={g.key} className="flex items-center gap-2 text-sm">
            <span
              className="inline-flex h-5 min-w-9 shrink-0 items-center justify-center rounded px-1 text-xs font-semibold text-white"
              style={{ background: lineColour(g.lineId, g.mode) }}
            >
              {g.mode === 'bus' ? g.line : g.line.slice(0, 3)}
            </span>
            <span className="min-w-0 flex-1 truncate">{g.destination}</span>
            <span className="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {arrivalWords(g.minutes)}
            </span>
          </li>
        ))}
      </ul>
      {/* The hub's small card says so too when updates fail: its minutes are old, not live. */}
      {(!compact || live.error) && live.at > 0 && (
        <p className="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
          {live.error ? t('{error} Showing {time}.', { error: live.error, time: formatClock(new Date(live.at)) }) : t('Updated {time}', { time: formatClock(new Date(live.at)) })}
        </p>
      )}
    </div>
  )
}
