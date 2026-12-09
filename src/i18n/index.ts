import { format as formatWith, type Locale } from 'date-fns'

/*
 * Languages. The English text itself is the key: t('Add a task') shows 'Add a task' in
 * English and looks it up in the Arabic catalogue (i18n/ar/) in Arabic, falling back to
 * the English if a line is missing. Placeholders go in braces: t('Hi {name}', { name }).
 * Plurals: tn(n, '{n} task', '{n} tasks'); Arabic gives all six forms for the English
 * plural (see ar/index.ts).
 *
 * The language is per device (like the theme) and changing it reloads the app, so
 * everything, including plain functions outside React, reads the same language.
 * The Arabic catalogue is only downloaded when Arabic is on (loadCatalogue, from main.tsx).
 */

export type Lang = 'en' | 'ar'
export type LangSetting = 'auto' | Lang
export type Vars = Record<string, string | number>

/** All six Arabic plural forms; `other` is required, the rest fall back to it. */
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }
export type Catalogue = Record<string, string | PluralForms>

const LANG_KEY = 'hub-lang'
const DIGITS_KEY = 'hub-digits'
export const LANGS: Lang[] = ['en', 'ar']

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** The language picked in Settings, or 'auto' (follow the device). */
export function langSetting(): LangSetting {
  const v = stored(LANG_KEY)
  return v === 'en' || v === 'ar' ? v : 'auto'
}

/** The language a device asks for, from its list of preferred languages. */
export function detectLang(languages: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]): Lang {
  for (const l of languages) {
    const base = l.toLowerCase().split('-')[0]
    if (base === 'ar') return 'ar'
    if (base === 'en') return 'en'
  }
  return 'en'
}

/** The app's language for this session. */
export const LANG: Lang = langSetting() === 'auto' ? detectLang() : (langSetting() as Lang)
export const DIR: 'ltr' | 'rtl' = LANG === 'ar' ? 'rtl' : 'ltr'
export const isRtl = DIR === 'rtl'

/** Saves the language and reloads into it. */
export function setLangSetting(v: LangSetting): void {
  try {
    if (v === 'auto') localStorage.removeItem(LANG_KEY)
    else localStorage.setItem(LANG_KEY, v)
  } catch {
    /* private mode: stays as it is */
  }
  location.reload()
}

/** In Arabic: show 0–9 (Western) or ٠–٩ (Arabic-Indic) digits. Western by default. */
export function arabicDigits(): boolean {
  return stored(DIGITS_KEY) === 'arab'
}

export function setArabicDigits(on: boolean): void {
  try {
    if (on) localStorage.setItem(DIGITS_KEY, 'arab')
    else localStorage.removeItem(DIGITS_KEY)
  } catch {
    /* ignore */
  }
  location.reload()
}

/**
 * The locale for Intl (dates, numbers, money). English text keeps the device's region
 * conventions (a phone set to German gets 24-hour time and day-month order: 'en-DE');
 * Arabic uses Western digits unless the person chose Arabic-Indic ones.
 */
export function appLocale(lang: Lang = LANG, device: string = typeof navigator === 'undefined' ? 'en' : navigator.language, arab = arabicDigits()): string {
  let region = ''
  try {
    region = new Intl.Locale(device).maximize().region ?? ''
  } catch {
    /* bad tag */
  }
  if (lang === 'ar') return `ar${region ? `-${region}` : ''}-u-ca-gregory-nu-${arab ? 'arab' : 'latn'}`
  if (device.toLowerCase().startsWith('en')) return device
  return region ? `en-${region}` : 'en'
}

export const LOCALE = appLocale()

let catalogue: Catalogue = {}
let dateLocale: Locale | undefined
let loaded = LANG === 'en'

/** Loads the current language's catalogue and date names. Call (and wait) before the first render. */
export async function loadCatalogue(): Promise<void> {
  if (LANG === 'en') return
  const [cat, dates] = await Promise.all([import('./ar'), import('date-fns/locale/ar')])
  catalogue = cat.AR
  dateLocale = dates.ar
  loaded = true
}

/**
 * Marks English text to be translated later, where t() can't run yet: in lists and
 * tables made when a file first loads (before the catalogue has arrived). Show it with
 * t(item.label). Returns the text unchanged.
 */
export function msg(text: string): string {
  return text
}

/** For tests: use a catalogue without loading files. */
export function setCatalogueForTests(c: Catalogue): void {
  catalogue = c
}

function fill(s: string, vars?: Vars): string {
  if (!vars) return s
  return s.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(typeof vars[k] === 'number' ? formatNumber(vars[k] as number) : vars[k]) : all))
}

/** Translates `text` (the English) and fills in {placeholders}. */
export function t(text: string, vars?: Vars, lang: Lang = LANG): string {
  if (lang === 'en') return fill(text, vars)
  if (!loaded && import.meta.env.DEV) console.warn('t() ran before the catalogue loaded (use msg() for lists made when a file loads):', text)
  const found = catalogue[text]
  return fill(typeof found === 'string' ? found : (found?.other ?? text), vars)
}

/** A count with the right plural: tn(3, '{n} task', '{n} tasks') → '3 tasks'. `n` is filled in. */
export function tn(n: number, one: string, other: string, vars?: Vars, lang: Lang = LANG): string {
  const all = { n, ...vars }
  if (lang === 'en') return fill(n === 1 ? one : other, all)
  const found = catalogue[other]
  if (!found) return fill(n === 1 ? one : other, all)
  if (typeof found === 'string') return fill(found, all)
  const rule = new Intl.PluralRules(lang).select(n)
  return fill(found[rule] ?? found.other, all)
}

/** A number in the app's locale. */
export function formatNumber(n: number, opts?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(LOCALE, opts).format(n)
}

/** date-fns `format` with the app's language for day and month names. */
export function formatDateFns(date: Date | number, pattern: string): string {
  return formatWith(date, pattern, dateLocale ? { locale: dateLocale } : undefined)
}
