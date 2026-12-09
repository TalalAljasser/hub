import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback } from 'react'
import { db, deleteOwn, getOwn, putOwn } from '../db'
import { countryForTimeZone, currencyForCountry } from '../features/profile/countries'

/**
 * Settings that are the same on every device (they sync, unlike useSetting, which is
 * per device). Stored in the 'prefs' table as { id: '#' + name, value }: private ids, so
 * everyone who syncs has their own (see lib/privateId.ts). Pass the plain name ('money').
 * Returns [value, update, loaded]; `update` merges a patch, like useSetting.
 */
export function usePref<T extends object>(id: string, fallback: T): [T, (patch: Partial<T>) => Promise<void>, boolean] {
  const row = useLiveQuery(() => getOwn(db.prefs, id).then((r) => r ?? null), [id])
  const update = useCallback((patch: Partial<T>) => setPref<T>(id, patch), [id])
  const value = row ? ({ ...fallback, ...(row.value as Partial<T>) } as T) : fallback
  return [value, update, row !== undefined]
}

export async function getPref<T extends object>(id: string, fallback: T): Promise<T> {
  const row = await getOwn(db.prefs, id)
  return row ? ({ ...fallback, ...(row.value as Partial<T>) } as T) : fallback
}

export function setPref<T extends object>(id: string, patch: Partial<T>): Promise<void> {
  return db.transaction('rw', db.prefs, async () => {
    const cur = (await getOwn(db.prefs, id))?.value as Partial<T> | undefined
    await putOwn(db.prefs, { id, value: { ...cur, ...patch } })
  })
}

/**
 * Changes a setting depending on what's saved, in one go so nothing can slip in between.
 * `change` gets the saved value (undefined when there's none) and returns the patch to
 * merge in, or null to leave it alone. Resolves to whether anything was written.
 */
export function updatePref<T extends object>(id: string, change: (saved: Partial<T> | undefined) => Partial<T> | null): Promise<boolean> {
  return db.transaction('rw', db.prefs, async () => {
    const cur = (await getOwn(db.prefs, id))?.value as Partial<T> | undefined
    const patch = change(cur)
    if (!patch) return false
    await putOwn(db.prefs, { id, value: { ...cur, ...patch } })
    return true
  })
}

/** A setting's stored value as it is (undefined when there's none), for settings that aren't objects to merge. */
export async function readPref<T>(id: string): Promise<T | undefined> {
  return (await getOwn(db.prefs, id))?.value as T | undefined
}

/** Replaces a setting's whole value. */
export function writePref(id: string, value: unknown): Promise<void> {
  return putOwn(db.prefs, { id, value })
}

export function deletePref(id: string): Promise<void> {
  return deleteOwn(db.prefs, id)
}

/* ---------- Shared settings used across sections ---------- */

export interface ReminderPrefs {
  /** Morning summary time, HH:mm; empty string = off */
  morning: string
  /** Minutes before an event */
  eventLead: number
  /** Bedtime, HH:mm; empty = no bedtime reminder */
  bedtime: string
  /** Minutes before bedtime to remind */
  bedtimeLead: number
  birthdays: boolean
  expiries: boolean
  renewals: boolean
  exams: boolean
}

export const DEFAULT_REMINDER_PREFS: ReminderPrefs = {
  morning: '08:00',
  eventLead: 10,
  bedtime: '',
  bedtimeLead: 30,
  birthdays: true,
  expiries: true,
  renewals: true,
  exams: true,
}

export interface MoneyPrefs {
  /** ISO currency code, e.g. SAR, GBP, EUR */
  currency: string
  /** Monthly budget per category (category -> amount); '' key = overall */
  budgets: Record<string, number>
  categories: string[]
}

/** The region a language tag names ('en-AU' → 'AU'), or the most likely one for it when `likely` ('fr' → 'FR'); '' if none. */
export function localeRegion(lang: string, likely = false): string {
  try {
    const loc = new Intl.Locale(lang)
    return ((likely ? loc.maximize() : loc).region ?? '').toUpperCase()
  } catch {
    return ''
  }
}

function deviceLanguage(): string {
  return typeof navigator !== 'undefined' ? navigator.language || '' : ''
}

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  } catch {
    return ''
  }
}

/**
 * A sensible default currency: the one for the region in the device's language setting
 * (en-AU → AUD, fr-CA → CAD); with no region there (a bare 'ar' says little about where
 * someone lives), the country of the device's time zone; then the most likely region for
 * the language; then US dollars.
 */
export function guessCurrency(lang = deviceLanguage(), tz = deviceTimeZone()): string {
  for (const country of [localeRegion(lang), countryForTimeZone(tz), localeRegion(lang, true)]) {
    const currency = country && currencyForCountry(country)
    if (currency) return currency
  }
  return 'USD'
}

export const DEFAULT_MONEY_PREFS: MoneyPrefs = {
  currency: guessCurrency(),
  budgets: {},
  categories: ['Food', 'Coffee', 'Groceries', 'Transport', 'Shopping', 'Bills', 'Fun', 'Health', 'Education', 'Other'],
}
