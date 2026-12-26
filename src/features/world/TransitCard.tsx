import { ChevronRight, RefreshCw, TrainFront } from 'lucide-react'
import { cx } from '../../components/ui'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import { inLondon, useProfile } from '../../lib/profile'
import { stopDetail, useLineStatuses, useTransitPrefs } from './live'
import { LineSwatch, StopArrivals, StopIcon } from './TransitParts'
import { TONE_DOT, TONE_TEXT } from './tones'
import { lineLabel, statusText, summariseLines } from './tfl'

/**
 * Getting around London at a glance: the status of the lines you follow and the next
 * arrivals at your first saved stop, live from TfL. Shows nothing outside London (the
 * city in your profile). Tapping it opens Life → Getting around unless `onOpen` is given.
 */
export function TransitCard({ onOpen, className }: { onOpen?: () => void; className?: string }) {
  const [profile, , profileLoaded] = useProfile()
  const [prefs, , loaded] = useTransitPrefs()
  const london = profileLoaded && inLondon(profile)
  const lines = useLineStatuses(prefs.lines, london)
  if (!london || !loaded) return null

  const open = () => {
    haptic()
    if (onOpen) onOpen()
    else location.hash = '#/life?tab=transit'
  }
  const stop = prefs.stops[0]
  const statuses = lines.data ?? []
  const problems = statuses.filter((l) => l.tone === 'minor' || l.tone === 'severe')

  return (
    <section className={cx('card p-4', className)}>
      <header className="mb-2 flex items-center justify-between gap-2">
        <button type="button" onClick={open} className="tap-target relative flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <TrainFront size={16} className="shrink-0 text-rose-500" />
          {t('Getting around')}
          <ChevronRight size={15} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
        </button>
        {prefs.lines.length > 0 && (
          <button
            type="button"
            aria-label={t('Refresh')}
            title={t('Refresh')}
            onClick={() => {
              haptic()
              lines.refresh()
            }}
            className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <RefreshCw size={14} className={cx(lines.loading && 'animate-spin')} />
          </button>
        )}
      </header>

      {!prefs.lines.length && !stop ? (
        <button type="button" onClick={open} className="w-full text-start text-sm text-slate-500 dark:text-slate-400">
          {t('Pick the lines and stops you use to see live TfL updates here.')}
        </button>
      ) : (
        <div className="space-y-3">
          {prefs.lines.length > 0 && (
            <div>
              {!lines.data ? (
                <p className="text-sm text-slate-400">{lines.error || t('Checking your lines…')}</p>
              ) : (
                <>
                  <p className={cx('text-sm', problems.length ? 'font-medium text-slate-800 dark:text-slate-100' : 'text-slate-600 dark:text-slate-300')}>
                    {summariseLines(statuses)}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {statuses.map((l) => (
                      <li key={l.id} className="flex items-center gap-1.5 rounded-md bg-slate-100 py-0.5 ps-1 pe-2 text-xs dark:bg-slate-800" title={`${lineLabel(l)}: ${statusText(l.status)}`}>
                        <LineSwatch id={l.id} mode={l.mode} className="h-3.5" />
                        <span className="max-w-28 truncate">{lineLabel(l)}</span>
                        <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', TONE_DOT[l.tone])} aria-label={statusText(l.status)} />
                      </li>
                    ))}
                  </ul>
                  {lines.error && <p className={cx('mt-1 text-xs', TONE_TEXT.closed)}>{lines.error}</p>}
                </>
              )}
            </div>
          )}
          {stop && (
            <div className={cx(prefs.lines.length > 0 && 'border-t border-slate-100 pt-2.5 dark:border-slate-800')}>
              <p className="mb-1.5 flex min-w-0 items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <StopIcon stop={stop} size={13} />
                <span className="truncate">
                  {stop.name}
                  {stopDetail(stop) && <span className="font-normal"> · {stopDetail(stop)}</span>}
                </span>
              </p>
              <StopArrivals stop={stop} max={3} compact />
            </div>
          )}
        </div>
      )}
    </section>
  )
}
