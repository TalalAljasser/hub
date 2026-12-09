import { Check, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Sheet, cx } from '../../components/ui'
import { toast } from '../../components/Toast'
import { formatNumber, t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { MediaItem, MediaKind } from '../../types'
import { MEDIA_KINDS, MEDIA_ORDER, alreadyHave, searchMedia, type MediaResult } from './media'
import { addMedia } from './mediaStore'
import { Poster } from './Poster'

/** Search films, TV, books and podcasts and add one with its cover, or add anything by name. */
export function MediaSearch({ items, initialKind, onClose }: { items: MediaItem[]; initialKind: MediaKind; onClose: () => void }) {
  const [kind, setKind] = useState<MediaKind>(initialKind)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ key: string; list: MediaResult[]; error: string }>({ key: '', list: [], error: '' })
  const q = query.trim()
  const key = `${kind}|${q}`
  const searchable = MEDIA_KINDS[kind].searchable

  useEffect(() => {
    if (q.length < 2 || !searchable) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      searchMedia(kind, q, ctrl.signal)
        .then((list) => setResults({ key: `${kind}|${q}`, list, error: '' }))
        .catch((e: unknown) => {
          if (!ctrl.signal.aborted) setResults({ key: `${kind}|${q}`, list: [], error: e instanceof Error ? e.message : t('Couldn’t search.') })
        })
    }, 350)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [kind, q, searchable])

  async function add(r: MediaResult | { kind: MediaKind; title: string }) {
    await addMedia(r)
    haptic('success')
    toast(t('Added {name}', { name: r.title }), { tone: 'success' })
  }

  const fresh = results.key === key
  const info = MEDIA_KINDS[kind]

  return (
    <Sheet open onClose={onClose} title={t('Add to your list')}>
      <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Kind')}>
        {MEDIA_ORDER.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={cx(
              'rounded-full px-3 py-1 text-sm font-medium transition',
              kind === k ? 'bg-accent-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
            )}
          >
            {t(MEDIA_KINDS[k].label)}
          </button>
        ))}
      </div>
      <form
        className="relative"
        onSubmit={(e) => {
          e.preventDefault()
          if (!searchable && q) void add({ kind, title: q }).then(() => setQuery(''))
        }}
      >
        <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          className="field ps-9"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={searchable ? t(info.search) : t(info.named)}
          aria-label={t('Title')}
          autoFocus
          autoComplete="off"
        />
      </form>

      {searchable && q.length >= 2 && (
        <div className="mt-3">
          {!fresh ? (
            <p className="text-sm text-slate-400">{t('Searching…')}</p>
          ) : results.error ? (
            <p className="text-sm text-rose-600 dark:text-rose-400">{results.error}</p>
          ) : !results.list.length ? (
            <p className="text-sm text-slate-400">{t('Nothing found for “{query}”.', { query: q })}</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {results.list.map((r) => {
                const have = alreadyHave(items, r)
                return (
                  <li key={r.externalId} className="flex items-center gap-3 py-2">
                    <Poster src={r.poster} kind={r.kind} title={r.title} className="w-11 shrink-0 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.title}</span>
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{[r.creator, r.year ? formatNumber(r.year, { useGrouping: false }) : ''].filter(Boolean).join(' · ')}</span>
                    </span>
                    <Button size="sm" variant={have ? 'ghost' : 'subtle'} disabled={have} onClick={() => void add(r)}>
                      {have ? (
                        <>
                          <Check size={14} /> {t('On your list')}
                        </>
                      ) : (
                        <>
                          <Plus size={14} /> {t('Add')}
                        </>
                      )}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {q && (
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <Button size="sm" variant={searchable ? 'ghost' : 'primary'} onClick={() => void add({ kind, title: q }).then(() => setQuery(''))}>
            <Plus size={14} /> {searchable ? t('Add “{name}” without a cover', { name: q }) : t('Add “{name}”', { name: q })}
          </Button>
        </div>
      )}
      {!q && <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">{searchable ? t('Covers come from Wikipedia, TVmaze, Apple Podcasts and Open Library.') : t('Type the name and add it.')}</p>}
    </Sheet>
  )
}
