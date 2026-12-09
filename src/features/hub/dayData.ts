import { addDays } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from '../../db'
import { eventsOn, fromKey, toKey } from '../../lib/dates'
import { useSetting } from '../../lib/hooks'
import { DEFAULT_PRAYER, hasLocation, nextPrayer, prayerTimesFor, type PrayerSettings } from '../../lib/prayer'
import { useProfile } from '../../lib/profile'
import type { CalEvent, Exam, Task } from '../../types'

/** Everything the Now card and the timeline need about one day. */
export interface DayData {
  key: string
  /** Events that day (repeating ones, classes and calendar links included) */
  events: CalEvent[]
  /** The day after's events */
  nextDayEvents: CalEvent[]
  /** Tasks due that day, open or done */
  dueOn: Task[]
  /** Every open task */
  open: Task[]
  exams: Exam[]
  /** Course id -> room */
  rooms: Record<string, string>
}

/** undefined while loading. */
export function useDayData(key: string): DayData | undefined {
  return useLiveQuery(async () => {
    const next = toKey(addDays(fromKey(key), 1))
    const [events, dueOn, open, exams, courses] = await Promise.all([
      db.events.toArray(),
      db.tasks.where('due').equals(key).toArray(),
      db.tasks.where('done').equals(0).toArray(),
      db.exams.where('date').equals(key).toArray(),
      db.courses.toArray(),
    ])
    const rooms: Record<string, string> = {}
    for (const c of courses) if (c.room?.trim()) rooms[c.id] = c.room.trim()
    return { key, events: eventsOn(events, key), nextDayEvents: eventsOn(events, next), dueOn, open, exams, rooms }
  }, [key])
}

/** Whether faith features are on and prayer times can be worked out on this device. */
export function usePrayerSettings(): { settings: PrayerSettings; on: boolean } {
  const [settings] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const [profile] = useProfile()
  return { settings, on: profile.faith === 'islam' && hasLocation(settings) }
}

/** That day's five prayers, or null when faith features are off or there's no location. */
export function usePrayersOn(key: string): { key: string; name: string; time: Date }[] | null {
  const { settings, on } = usePrayerSettings()
  const { lat, lng, method, madhab } = settings
  return useMemo(() => {
    if (!on) return null
    try {
      return (prayerTimesFor({ lat, lng, method, madhab }, fromKey(key)) ?? []).filter((p) => p.isPrayer).map((p) => ({ key: p.key, name: p.name, time: p.time }))
    } catch {
      return null
    }
  }, [on, lat, lng, method, madhab, key])
}

/** The next prayer from `now`, or null. */
export function useNextPrayer(now: Date): { name: string; time: Date } | null {
  const { settings, on } = usePrayerSettings()
  if (!on) return null
  try {
    const p = nextPrayer(settings, now)
    return p ? { name: p.name, time: p.time } : null
  } catch {
    return null
  }
}
