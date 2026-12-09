import { addDays, getDay } from 'date-fns'
import { formatDateFns, t } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { Reminder } from '../../lib/reminders'
import { hijriLabel, nextHijriAnniversary, sunnahFasts, upcomingIslamicDates, type IslamicDate } from './calendar'

/** Faith reminders you can turn on (synced, so every device plans the same ones). */
export interface FaithReminderPrefs {
  /** The evening before a sunnah fast (Mondays, Thursdays, white days, Arafah, Ashura) */
  fasts: boolean
  /** The evening before Ramadan, the Eids, Dhul Hijjah, the new year and Ashura */
  dates: boolean
  /** When those evening reminders come, HH:mm */
  evening: string
  /** Jumu'ah reminder on Fridays at this time, HH:mm; '' = off */
  jumuah: string
}

export const FAITH_REMINDERS_KEY = 'faith-reminders'
export const DEFAULT_FAITH_REMINDERS: FaithReminderPrefs = { fasts: false, dates: false, evening: '20:00', jumuah: '' }

const KEEP_PAST_MS = 2 * 60_000

function at(key: string, time: string): number {
  const d = fromKey(key)
  const [h, m] = (/^\d{1,2}:\d{2}$/.test(time) ? time : '20:00').split(':').map(Number)
  d.setHours(h, m, 0, 0)
  return d.getTime()
}

function dateTitle(d: IslamicDate): string {
  switch (d.id) {
    case 'ramadan':
      return t('Ramadan is expected to start tomorrow')
    case 'dhul-hijjah':
      return t('The first ten days of Dhul Hijjah start tomorrow')
    case 'new-year':
      return t('Islamic New Year tomorrow')
    case 'ashura':
      return t('Ashura tomorrow')
    case 'eid-fitr':
      return t('Eid al-Fitr tomorrow')
    case 'arafah':
      return t('Day of Arafah tomorrow')
    case 'eid-adha':
      return t('Eid al-Adha tomorrow')
  }
}

/** Sunnah fasts and special days: a reminder the evening before each. */
export function calendarReminders(prefs: FaithReminderPrefs, now: Date, days: number): Reminder[] {
  const out: Reminder[] = []
  const after = now.getTime() - KEEP_PAST_MS
  const horizon = now.getTime() + days * 86_400_000
  const push = (r: Reminder) => r.at > after && r.at < horizon && out.push(r)
  const tomorrow = addDays(now, 1)
  if (prefs.fasts) {
    for (const f of sunnahFasts(now, days + 1)) {
      const eve = toKey(addDays(fromKey(f.date), -1))
      push({
        at: at(eve, prefs.evening),
        title: t('Sunnah fast tomorrow'),
        body: t('{label}. Set an alarm for suhoor.', { label: f.label }),
        url: '#/prayer?tab=calendar',
        tag: `sfast-${f.date}`,
      })
    }
  }
  if (prefs.dates) {
    for (const d of upcomingIslamicDates(tomorrow, days + 1)) {
      if (d.date < toKey(tomorrow)) continue
      const eve = toKey(addDays(fromKey(d.date), -1))
      push({
        at: at(eve, prefs.evening),
        title: dateTitle(d),
        body: t('{date}. {note} The moon sighting where you live can move it by a day.', { date: hijriLabel(d.hijri), note: t(d.note) }),
        url: '#/prayer?tab=calendar',
        tag: `hday-${d.id}-${d.date}`,
      })
    }
  }
  return out
}

/** Jumu'ah: every Friday at the chosen time. */
export function jumuahReminders(time: string, now: Date, days: number): Reminder[] {
  if (!/^\d{1,2}:\d{2}$/.test(time)) return []
  const out: Reminder[] = []
  const after = now.getTime() - KEEP_PAST_MS
  for (let i = 0; i < days; i++) {
    const d = addDays(now, i)
    if (getDay(d) !== 5) continue
    const key = toKey(d)
    const when = at(key, time)
    if (when <= after) continue
    out.push({
      at: when,
      title: t('Jumu’ah today'),
      body: t('Head to the mosque in good time. Don’t forget Surat al-Kahf.'),
      url: '#/prayer?tab=mosques',
      tag: `jumuah-${key}`,
    })
  }
  return out
}

/** Zakat: a week before the zakat date comes round (Hijri year) and on the day. */
export function zakatReminders(zakatDate: string | undefined, morning: string, now: Date, days: number): Reminder[] {
  if (!zakatDate) return []
  const next = nextHijriAnniversary(zakatDate, now)
  if (!next) return []
  const after = now.getTime() - KEEP_PAST_MS
  const horizon = now.getTime() + days * 86_400_000
  const out: Reminder[] = []
  for (const before of [7, 0]) {
    const day = toKey(addDays(fromKey(next), -before))
    const when = at(day, morning || '08:00')
    if (when <= after || when >= horizon) continue
    out.push({
      at: when,
      title: before ? t('Zakat due in a week') : t('Zakat is due today'),
      body: before
        ? t('Your zakat year ends on {date}. Check your numbers in Faith → Zakat.', { date: formatDateFns(fromKey(next), 'EEEE d MMMM') })
        : t('Work out what’s due in Faith → Zakat.'),
      url: '#/prayer?tab=zakat',
      tag: `zakat-${next}-${before}`,
    })
  }
  return out
}
