import { useLiveQuery } from 'dexie-react-hooks'
import { db, deleteOwn, getOwn, putOwn } from '../../db'
import { formatDateFns, t } from '../../i18n'
import { fromKey } from '../../lib/dates'
import { getPref, setPref } from '../../lib/prefs'
import type { PrayerLog, PrayerMark, PrayerName } from '../../types'
import { DEFAULT_QADA, PRAYER_LABELS, QADA_KEY, nextMakeUp, prayerLogId, withMark, type QadaPrefs } from './prayerLog'

const NONE: PrayerLog[] = []

/** Every day's prayer log, oldest first. */
export function usePrayerLogs(): PrayerLog[] {
  return useLiveQuery(() => db.prayerLogs.orderBy('date').toArray(), []) ?? NONE
}

/** Mark one prayer (null clears it), in a transaction so quick taps all count. */
export function setPrayerMark(date: string, prayer: PrayerName, mark: PrayerMark | null): Promise<void> {
  return db.transaction('rw', db.prayerLogs, async () => {
    const cur = await getOwn(db.prayerLogs, prayerLogId(date))
    const next = withMark(cur, date, prayer, mark)
    if (Object.keys(next.marks).length) await putOwn(db.prayerLogs, next)
    else await deleteOwn(db.prayerLogs, next.id)
  })
}

/**
 * "Made one up": the oldest missed prayer becomes made up, or one comes off the backlog.
 * Returns what changed and how to undo it, or null when nothing is owed.
 */
export async function makeOneUp(): Promise<{ text: string; undo: () => Promise<void> } | null> {
  const [logs, prefs] = await Promise.all([db.prayerLogs.toArray(), getPref<QadaPrefs>(QADA_KEY, DEFAULT_QADA)])
  const next = nextMakeUp(logs, prefs)
  if (!next) return null
  if (next.kind === 'log') {
    await setPrayerMark(next.date, next.prayer, 'qada')
    return {
      text: t('{prayer} of {date} made up', { prayer: t(PRAYER_LABELS[next.prayer]), date: formatDateFns(fromKey(next.date), 'EEE d MMM') }),
      undo: () => setPrayerMark(next.date, next.prayer, 'missed'),
    }
  }
  await setPref<QadaPrefs>(QADA_KEY, { backlog: prefs.backlog - 1, madeUp: prefs.madeUp + 1 })
  return {
    text: t('One made up'),
    undo: async () => {
      const p = await getPref<QadaPrefs>(QADA_KEY, DEFAULT_QADA)
      await setPref<QadaPrefs>(QADA_KEY, { backlog: p.backlog + 1, madeUp: Math.max(0, p.madeUp - 1) })
    },
  }
}
