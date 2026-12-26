import ICAL from 'ical.js'
import { t } from '../i18n'
import { hash, type Occurrence } from './feeds'

/*
 * Reads a calendar file (.ics). Kept apart from feeds.ts so the ical.js parser (~76 kB)
 * only loads when a calendar link actually syncs (lib/connect.ts imports this on demand).
 */

/** Runs one event's work; a broken event is left out instead of losing the whole calendar. */
function skipBroken(run: () => void): void {
  try {
    run()
  } catch (e) {
    console.warn('Calendar event skipped:', e)
  }
}

/** Every occurrence between `from` and `to` (repeating events expanded). */
export function readCalendar(text: string, from: Date, to: Date, max = 1500): Occurrence[] {
  let root: ICAL.Component
  try {
    root = new ICAL.Component(ICAL.parse(text))
  } catch {
    throw new Error(t('Couldn’t read that calendar.'))
  }
  for (const tz of root.getAllSubcomponents('vtimezone')) {
    try {
      ICAL.TimezoneService.register(tz)
    } catch {
      /* unknown zone: times are read as local */
    }
  }
  const vevents = root.getAllSubcomponents('vevent')
  const byUid = new Map<string, ICAL.Event>()
  const exceptions: ICAL.Event[] = []
  for (const ve of vevents) {
    skipBroken(() => {
      // Without the empty list ical.js ties every moved occurrence in the file to this event,
      // whatever its UID: one series' move replaced another's, and one bad one broke them all.
      const ev = new ICAL.Event(ve, { exceptions: [] })
      if (ev.isRecurrenceException()) exceptions.push(ev)
      else byUid.set(ev.uid || hash(ve.toString()), ev)
    })
  }
  /** Moved occurrences whose series isn't in the file (Outlook does this): events of their own. */
  const alone: ICAL.Event[] = []
  for (const ex of exceptions) {
    skipBroken(() => {
      const series = byUid.get(ex.uid)
      if (series) series.relateException(ex)
      else alone.push(ex)
    })
  }

  const out: Occurrence[] = []
  const fromT = from.getTime()
  const toT = to.getTime()
  const add = (ev: ICAL.Event, start: ICAL.Time, end: ICAL.Time | null, slot?: ICAL.Time) => {
    if (String(ev.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return
    const s = start.toJSDate()
    const e = end ? end.toJSDate() : undefined
    if (Number.isNaN(s.getTime()) || Number.isNaN(e?.getTime() ?? 0)) return
    if ((e ?? s).getTime() < fromT || s.getTime() > toT) return
    const cats = ev.component.getFirstPropertyValue('categories')
    out.push({
      uid: ev.uid,
      title: (ev.summary || t('Untitled')).trim(),
      start: s,
      end: e,
      allDay: start.isDate,
      location: ev.location?.trim() || undefined,
      categories: typeof cats === 'string' ? cats : undefined,
      // As written in the file, not on this device's clock: every device must get the same id.
      ...(slot ? { slot: slot.toString().slice(0, 10) } : {}),
    })
  }

  // Repeats are walked from their first date, so a daily series that began years ago
  // needs thousands of steps to reach the window; ones well before it are skipped cheaply
  // (a month's slack keeps an occurrence that was moved into the window).
  const early = fromT - 31 * 86_400_000
  for (const ev of byUid.values()) {
    if (out.length >= max) break
    skipBroken(() => {
      if (!ev.startDate) return
      if (ev.isRecurring()) {
        const it = ev.iterator()
        for (let i = 0, next = it.next(); next && i < 20_000 && out.length < max; i++, next = it.next()) {
          const t = next.toJSDate().getTime()
          if (t > toT) break
          if (t < early) continue
          const at = next
          // One broken moved occurrence doesn't take the rest of its series with it.
          skipBroken(() => {
            const d = ev.getOccurrenceDetails(at)
            add(d.item, d.startDate, d.endDate, at)
          })
        }
      } else add(ev, ev.startDate, ev.endDate)
    })
  }
  for (const ex of alone) {
    skipBroken(() => {
      if (out.length < max && ex.startDate) add(ex, ex.startDate, ex.endDate, ex.recurrenceId)
    })
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime())
}
