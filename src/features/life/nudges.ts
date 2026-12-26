import { addDays, differenceInCalendarDays, format, parse } from 'date-fns'
import { APP_NAME } from '../../config'
import { msg, t, tn } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import type { Person } from '../../types'

/**
 * "Call mum every week": who's due a call or message, most overdue first, and the
 * reminders for it, bundled into one a day at most.
 */

const dayOf = (key: string) => parse(key, 'yyyy-MM-dd', new Date())
const keyOf = (d: Date) => format(d, 'yyyy-MM-dd')

/** Labels are English marked with msg(): show them with t(). */
export const CADENCES: { days: number; label: string }[] = [
  { days: 3, label: msg('Every few days') },
  { days: 7, label: msg('Every week') },
  { days: 14, label: msg('Every 2 weeks') },
  { days: 30, label: msg('Every month') },
  { days: 90, label: msg('Every 3 months') },
]

/** "every week", "every 10 days". */
export function cadenceWords(days: number): string {
  const known = CADENCES.find((c) => c.days === days)
  if (known) return t(known.label).toLowerCase()
  return days % 7 === 0 ? tn(days / 7, 'every {n} week', 'every {n} weeks') : tn(days, 'every {n} day', 'every {n} days')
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
  if (overdue === 0) return t('Due today')
  if (overdue > 0) {
    if (overdue < 14) return tn(overdue, '{n} day overdue', '{n} days overdue')
    if (overdue < 60) return tn(Math.round(overdue / 7), '{n} week overdue', '{n} weeks overdue')
    return tn(Math.round(overdue / 30.44), '{n} month overdue', '{n} months overdue')
  }
  const n = -overdue
  if (n === 1) return t('Tomorrow')
  if (n < 14) return tn(n, 'in {n} day', 'in {n} days')
  if (n < 60) return tn(Math.round(n / 7), 'in {n} week', 'in {n} weeks')
  return tn(Math.round(n / 30.44), 'in {n} month', 'in {n} months')
}

/** "Talked today", "Last: 9 days ago", "Not logged yet". */
export function sinceWords(since: number | undefined): string {
  if (since === undefined) return t('Not logged yet')
  if (since === 0) return t('Talked today')
  if (since === 1) return t('Last: yesterday')
  if (since < 14) return tn(since, 'Last: {n} day ago', 'Last: {n} days ago')
  if (since < 60) return tn(Math.round(since / 7), 'Last: {n} week ago', 'Last: {n} weeks ago')
  return tn(Math.round(since / 30.44), 'Last: {n} month ago', 'Last: {n} months ago')
}

/** "Mum", "Mum and Sara", "A, B and C", "A, B, C and 2 more". */
function nameList(names: string[]): string {
  const [a, b, c] = names
  if (names.length === 1) return a
  if (names.length === 2) return t('{a} and {b}', { a, b })
  if (names.length === 3) return t('{a}, {b} and {c}', { a, b, c })
  return tn(names.length - 3, '{a}, {b}, {c} and {n} more', '{a}, {b}, {c} and {n} more', { a, b, c })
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
 * Someone never logged counts from the day they were added: "due today" would move along
 * with every re-plan and nudge daily.
 */
export function nudgeReminders(people: (Touchable & Pick<Person, 'name'> & Partial<Pick<Person, 'createdAt'>>)[], now: Date, days: number, time: string): NudgeReminder[] {
  const [hh, mm] = time.split(':').map(Number)
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return []
  const today = keyOf(now)
  const states = getInTouch(people, today).map((s) => {
    const added = s.person.lastContact || !s.person.createdAt ? today : keyOf(new Date(s.person.createdAt))
    return added < today ? { ...s, due: added } : s
  })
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
    out.push({
      at: at.getTime(),
      title: t('Get in touch with {names}', { names: nameList(names) }),
      body:
        due.length === 1
          ? t('You wanted to talk {often}. A quick call or message?', { often: cadenceWords(due[0].person.contactEvery!) })
          : t('A quick call or message? Tap “Talked today” in {app} once you have.', { app: APP_NAME }),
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

/** The number in plain digits, without the "(0)" written after a country code, which isn't dialled with it. */
const dialled = (phone: string) =>
  normalizeDigits(phone)
    .trim()
    .replace(/^((?:\+|00)\s*\d{1,3})[\s.-]*\(0\)/, '$1')

/** A number for tel: links (digits and a leading +). */
export function telNumber(phone: string): string {
  const t = dialled(phone)
  return (t.startsWith('+') ? '+' : '') + t.replace(/\D/g, '')
}

/**
 * The digits WhatsApp wants (country code, no + or leading 0). A national number (starting
 * 0) uses your country's code; null when that can't be worked out.
 */
export function whatsappNumber(phone: string, country: string): string | null {
  const t = dialled(phone)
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
