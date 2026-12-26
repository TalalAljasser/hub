import { LANG, formatNumber, msg, t } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { PAGE_STARTS, SURAH_DATA } from './quranData'

/**
 * The Quran text, translations and recitations from api.alquran.cloud (free, no key,
 * allows web pages to read it). Every surah opened is kept in the browser's cache, so
 * it reads offline afterwards; recitations stream and need the internet.
 */

export const QURAN_API = 'https://api.alquran.cloud/v1'
const CACHE = 'hub-quran-v1'
const TIMEOUT_MS = 20_000

export interface SurahMeta {
  number: number
  /** Arabic name, e.g. سُورَةُ البَقَرَةِ */
  arabic: string
  /** e.g. Al-Baqara */
  name: string
  /** e.g. The Cow */
  meaning: string
  ayahs: number
  revelation: 'Meccan' | 'Medinan'
}

export const SURAHS: SurahMeta[] = SURAH_DATA.map(([arabic, name, meaning, ayahs, rev], i) => ({
  number: i + 1,
  arabic,
  name,
  meaning,
  ayahs,
  revelation: rev === 'm' ? 'Meccan' : 'Medinan',
}))

export function surahMeta(n: number): SurahMeta | undefined {
  return SURAHS[n - 1]
}

/**
 * A surah's name as Arabic lists write it: its Arabic name without «سورة» or harakat
 * (البقرة). The text keeps some letters as the mushaf writes them: آ comes as ا plus a
 * madda, and سبأ and النبأ end in إ, so those are put back the usual way.
 */
export function arabicName(m: SurahMeta): string {
  return bareArabic(m.arabic.replace(/^سُورَةُ\s+/, '').normalize('NFC')).replace(/إ$/, 'أ')
}

/** A surah's name in the app's language: Arabic in Arabic, else the English one (Al-Baqara). */
export function surahName(n: number): string {
  const m = surahMeta(n)
  if (!m) return ''
  return LANG === 'ar' ? arabicName(m) : m.name
}

/** Meccan or Medinan, in the app's language. */
export function revelationName(m: SurahMeta): string {
  return m.revelation === 'Meccan' ? t('Meccan') : t('Medinan')
}

/** "2:255", with the app's digits. */
export function ayahRef(surah: number, ayah: number): string {
  return `${formatNumber(surah)}:${formatNumber(ayah)}`
}

export interface Translation {
  id: string
  name: string
}

/** English translations offered ('' = Arabic only). Names are English, marked with msg(): show with t(). */
export const TRANSLATIONS: Translation[] = [
  { id: 'en.sahih', name: 'Saheeh International' },
  { id: 'en.itani', name: 'Clear Quran (Talal Itani)' },
  { id: 'en.pickthall', name: 'Pickthall' },
  { id: 'en.yusufali', name: 'Yusuf Ali' },
  { id: 'en.hilali', name: 'Hilali & Khan' },
  { id: 'en.asad', name: 'Muhammad Asad' },
  { id: '', name: msg('None (Arabic only)') },
]

export interface Reciter {
  id: string
  name: string
}

/** Names in English letters, marked with msg(): show with t() (Arabic gives them in Arabic). */
export const RECITERS: Reciter[] = [
  { id: 'ar.alafasy', name: msg('Mishary Alafasy') },
  { id: 'ar.husary', name: msg('Mahmoud Khalil Al-Husary') },
  { id: 'ar.abdulsamad', name: msg('Abdul Basit Abdul Samad') },
  { id: 'ar.mahermuaiqly', name: msg('Maher Al-Muaiqly') },
  { id: 'ar.abdurrahmaansudais', name: msg('Abdurrahman As-Sudais') },
  { id: 'ar.saoodshuraym', name: msg('Saud Ash-Shuraim') },
  { id: 'ar.hudhaify', name: msg('Ali Al-Hudhaify') },
  { id: 'ar.muhammadayyoub', name: msg('Muhammad Ayyoub') },
  { id: 'ar.shaatree', name: msg('Abu Bakr Ash-Shatri') },
  { id: 'ar.husarymujawwad', name: msg('Al-Husary (Mujawwad)') },
]

/* ---------- Pages ---------- */

const PAGES = PAGE_STARTS.length / 2

/** Where a mushaf page (1-604) starts. */
export function pageStart(page: number): { surah: number; ayah: number } {
  const p = Math.min(PAGES, Math.max(1, Math.round(page) || 1))
  return { surah: PAGE_STARTS[(p - 1) * 2], ayah: PAGE_STARTS[(p - 1) * 2 + 1] }
}

/** The mushaf page an ayah is on. */
export function pageOf(surah: number, ayah: number): number {
  let lo = 1
  let hi = PAGES
  // The last page that starts at or before this ayah.
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    const s = pageStart(mid)
    if (s.surah < surah || (s.surah === surah && s.ayah <= ayah)) lo = mid
    else hi = mid - 1
  }
  return lo
}

/* ---------- Text ---------- */

