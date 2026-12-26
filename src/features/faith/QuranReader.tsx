import { Bookmark, BookmarkCheck, BookOpenCheck, ChevronLeft, ChevronRight, Loader2, Pause, Play, Settings2, Square, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, IconButton, cx, useModal, useScrollLock } from '../../components/ui'
import { db, deleteOwn, putOwn } from '../../db'
import { LANG, formatNumber, t, tn } from '../../i18n'
import { todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { usePref } from '../../lib/prefs'
import { ARABIC_FONT, ARABIC_SIZE, TRANSLATION_SIZE } from './arabic'
import { BOOKMARKS_KEY, DEFAULT_BOOKMARKS, DEFAULT_QURAN, lastKnownPage, pagesIfReached, quranLogId, toggleBookmark, type BookmarkPrefs, type QuranPrefs } from './quran'
import { RECITERS, arabicDigits, ayahRef, fetchSurah, fetchTranslation, revelationName, splitBasmala, surahMeta, surahName, type Ayah } from './quranApi'
import { ReaderSettings } from './ReaderSettings'
import { logQuran } from './store'
import { useRecitation } from './useRecitation'

const BASMALA = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'
/** Marking a page this far ahead just moves your place: it's a jump, not reading. */
const MAX_COUNTED = 60

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; ayahs: Ayah[] }

