import { format } from 'date-fns'
import { BookOpen, Bookmark, CheckCircle2, Play, Search, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { SwipeRow } from '../../components/SwipeRow'
import { toast } from '../../components/Toast'
import { Card, Segmented, cx } from '../../components/ui'
import { todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useNow } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { ARABIC_FONT } from './arabic'
import { BOOKMARKS_KEY, DEFAULT_BOOKMARKS, DEFAULT_QURAN, continueSpot, type BookmarkPrefs, type QuranPrefs } from './quran'
import { SURAHS, bareArabic, pageOf, pageStart, savedSurahs, surahMeta } from './quranApi'
import { QuranProgress } from './QuranProgress'
import { QuranReader } from './QuranReader'
import { useQuranLogs } from './store'

type View = 'read' | 'progress'

/** Quran: read (surahs, continue, bookmarks) and the reading tracker. */
export function QuranTab() {
  const [view, setView] = useState<View>('read')
  const [open, setOpen] = useState<{ surah: number; ayah?: number } | null>(null)
  const [saved, setSaved] = useState<Set<number>>(new Set())
  const closedAt = open ? 0 : 1

  // Which surahs read offline; checked again after reading one.
  useEffect(() => {
    let live = true
    void savedSurahs().then((s) => live && setSaved(s))
    return () => {
      live = false
    }
  }, [closedAt])

  return (
    <div>
      <div className="mb-4">
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'read', label: 'Read' },
            { value: 'progress', label: 'Progress' },
          ]}
        />
      </div>
      {view === 'read' ? <ReadView saved={saved} onOpen={(surah, ayah) => setOpen({ surah, ayah })} /> : <QuranProgress />}
      {open && <QuranReader key={open.surah} surah={open.surah} ayah={open.ayah} onClose={() => setOpen(null)} onOpen={(surah, ayah) => setOpen({ surah, ayah })} />}
    </div>
  )
}

function ReadView({ saved, onOpen }: { saved: Set<number>; onOpen: (surah: number, ayah?: number) => void }) {
  const now = useNow(60_000)
  const today = todayKey(now)
  const logs = useQuranLogs()
  const [prefs] = usePref<QuranPrefs>('quran', DEFAULT_QURAN)
  const [marks, setMarks] = usePref<BookmarkPrefs>(BOOKMARKS_KEY, DEFAULT_BOOKMARKS)
  const [query, setQuery] = useState('')

  const tracker = useMemo(() => {
    const withPage = logs.filter((l) => l.lastPage !== undefined)
    const last = withPage.reduce<(typeof withPage)[number] | undefined>((best, l) => (!best || l.date > best.date ? l : best), undefined)
    return last ? { page: last.lastPage!, at: last.updatedAt } : undefined
  }, [logs])
  const spot = continueSpot(prefs.last, tracker, pageOf, pageStart)
  const pagesToday = logs.find((l) => l.date === today)?.pages ?? 0
  const goal = Math.max(1, prefs.dailyPages)

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return SURAHS
    const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
    const pq = plain(q)
    const aq = bareArabic(q)
    return SURAHS.filter((s) => String(s.number) === q || (pq && (plain(s.name).includes(pq) || plain(s.meaning).includes(pq))) || bareArabic(s.arabic).includes(aq))
  }, [query])

  function removeMark(surah: number, ayah: number) {
    const before = marks.items
    void setMarks({ items: before.filter((b) => !(b.surah === surah && b.ayah === ayah)) })
    haptic('warning')
    toast('Bookmark removed', { undo: () => setMarks({ items: before }) })
  }

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_18rem] md:items-start">
      <div className="grid gap-4 md:col-start-2 md:row-start-1">
        <section className="card overflow-hidden">
          <div className="bg-gradient-to-br from-emerald-600 to-emerald-800 px-5 py-5 text-white">
            <p className="text-xs font-semibold tracking-wide text-white/75 uppercase">{spot ? 'Continue reading' : 'Start reading'}</p>
            {spot ? (
              <>
                <p className="mt-1 text-xl font-bold">{surahMeta(spot.surah)?.name}</p>
                <p className="text-sm text-white/80">
                  Ayah {spot.ayah} · page {spot.page}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-white/85">Open any surah below. Hub remembers where you stop.</p>
            )}
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 active:scale-[0.98]"
                onClick={() => {
                  haptic()
                  onOpen(spot?.surah ?? 1, spot?.ayah)
                }}
              >
                <Play size={15} /> {spot ? 'Continue' : 'Al-Fatiha'}
              </button>
              <span className="text-xs text-white/80 tabular-nums">
                Today {pagesToday}/{goal} pages
              </span>
            </div>
          </div>
        </section>

        <Card title="Bookmarks" icon={<Bookmark size={16} className="text-amber-500" />}>
          {marks.items.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Tap the bookmark under any ayah to keep it here.</p>
          ) : (
            <ul className="-mx-4 divide-y divide-slate-100 dark:divide-slate-800">
              {marks.items.map((b) => {
                const m = surahMeta(b.surah)
                return (
                  <li key={`${b.surah}:${b.ayah}`}>
                    <SwipeRow left={{ label: 'Remove', icon: <Trash2 size={16} />, tone: 'bg-rose-500', onAction: () => removeMark(b.surah, b.ayah) }} className="bg-white dark:bg-slate-900">
                      <button type="button" onClick={() => onOpen(b.surah, b.ayah)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {m?.name} {b.surah}:{b.ayah}
                          </span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400">Saved {format(b.at, 'd MMM yyyy')}</span>
                        </span>
                        <span className="text-xs text-slate-400 dark:text-slate-500">Page {pageOf(b.surah, b.ayah)}</span>
                      </button>
                    </SwipeRow>
                  </li>
                )
              })}
            </ul>
          )}
          {marks.items.length > 0 && <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">Swipe left to remove one.</p>}
        </Card>
      </div>

      <Card title="Surahs" icon={<BookOpen size={16} className="text-emerald-600 dark:text-emerald-400" />} className="md:col-start-1 md:row-start-1">
        <div className="relative mb-2">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <input className="field pl-9" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or number" aria-label="Search surahs" />
        </div>
        {list.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">No surah matches “{query}”.</p>
        ) : (
          <ul className="-mx-2">
            {list.map((s) => (
              <li key={s.number}>
                <button
                  type="button"
                  onClick={() => {
                    haptic()
                    onOpen(s.number)
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-sm font-semibold text-emerald-800 tabular-nums dark:bg-emerald-500/15 dark:text-emerald-300">
                    {s.number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate font-medium">
                      {s.name}
                      {saved.has(s.number) && <CheckCircle2 size={13} className="shrink-0 text-emerald-500" aria-label="Saved for offline" />}
                    </span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                      {s.meaning} · {s.ayahs} ayahs
                    </span>
                  </span>
                  <span dir="rtl" lang="ar" className={cx('shrink-0 text-lg text-slate-700 dark:text-slate-200')} style={{ fontFamily: ARABIC_FONT }}>
                    {s.arabic.replace(/^سُورَةُ\s+/, '')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
          <CheckCircle2 size={11} className="inline text-emerald-500" /> Saved on this device: reads offline.
        </p>
      </Card>
    </div>
  )
}