export interface Ayah {
  /** Number in the whole Quran (1-6236) */
  number: number
  numberInSurah: number
  text: string
  page: number
  juz: number
  sajda: boolean
}

const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g

/** Letters only: no harakat, and alif wasla as a plain alif. */
export function bareArabic(text: string): string {
  return text.replace(DIACRITICS, '').replace(/ٱ/g, 'ا').replace(/﻿/g, '')
}

/** Arabic as people type it: no harakat, and no hamza or madda on the alif. */
const foldArabic = (text: string) => bareArabic(text.normalize('NFC')).replace(/[أإآ]/g, 'ا')

/** Surahs matching a number (in either digits), an English name or meaning, or an Arabic name. */
export function searchSurahs(query: string): SurahMeta[] {
  const q = normalizeDigits(query.trim().toLowerCase())
  if (!q) return SURAHS
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const pq = plain(q)
  const aq = foldArabic(q)
  return SURAHS.filter((s) => String(s.number) === q || (pq && (plain(s.name).includes(pq) || plain(s.meaning).includes(pq))) || foldArabic(s.arabic).includes(aq))
}

const BASMALA = ['بسم', 'الله', 'الرحمن', 'الرحيم']

/**
 * The first ayah of most surahs starts with the basmala in this text; it's shown once
 * above the surah instead. Al-Fatiha (where it is the first ayah) and At-Tawbah (which
 * has none) are left as they are.
 */
export function splitBasmala(text: string, surah: number, ayah: number): { text: string; basmala: boolean } {
  const clean = text.replace(/﻿/g, '').trim()
  if (ayah !== 1 || surah === 1 || surah === 9) return { text: clean, basmala: false }
  const words = clean.split(/\s+/)
  if (words.length > 4 && BASMALA.every((w, i) => bareArabic(words[i]) === w)) return { text: words.slice(4).join(' '), basmala: true }
  return { text: clean, basmala: false }
}

/** 255 → ٢٥٥ */
export function arabicDigits(n: number): string {
  return String(n).replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)))
}

/* ---------- Fetching, cached ---------- */

export class QuranOfflineError extends Error {
  constructor() {
    super(t('You’re offline, and this hasn’t been opened before. Open it once with the internet and it’ll be here offline after that.'))
  }
}

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(CACHE)
  } catch {
    return null
  }
}

async function getData<T>(path: string): Promise<T> {
  const url = `${QURAN_API}${path}`
  const cache = await openCache()
  const hit = await cache?.match(url).catch(() => undefined)
  if (hit) {
    try {
      return ((await hit.json()) as { data: T }).data
    } catch {
      /* a broken copy: fetch it again */
    }
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new QuranOfflineError()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(url, { signal: ctrl.signal })
  } catch {
    throw new Error(t('Couldn’t reach the Quran server. Check your internet and try again.'))
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) throw new Error(t('The Quran server didn’t answer properly. Try again in a minute.'))
  // Cut off or not JSON at all: the parser's own message is English.
  const body = (await res.clone().json().catch(() => null)) as { code?: number; data?: T } | null
  if (body?.code !== 200 || !body.data) throw new Error(t('The Quran server didn’t answer properly. Try again in a minute.'))
  await cache?.put(url, res).catch(() => undefined)
  return body.data
}

interface RawAyah {
  number: number
  numberInSurah: number
  text: string
  page: number
  juz: number
  sajda: boolean | object
  audio?: string
}

export function readAyahs(raw: RawAyah[]): Ayah[] {
  return raw.map((a) => ({
    number: a.number,
    numberInSurah: a.numberInSurah,
    text: a.text.replace(/﻿/g, ''),
    page: a.page,
    juz: a.juz,
    sajda: !!a.sajda,
  }))
}

/** A surah's Arabic (Uthmani) text. */
export async function fetchSurah(n: number): Promise<Ayah[]> {
  const data = await getData<{ ayahs: RawAyah[] }>(`/surah/${n}/quran-uthmani`)
  return readAyahs(data.ayahs)
}

/** A surah in a translation, one string per ayah. */
export async function fetchTranslation(n: number, edition: string): Promise<string[]> {
  const data = await getData<{ ayahs: RawAyah[] }>(`/surah/${n}/${encodeURIComponent(edition)}`)
  return data.ayahs.map((a) => a.text)
}

/** Recitation links for a surah, one per ayah. */
export async function fetchAudio(n: number, reciter: string): Promise<string[]> {
  const data = await getData<{ ayahs: RawAyah[] }>(`/surah/${n}/${encodeURIComponent(reciter)}`)
  return data.ayahs.map((a) => a.audio ?? '')
}

/** Surahs whose Arabic text is saved for offline reading. */
export async function savedSurahs(): Promise<Set<number>> {
  const cache = await openCache()
  if (!cache) return new Set()
  const keys = await cache.keys().catch(() => [] as readonly Request[])
  const out = new Set<number>()
  for (const k of keys) {
    const m = /\/surah\/(\d+)\/quran-uthmani$/.exec(k.url)
    if (m) out.add(Number(m[1]))
  }
  return out
}
