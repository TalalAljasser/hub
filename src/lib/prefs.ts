import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback } from 'react'
import { db, deleteOwn, getOwn, putOwn } from '../db'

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

/** A sensible default currency from the device's time zone. */
export function guessCurrency(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  if (/Riyadh/.test(tz)) return 'SAR'
  if (/Dubai/.test(tz)) return 'AED'
  if (/Kuwait/.test(tz)) return 'KWD'
  if (/Qatar/.test(tz)) return 'QAR'
  if (/Bahrain/.test(tz)) return 'BHD'
  if (/London/.test(tz)) return 'GBP'
  if (/^Europe\//.test(tz)) return 'EUR'
  if (/^America\//.test(tz)) return 'USD'
  return 'USD'
}

export const DEFAULT_MONEY_PREFS: MoneyPrefs = {
  currency: guessCurrency(),
  budgets: {},
  categories: ['Food', 'Coffee', 'Groceries', 'Transport', 'Shopping', 'Bills', 'Fun', 'Health', 'Education', 'Other'],
}
