import { addDays, differenceInCalendarDays, format, parse } from 'date-fns'
import type { Person } from '../../types'

/**
 * "Call mum every week": who's due a call or message, most overdue first, and the
 * reminders for it, bundled into one a day at most.
 */

const dayOf = (key: string) => parse(key, 'yyyy-MM-dd', new Date())
const keyOf = (d: Date) => format(d, 'yyyy-MM-dd')

export const CADENCES: { days: number; label: string }[] = [
  { days: 3, label: 'Every few days' },
  { days: 7, label: 'Every week' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 30, label: 'Every month' },
  { days: 90, label: 'Every 3 months' },
]

/** "every week", "every 10 days". */
export function cadenceWords(days: number): string {
  const known = CADENCES.find((c) => c.days === days)
  if (known) return known.label.toLowerCase()
  return days % 7 === 0 ? `every ${days / 7} weeks` : `every ${days} days`
}

export interface TouchState<P> {
  person: P
  /** yyyy-MM-dd: when the next call or message is due */
  due: string
  /** Days past due (0 = due today; negative = due in that many days) */
  overdue: number
  /** Days since you were last in touch (undefined = never logged) */
  since?: number
}

type Touchable = Pick<Person, 'contactEvery' | 'lastContact'>

/** When someone is due, or null if you haven't asked to keep in touch. Never logged = due today. */
export function touchState<P extends Touchable>(person: P, today: string): TouchState<P> | null {
  const every = person.contactEvery
  if (!every || every <= 0) return null
  if (!person.lastContact) return { person, due: today, overdue: 0 }
  const last = person.lastContact > today ? today : person.lastContact
  const due = keyOf(addDays(dayOf(last), every))
  return { person, due, overdue: differenceInCalendarDays(dayOf(today), dayOf(due)), since: differenceInCalendarDays(dayOf(today), dayOf(last)) }
}

/** Everyone you keep in touch with, most overdue first (then by name). */
export function getInTouch<P extends Touchable & Pick<Person, 'name'>>(people: P[], today: string): TouchState<P>[] {
  return people
    .map((p) => touchState(p, today))
    .filter((s): s is TouchState<P> => !!s)
    .sort((a, b) => b.overdue - a.overdue || a.person.name.localeCompare(b.person.name))
}

/** "Due today", "3 days overdue", "in 4 days". */
export function dueWords(overdue: number): string {
  if (overdue === 0) return 'Due today'
  if (overdue > 0) {
    if (overdue < 14) return `${overdue} ${overdue === 1 ? 'day' : 'days'} overdue`
    if (overdue < 60) return `${Math.round(overdue / 7)} weeks overdue`
    return `${Math.round(overdue / 30.44)} months overdue`
  }
  const n = -overdue
  return n === 1 ? 'Tomorrow' : n < 14 ? `in ${n} days` : n < 60 ? `in ${Math.round(n / 7)} weeks` : `in ${Math.round(n / 30.44)} months`
}

/** "Talked today", "Last: 9 days ago", "Not logged yet". */
export function sinceWords(since: number | undefined): string {
  if (since === undefined) return 'Not logged yet'
  if (since === 0) return 'Talked today'
  if (since === 1) return 'Last: yesterday'
  if (since < 14) return `Last: ${since} days ago`
  if (since < 60) return `Last: ${Math.round(since / 7)} weeks ago`
  return `Last: ${Math.round(since / 30.44)} months ago`
}

export interface NudgeReminder {
  at: number
  title: string
  body: string
  url: string
  tag: string
}

/**
 * At most one nudge a day at `time`: on the day someone becomes due, and again each week
 * they stay overdue. Logging a call re-plans it, so you're not nagged after you've called.
 */
export function nudgeReminders(people: (Touchable & Pick<Person, 'name'>)[], now: Date, days: number, time: string): NudgeReminder[] {
  const [hh, mm] = time.split(':').map(Number)
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return []
  const today = keyOf(now)
  const states = getInTouch(people, today)
  const out: NudgeReminder[] = []
  for (let i = 0; i < days; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hh, mm)
    if (at.getTime() <= now.getTime()) continue
    const key = keyOf(at)
    const due = states.filter((s) => {
      const late = differenceInCalendarDays(dayOf(key), dayOf(s.due))
      return late >= 0 && late % 7 === 0
    })
    if (!due.length) continue
    const names = due.map((s) => s.person.name.split(' ')[0] || s.person.name)
    const list = names.length <= 3 ? names.join(', ').replace(/, ([^,]*)$/, ' and $1') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
    out.push({
      at: at.getTime(),
      title: `Get in touch with ${list}`,
      body:
        due.length === 1
          ? `You wanted to talk ${cadenceWords(due[0].person.contactEvery!)}. A quick call or message?`
          : 'A quick call or message? Tap “Talked today” in Hub once you have.',
      url: '#/life?tab=people',
      tag: `nudge:${key}`,
    })
  }
  return out
}

/* ---------- Phone links ---------- */

/** International dialling codes, for turning a national number into a WhatsApp link. */
const CALLING: Record<string, string> = {
  GB: '44', IE: '353', US: '1', CA: '1', AU: '61', NZ: '64', SA: '966', AE: '971', KW: '965', QA: '974', BH: '973', OM: '968', JO: '962',
  EG: '20', MA: '212', DZ: '213', TN: '216', TR: '90', PK: '92', IN: '91', BD: '880', MY: '60', SG: '65', ID: '62', NG: '234', KE: '254',
  ZA: '27', FR: '33', DE: '49', ES: '34', IT: '39', NL: '31', BE: '32', CH: '41', AT: '43', SE: '46', NO: '47', DK: '45', FI: '358',
  PL: '48', PT: '351', GR: '30', CZ: '420', RO: '40', HU: '36', BR: '55', MX: '52', AR: '54', JP: '81', KR: '82', CN: '86', HK: '852',
  LB: '961', IQ: '964', SY: '963', YE: '967', SD: '249', LY: '218', SO: '252', ET: '251', GH: '233', PH: '63', TH: '66', VN: '84',
}

/** A number for tel: links (digits and a leading +). */
export function telNumber(phone: string): string {
  const t = phone.trim()
  return (t.startsWith('+') ? '+' : '') + t.replace(/\D/g, '')
}

/**
 * The digits WhatsApp wants (country code, no + or leading 0). A national number (starting
 * 0) uses your country's code; null when that can't be worked out.
 */
export function whatsappNumber(phone: string, country: string): string | null {
  const t = phone.trim()
  const digits = t.replace(/\D/g, '')
  if (digits.length < 7) return null
  if (t.startsWith('+')) return digits
  if (digits.startsWith('00')) return digits.slice(2)
  const code = CALLING[country.toUpperCase()]
  if (digits.startsWith('0')) return code ? code + digits.replace(/^0+/, '') : null
  // No 0 and no +: already international if it starts with your code, otherwise guess yours.
  if (code && digits.startsWith(code) && digits.length > 9) return digits
  return code ? code + digits : null
}
