import { ChevronLeft, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Sheet, cx } from '../../components/ui'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { SavedStop } from './live'
import { StopIcon } from './TransitParts'
import { COMMA, MODE_NAMES, cleanStation, fetchStopChoices, searchStops, type StopChoice, type StopMatch } from './tfl'

/** Find a station or bus stop by name; big stations and bus stop groups open into their parts. */
export function StopSearch({ saved, onPick, onClose }: { saved: SavedStop[]; onPick: (s: SavedStop) => Promise<void>; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ q: string; list: StopMatch[]; error: string }>({ q: '', list: [], error: '' })
  const [opened, setOpened] = useState<{ match: StopMatch; choices: StopChoice[] } | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const q = query.trim()

  useEffect(() => {
    if (q.length < 2) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      searchStops(q, ctrl.signal)
        .then((list) => setResults({ q, list, error: '' }))
        .catch((e: unknown) => {
          if (!ctrl.signal.aborted) setResults({ q, list: [], error: e instanceof Error ? e.message : t('Couldn’t search.') })
        })
    }, 350)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [q])

  const savedIds = new Set(saved.map((s) => s.id))
  const fresh = results.q === q && q.length >= 2

  async function pickChoice(c: StopChoice) {
    await onPick({ id: c.id, name: c.name, letter: c.letter, towards: c.towards, modes: c.modes })
  }

  async function open(m: StopMatch) {
    haptic()
    setBusy(m.id)
    setError('')
    try {
      const choices = await fetchStopChoices(m.id)
      if (!choices.length) throw new Error(t('TfL has no live arrivals for that one.'))
      if (choices.length === 1) await pickChoice(choices[0])
      else setOpened({ match: m, choices })
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t open that stop.'))
    } finally {
      setBusy('')
    }
  }

  return (
    <Sheet open onClose={onClose} title={opened ? cleanStation(opened.match.name) : t('Add a stop')}>
      {opened ? (
        <div>
          <Button size="sm" variant="ghost" className="-ms-2 mb-2" onClick={() => setOpened(null)}>
            <ChevronLeft size={16} className="rtl:-scale-x-100" /> {t('Back to results')}
          </Button>
          <p className="mb-2 text-sm text-slate-500 dark:text-slate-400">{t('Which one? Bus stops each have a letter on the flag.')}</p>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {opened.choices.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={savedIds.has(c.id)}
                  onClick={() => void pickChoice(c)}
                  className="flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-start transition enabled:hover:bg-slate-50 disabled:opacity-50 dark:enabled:hover:bg-slate-800/60"
                >
                  <span className="mt-0.5 text-slate-400">
                    <StopIcon stop={c} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      {c.letter ? t('Stop {letter}', { letter: c.letter }) : c.name}
                      {savedIds.has(c.id) && <span className="font-normal text-slate-400"> · {t('saved')}</span>}
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      {c.letter
                        ? [c.towards && t('towards {place}', { place: c.towards }), c.lines.length && c.lines.slice(0, 8).join(COMMA)].filter(Boolean).join(' · ')
                        : c.modes.map((m) => (MODE_NAMES[m] ? t(MODE_NAMES[m]) : m)).join(COMMA)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div>
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="field ps-9"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('Station or bus stop, e.g. Oxford Circus')}
              aria-label={t('Search stops')}
              autoFocus
              autoComplete="off"
            />
          </div>
          {error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
          {q.length < 2 ? (
            <p className="mt-3 text-sm text-slate-400">{t('Type at least two letters.')}</p>
          ) : !fresh ? (
            <p className="mt-3 text-sm text-slate-400">{t('Searching…')}</p>
          ) : results.error ? (
            <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{results.error}</p>
          ) : !results.list.length ? (
            <p className="mt-3 text-sm text-slate-400">{t('Nothing called “{query}”. Try part of the name.', { query: q })}</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {results.list.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    disabled={!!busy || savedIds.has(m.id)}
                    onClick={() => void open(m)}
                    className={cx(
                      'flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-start transition enabled:hover:bg-slate-50 disabled:opacity-60 dark:enabled:hover:bg-slate-800/60',
                      busy === m.id && 'animate-pulse',
                    )}
                  >
                    <span className="text-slate-400">
                      <StopIcon stop={m} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{cleanStation(m.name)}</span>
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {m.modes
                          .filter((x) => MODE_NAMES[x])
                          .map((x) => t(MODE_NAMES[x]))
                          .join(COMMA)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  )
}
