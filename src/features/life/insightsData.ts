import { addDays, format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db } from '../../db'
import { dayKeyOf } from '../../lib/dates'
import { useSetting } from '../../lib/hooks'
import { DEFAULT_MONEY_PREFS, getPref, setPref, usePref, type MoneyPrefs } from '../../lib/prefs'
import type { WhoopSummary } from '../../lib/whoop'
import { buildDays, mergeWhoop, type DayData } from './insights'

type WhoopDays = Record<string, { sleep?: number; recovery?: number }>

/** Whoop's API only gives the latest numbers, so Hub keeps a day-by-day record (synced). */
export const WHOOP_DAYS_PREF = 'whoop-days'
const NO_WHOOP_DAYS: { days: WhoopDays } = { days: {} }
const NO_CACHE: Partial<WhoopSummary> = {}

/**
 * Notes each new Whoop sleep and recovery into the day-by-day record. Mounted wherever
 * the latest Whoop numbers are likely to be fresh (the Life square and Insights).
 */
export function useRecordWhoopDays(): void {
  const [cache] = useSetting<Partial<WhoopSummary>>('whoop-cache', NO_CACHE)
  const sleepDay = dayKeyOf(cache.sleep?.date)
  const recoveryDay = dayKeyOf(cache.recovery?.date)
  const hours = cache.sleep?.hours
  const score = cache.recovery?.score
  useEffect(() => {
    if (!cache.connected || (!hours && score === undefined)) return
    void (async () => {
      const cur = await getPref<{ days: WhoopDays }>(WHOOP_DAYS_PREF, NO_WHOOP_DAYS)
      const next = mergeWhoop(cur.days, {
        sleep: hours ? { hours, day: sleepDay } : undefined,
        recovery: score !== undefined ? { score, day: recoveryDay } : undefined,
      })
      if (next) await setPref(WHOOP_DAYS_PREF, { days: next })
    })().catch((e: unknown) => console.warn('Whoop days:', e))
  }, [cache.connected, hours, score, sleepDay, recoveryDay])
}

export interface InsightData {
  days: DayData[]
  currency: string
  /** How many days had a mood logged in the range */
  moods: number
}

/** Everything insights need for the last `range` days, ending today. */
export function useInsightData(today: string, range: number): InsightData | undefined {
  const [money] = usePref<MoneyPrefs>('money', DEFAULT_MONEY_PREFS)
  const [whoop] = usePref<{ days: WhoopDays }>(WHOOP_DAYS_PREF, NO_WHOOP_DAYS)
  const from = format(addDays(new Date(`${today}T12:00`), -(range - 1)), 'yyyy-MM-dd')
  return useLiveQuery(async () => {
    const [journal, healthDays, study, expenses, habits, habitLogs] = await Promise.all([
      db.journal.where('date').between(from, today, true, true).toArray(),
      db.healthDays.where('date').between(from, today, true, true).toArray(),
      db.studySessions.where('start').aboveOrEqual(new Date(`${from}T00:00`).getTime()).toArray(),
      db.expenses.where('date').between(from, today, true, true).toArray(),
      db.habits.toArray(),
      db.habitLogs.where('date').between(from, today, true, true).toArray(),
    ])
    const days = buildDays({ journal, healthDays, whoopDays: whoop.days, study, expenses, currency: money.currency, habits, habitLogs }, from, today)
    return { days, currency: money.currency, moods: days.filter((d) => d.mood !== undefined).length }
  }, [from, today, money.currency, whoop.days])
}