/** A surah to read: Arabic with a translation, recitation per ayah, bookmarks and "read to here". */
export function QuranReader({ surah, ayah, onClose, onOpen }: { surah: number; ayah?: number; onClose: () => void; onOpen: (surah: number, ayah?: number) => void }) {
  const meta = surahMeta(surah)!
  const name = surahName(surah)
  const [prefs, setPrefs] = usePref<QuranPrefs>('quran', DEFAULT_QURAN)
  const [marks, setMarks] = usePref<BookmarkPrefs>(BOOKMARKS_KEY, DEFAULT_BOOKMARKS)
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [trans, setTrans] = useState<{ id: string; list: string[] | null; error?: boolean }>({ id: '', list: null })
  const [settings, setSettings] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  // Takes the focus, keeps Tab inside and hides the list behind from screen readers.
  useModal(dialog, true)
  const current = useRef<number>(ayah ?? 1)

  const reciter = RECITERS.find((r) => r.id === prefs.reciter) ?? RECITERS[0]
  const audio = useRecitation(surah, reciter.id, t(reciter.name), meta.ayahs)

  // The Arabic text (from the cache when it was opened before).
  // (The parent keys the reader by surah, so it starts out loading.)
  useEffect(() => {
    let live = true
    fetchSurah(surah)
      .then((ayahs) => live && setLoad({ state: 'ready', ayahs }))
      .catch((e: unknown) => live && setLoad({ state: 'error', message: e instanceof Error ? e.message : t('Couldn’t open this surah.') }))
    return () => {
      live = false
    }
  }, [surah, attempt])

  // The translation, if one is chosen; without it the Arabic still shows.
  const tId = prefs.translation
  useEffect(() => {
    if (!tId) return
    let live = true
    fetchTranslation(surah, tId)
      .then((list) => live && setTrans({ id: `${surah}:${tId}`, list }))
      .catch(() => live && setTrans({ id: `${surah}:${tId}`, list: null, error: true }))
    return () => {
      live = false
    }
  }, [surah, tId, attempt])
  const translation = tId && trans.id === `${surah}:${tId}` ? trans : null

  // Close with Escape; keep the page behind from scrolling.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !settings && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, settings])
  useScrollLock(true)

  const ready = load.state === 'ready'
  const goTo = useCallback((n: number, smooth = false) => {
    const behavior = smooth ? 'smooth' : 'auto'
    if (n <= 1) scroller.current?.scrollTo({ top: 0, behavior })
    else scroller.current?.querySelector(`[data-ayah="${n}"]`)?.scrollIntoView({ block: 'start', behavior })
  }, [])

  // Open at the ayah asked for.
  useEffect(() => {
    if (ready && ayah && ayah > 1) requestAnimationFrame(() => goTo(ayah))
  }, [ready, ayah, goTo])

  // Follow the recitation down the page.
  useEffect(() => {
    if (audio.playing) goTo(audio.playing, true)
  }, [audio.playing, goTo])

  // Remember where you are (the ayah at the top of the screen), a moment after scrolling stops.
  const save = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    const root = scroller.current
    if (!ready || !root) return
    const seen = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).map((e) => Number((e.target as HTMLElement).dataset.ayah))
        if (!top.length) return
        current.current = Math.min(...top)
        clearTimeout(save.current)
        save.current = setTimeout(() => void setPrefs({ last: { surah, ayah: current.current, at: Date.now() } }), 1500)
      },
      { root, rootMargin: '0px 0px -75% 0px' },
    )
    root.querySelectorAll('[data-ayah]').forEach((el) => seen.observe(el))
    return () => {
      seen.disconnect()
      clearTimeout(save.current)
    }
  }, [ready, surah, setPrefs])

  const marked = useMemo(() => new Set(marks.items.filter((b) => b.surah === surah).map((b) => b.ayah)), [marks.items, surah])

  function close() {
    // A surah that never showed isn't a new place.
    if (ready) void setPrefs({ last: { surah, ayah: current.current, at: Date.now() } })
    onClose()
  }

  async function bookmark(n: number) {
    const had = marked.has(n)
    haptic(had ? 'light' : 'success')
    await setMarks({ items: toggleBookmark(marks.items, surah, n) })
    toast(had ? t('Bookmark removed: {surah} {ayah}', { surah: name, ayah: n }) : t('Bookmarked {surah} {ayah}', { surah: name, ayah: n }))
  }

  async function readTo(a: Ayah) {
    const today = todayKey()
    const all = await db.quranLogs.toArray()
    const before = all.find((l) => l.date === today)
    const added = pagesIfReached(before, lastKnownPage(all, today, true), a.page)
    const counted = added > 0 && added <= MAX_COUNTED
    await logQuran(today, counted ? { reached: a.page } : { move: a.page })
    await setPrefs({ last: { surah, ayah: a.numberInSurah, at: Date.now() } })
    haptic('success')
    toast(counted ? tn(added, 'Page {page} reached: {n} more page today', 'Page {page} reached: {n} more pages today', { page: a.page }) : t('Your place is now page {page}', { page: a.page }), {
      tone: 'success',
      undo: () => (before ? putOwn(db.quranLogs, before) : deleteOwn(db.quranLogs, quranLogId(today))),
    })
  }

  const arabicSize = ARABIC_SIZE[prefs.size] ?? ARABIC_SIZE.m
  const transSize = TRANSLATION_SIZE[prefs.size] ?? TRANSLATION_SIZE.m

  return (
    <div ref={dialog} tabIndex={-1} className="fixed inset-0 z-50 flex flex-col bg-white outline-none dark:bg-slate-950" role="dialog" aria-modal="true" aria-label={t('{name}, surah {n}', { name, n: surah })}>
      <header className="flex items-center gap-1 border-b border-slate-100 px-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2 dark:border-slate-800">
        <IconButton label={t('Close')} onClick={close}>
          <X size={20} />
        </IconButton>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate font-semibold">
            {formatNumber(surah)}. {name}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {LANG === 'ar' ? revelationName(meta) : meta.meaning} · {tn(meta.ayahs, '{n} ayah', '{n} ayahs')}
          </p>
        </div>
        <IconButton label={t('Reading settings')} onClick={() => setSettings(true)}>
          <Settings2 size={19} />
        </IconButton>
      </header>

      <div ref={scroller} className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-3xl px-4 pb-28">
          <div className="py-6 text-center">
            <p dir="rtl" lang="ar" className="text-3xl leading-relaxed" style={{ fontFamily: ARABIC_FONT }}>
              {meta.arabic}
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {revelationName(meta)} · {tn(meta.ayahs, '{n} ayah', '{n} ayahs')}
            </p>
            {surah !== 1 && surah !== 9 && (
              <p dir="rtl" lang="ar" className="mt-5 text-2xl leading-loose text-slate-700 dark:text-slate-200" style={{ fontFamily: ARABIC_FONT }}>
                {BASMALA}
              </p>
            )}
          </div>

          {load.state === 'loading' && (
            <div className="space-y-6" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-2">
                  {/* Stands in for the Arabic, which is right-aligned in either language. */}
                  <div className="ml-auto h-7 w-4/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-4 w-3/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              ))}
            </div>
          )}

          {load.state === 'error' && (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-300">{load.message}</p>
              <Button
                className="mt-4"
                onClick={() => {
                  setLoad({ state: 'loading' })
                  setAttempt((n) => n + 1)
                }}
              >
                {t('Try again')}
              </Button>
            </div>
          )}

          {ready && (
            <>
              {translation?.error && <p className="mb-4 text-center text-xs text-slate-500 dark:text-slate-400">{t('The translation needs the internet the first time. Showing the Arabic only.')}</p>}
              <ol>
                {load.ayahs.map((a, i) => {
                  const { text } = splitBasmala(a.text, surah, a.numberInSurah)
                  const playing = audio.playing === a.numberInSurah
                  const isMarked = marked.has(a.numberInSurah)
                  const newPage = i > 0 && load.ayahs[i - 1].page !== a.page
                  return (
                    <li key={a.number} data-ayah={a.numberInSurah} className="scroll-mt-2">
                      {newPage && (
                        <div className="my-2 flex items-center gap-3 text-xs font-medium text-slate-400 dark:text-slate-500" aria-hidden>
                          <span className="h-px flex-1 bg-slate-100 dark:bg-slate-800" /> {t('Page {page}', { page: a.page })} <span className="h-px flex-1 bg-slate-100 dark:bg-slate-800" />
                        </div>
                      )}
                      <div className={cx('-mx-2 rounded-xl px-2 py-3 transition-colors', playing && 'bg-emerald-50 dark:bg-emerald-500/10')}>
                        <p dir="rtl" lang="ar" className={cx('text-start text-slate-900 dark:text-slate-50', arabicSize)} style={{ fontFamily: ARABIC_FONT }}>
                          {text} <span className="text-emerald-700 dark:text-emerald-400">﴿{arabicDigits(a.numberInSurah)}﴾</span>
                        </p>
                        {translation?.list?.[i] && <p className={cx('mt-2 text-slate-600 dark:text-slate-300', transSize)}>{translation.list[i]}</p>}
                        <div className="mt-2 flex items-center gap-1 text-slate-400 dark:text-slate-500">
                          <span className="me-auto text-xs font-medium tabular-nums">
                            {ayahRef(surah, a.numberInSurah)}
                            {a.sajda && ` · ${t('Sajdah')}`}
                          </span>
                          <IconButton
                            label={playing && !audio.paused ? t('Pause') : t('Play {ref}', { ref: ayahRef(surah, a.numberInSurah) })}
                            onClick={() => {
                              haptic()
                              if (playing) audio.toggle()
                              else void audio.play(a.numberInSurah)
                            }}
                            className="h-8 w-8"
                          >
                            {audio.loading && !audio.playing ? <Loader2 size={16} className="animate-spin" /> : playing && !audio.paused ? <Pause size={16} /> : <Play size={16} />}
                          </IconButton>
                          <IconButton label={isMarked ? t('Remove bookmark') : t('Bookmark')} onClick={() => void bookmark(a.numberInSurah)} className={cx('h-8 w-8', isMarked && 'text-amber-500 dark:text-amber-400')}>
                            {isMarked ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
                          </IconButton>
                          <IconButton label={t('I’ve read to here (page {page})', { page: a.page })} onClick={() => void readTo(a)} className="h-8 w-8">
                            <BookOpenCheck size={16} />
                          </IconButton>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ol>

              <nav className="mt-8 flex items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                {surah > 1 ? (
                  <Button variant="ghost" onClick={() => onOpen(surah - 1)}>
                    <ChevronLeft size={16} className="rtl:-scale-x-100" /> {surahName(surah - 1)}
                  </Button>
                ) : (
                  <span />
                )}
                {surah < 114 && (
                  <Button variant="subtle" onClick={() => onOpen(surah + 1)}>
                    {surahName(surah + 1)} <ChevronRight size={16} className="rtl:-scale-x-100" />
                  </Button>
                )}
              </nav>
            </>
          )}
        </div>
      </div>

      {audio.playing !== null && (
        <div className="pb-safe border-t border-slate-100 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {name} {ayahRef(surah, audio.playing)}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{t(reciter.name)}</p>
            </div>
            <IconButton label={audio.paused ? t('Play') : t('Pause')} onClick={audio.toggle}>
              {audio.paused ? <Play size={18} /> : <Pause size={18} />}
            </IconButton>
            <IconButton label={t('Next ayah')} disabled={audio.playing >= meta.ayahs} onClick={() => void audio.play(audio.playing! + 1)}>
              <ChevronRight size={18} className="rtl:-scale-x-100" />
            </IconButton>
            <IconButton label={t('Stop')} onClick={audio.stop}>
              <Square size={16} />
            </IconButton>
          </div>
        </div>
      )}

      {settings && (
        <ReaderSettings
          prefs={prefs}
          update={setPrefs}
          ayahs={meta.ayahs}
          onGo={(n) => {
            setSettings(false)
            requestAnimationFrame(() => goTo(n, true))
          }}
          onClose={() => setSettings(false)}
        />
      )}
    </div>
  )
}
