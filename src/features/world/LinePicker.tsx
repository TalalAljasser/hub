import { Bus, Check, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Sheet, cx } from '../../components/ui'
import { t, tn } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { haptic } from '../../lib/haptics'
import { LineSwatch } from './TransitParts'
import { TONE_TEXT } from './tones'
import { KNOWN_LINES, MODE_NAMES, RAIL_MODES, TflError, fetchLineStatuses, fetchRailLines, isBusRoute, statusText, type LineStatus } from './tfl'

type PickLine = { id: string; name: string; mode: string; status?: LineStatus }

/** Choose the tube, Elizabeth line, Overground and DLR lines you follow, and add buses by number. */
export function LinePicker({ chosen, onSave, onClose }: { chosen: string[]; onSave: (ids: string[]) => Promise<void>; onClose: () => void }) {
  const [picked, setPicked] = useState<string[]>(chosen)
  const [all, setAll] = useState<PickLine[]>(KNOWN_LINES)
  const [bus, setBus] = useState('')
  const [busError, setBusError] = useState('')
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    const ctrl = new AbortController()
    fetchRailLines(ctrl.signal)
      .then((list) => list.length && setAll(list.map((l) => ({ id: l.id, name: l.name, mode: l.mode, status: l }))))
      .catch(() => {
        /* the built-in list is fine offline */
      })
    return () => ctrl.abort()
  }, [])

  const rail = new Set(all.map((l) => l.id))
  const buses = picked.filter((id) => !rail.has(id))
  const toggle = (id: string) => {
    haptic()
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  }

  async function addBus() {
    const route = normalizeDigits(bus).trim().toUpperCase()
    if (!route) return
    if (!isBusRoute(route)) {
      setBusError(t('That doesn’t look like a bus number, e.g. 25 or N29.'))
      return
    }
    if (picked.some((p) => p.toUpperCase() === route)) {
      setBus('')
      return
    }
    setChecking(true)
    setBusError('')
    try {
      // Check TfL knows it (when online); offline, trust it.
      if (navigator.onLine) {
        const [found] = await fetchLineStatuses([route])
        if (!found || found.mode !== 'bus') throw new Error(t('TfL doesn’t run a bus {route}.', { route }))
        setPicked((p) => [...p, found.id])
      } else {
        setPicked((p) => [...p, route.toLowerCase()])
      }
      haptic('success')
      setBus('')
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      setBusError(e instanceof TflError && e.status === 404 ? t('TfL doesn’t run a bus {route}.', { route }) : msg || t('Couldn’t check that bus.'))
    } finally {
      setChecking(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Your lines')}
      footer={
        <>
          <span className="text-sm text-slate-500 dark:text-slate-400">{picked.length ? tn(picked.length, '{n} chosen', '{n} chosen') : t('None chosen')}</span>
          <Button
            variant="primary"
            onClick={async () => {
              await onSave(picked)
              haptic('success')
              onClose()
            }}
          >
            {t('Save')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {RAIL_MODES.map((mode) => {
          const lines = all.filter((l) => l.mode === mode)
          if (!lines.length) return null
          return (
            <section key={mode}>
              <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{t(MODE_NAMES[mode])}</h3>
              <div className="grid grid-cols-2 gap-1.5">
                {lines.map((l) => {
                  const on = picked.includes(l.id)
                  return (
                    <button
                      key={l.id}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggle(l.id)}
                      className={cx(
                        'flex min-w-0 items-center gap-2 rounded-lg border px-2 py-1.5 text-start text-sm transition',
                        on
                          ? 'border-accent-500 bg-accent-50 dark:border-accent-400 dark:bg-accent-500/15'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800',
                      )}
                    >
                      <LineSwatch id={l.id} mode={l.mode} className="h-6" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{l.name}</span>
                        {l.status && <span className={cx('block truncate text-xs', TONE_TEXT[l.status.tone])}>{statusText(l.status.status)}</span>}
                      </span>
                      {on && <Check size={15} className="shrink-0 text-accent-600 dark:text-accent-400" />}
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}

        <section>
          <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{t('Buses')}</h3>
          {buses.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-1.5">
              {buses.map((id) => (
                <li key={id} className="flex items-center gap-1 rounded-md bg-rose-600 py-0.5 ps-2 pe-1 text-sm font-semibold text-white">
                  <Bus size={13} /> {id.toUpperCase()}
                  <button type="button" aria-label={t('Remove bus {route}', { route: id.toUpperCase() })} onClick={() => toggle(id)} className="rounded p-0.5 hover:bg-white/20">
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void addBus()
            }}
          >
            <input
              className="field"
              value={bus}
              onChange={(e) => {
                setBus(e.target.value)
                setBusError('')
              }}
              placeholder={t('Bus number, e.g. 25')}
              aria-label={t('Bus number')}
              autoCapitalize="characters"
              autoComplete="off"
            />
            <Button type="submit" disabled={!bus.trim() || checking}>
              <Plus size={15} /> {checking ? t('Checking…') : t('Add')}
            </Button>
          </form>
          {busError && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{busError}</p>}
        </section>
      </div>
    </Sheet>
  )
}
