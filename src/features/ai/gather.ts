import { addDays, format } from 'date-fns'
import { db, getSetting } from '../../db'
import { formatNumber, t } from '../../i18n'
import { nowForAi } from '../../lib/ai'
import { eventsOn, fromKey, toKey } from '../../lib/dates'
import { savedInbox } from '../../lib/mail'
import { DEFAULT_PRAYER, prayerTimesFor, type PrayerSettings } from '../../lib/prayer'
import { DEFAULT_MONEY_PREFS, DEFAULT_REMINDER_PREFS, getPref, type MoneyPrefs, type ReminderPrefs } from '../../lib/prefs'
import { getProfile, type Profile } from '../../lib/profile'
import type { Weather } from '../../lib/weather'
import type { WhoopSummary } from '../../lib/whoop'
import type { CalEvent, PrayerMark, Task, TaskList } from '../../types'
import { DEFAULT_QURAN, lastKnownPage, quranStreak, type QuranPrefs } from '../faith/quran'
import { comingUp } from '../life/logic'
import { monthOf, shiftMonth, monthBounds } from '../money/calc'
import { formatMoney } from '../money/format'
import { expensesBetween } from '../money/store'
import { courseGrade } from '../school/grades'
import { inToday, isLate, isSnoozed } from '../tasks/logic'
import { TRIAGE_KEY, mailKey, type TriageCache } from '../mail/triage'
import {
  birthdayLines,
  clip,
  dayEvents,
  dayLabel,
  goalLines,
  habitLines,
  makeRefs,
  moneyLines,
  moodLines,
  oneOffEvents,
  pickTasks,
  renderSections,
  repeatingEvents,
  spendLine,
  taskLine,
  upcomingExams,
  weatherLines,
  whoopLines,
  type Refs,
  type Section,
} from './context'
import { freeGaps, hhmm, roundUp, toMinutes, type Busy, type Span } from './plan'
import { weekDays } from './review'

/**
 * Reads what each AI feature needs from the device's database and writes it up compactly
 * for Claude (see context.ts). Nothing here calls Claude.
 */

const shift = (key: string, days: number) => toKey(addDays(fromKey(key), days))

interface Base {
  now: Date
  today: string
  profile: Profile
  lists: TaskList[]
  tasks: Task[]
  events: CalEvent[]
}

async function base(now: Date): Promise<Base> {
  const [profile, lists, tasks, events] = await Promise.all([getProfile(), db.lists.toArray(), db.tasks.where('done').equals(0).toArray(), db.events.toArray()])
  return { now, today: toKey(now), profile, lists: lists.filter((l) => !l.archived), tasks, events }
}

function header(b: Base): string {
  const who = [b.profile.name && `The user’s first name: ${clip(b.profile.name, 40)}`, (b.profile.city || b.profile.country) && `Lives in: ${[b.profile.city, b.profile.country].filter(Boolean).join(', ')}`]
  return [`Now: ${nowForAi(b.now)}`, ...who.filter(Boolean)].join('\n')
}

/** Today's prayer times (only with faith features on and a location set). */
async function prayerToday(b: Base, from?: Date): Promise<{ name: string; time: Date }[]> {
  if (b.profile.faith !== 'islam') return []
  const settings = await getSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const times = prayerTimesFor({ ...DEFAULT_PRAYER, ...settings }, b.now) ?? []
  return times.filter((p) => p.isPrayer && (!from || p.time >= from)).map((p) => ({ name: p.name, time: p.time }))
}

async function whoop(b: Base): Promise<string[]> {
  if (!b.profile.whoop) return []
  return whoopLines(await getSetting<WhoopSummary | undefined>('whoop-cache', undefined), b.today)
}

async function appleHealth(b: Base, days: number): Promise<string[]> {
  const rows = await db.healthDays.where('date').between(shift(b.today, -days), b.today, true, true).toArray()
  if (!rows.length) return []
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0)
  const steps = rows.map((r) => r.steps).filter((n): n is number => typeof n === 'number')
  const sleep = rows.map((r) => r.sleepHours).filter((n): n is number => typeof n === 'number')
  const out: string[] = []
  if (steps.length) out.push(`Steps: about ${Math.round(avg(steps)).toLocaleString('en-GB')} a day over ${steps.length} days`)
  if (sleep.length) out.push(`Sleep: about ${avg(sleep).toFixed(1)} hours a night over ${sleep.length} nights`)
  const latest = rows.sort((a, z) => z.date.localeCompare(a.date))[0]
  if (latest.weightKg) out.push(`Weight ${latest.weightKg} kg (${dayLabel(latest.date)})`)
  return out
}

async function money(b: Base, detail: boolean): Promise<string[]> {
  const prefs = await getPref<MoneyPrefs>('money', DEFAULT_MONEY_PREFS)
  const month = monthOf(b.now)
  const cur = monthBounds(month)
  const prev = monthBounds(shiftMonth(month, -1))
  const [a, z] = await Promise.all([expensesBetween(cur.start, b.today), detail ? expensesBetween(prev.start, prev.end) : Promise.resolve([])])
  return moneyLines(a, z, prefs, month, b.today, detail)
}

/* ---------- Morning brief ---------- */

export interface BriefData {
  text: string
  refs: Refs
  /** Something worth a brief (not just the weather) */
  worth: boolean
}

export async function gatherBrief(now: Date): Promise<BriefData> {
  const b = await base(now)
  const { today } = b
  const due = pickTasks(b.tasks, today, 0, 40)
    .filter((t) => inToday(t, today) || (!t.due && t.priority === 3 && !isSnoozed(t, today)) || (t.status === 'doing' && !isSnoozed(t, today)))
    .slice(0, 12)
  const refs = makeRefs(due)
  const [exams, courses, people, expiries, subscriptions, prayers, health, weather, moneyNow] = await Promise.all([
    b.profile.student ? db.exams.where('date').between(today, shift(today, 14), true, true).toArray() : Promise.resolve([]),
    b.profile.student ? db.courses.toArray() : Promise.resolve([]),
    db.people.toArray(),
    db.expiries.toArray(),
    db.subscriptions.toArray(),
    prayerToday(b, now),
    whoop(b),
    getSetting<Weather | undefined>('weather', undefined),
    money(b, false),
  ])
  const inbox = await savedInbox()
  const mail: string[] = []
  if (inbox.updatedAt && Date.now() - inbox.updatedAt < 24 * 3_600_000) {
    const unread = inbox.items.filter((m) => m.unread)
    const triage = await getSetting<TriageCache>(TRIAGE_KEY, {})
    const reply = unread.filter((m) => triage[mailKey(m)]?.c === 'reply').length
    if (unread.length) mail.push(`${unread.length} unread email${unread.length === 1 ? '' : 's'}${reply ? `, ${reply} needing a reply` : ''}`)
  }
  const soon = comingUp({ expiries, subscriptions }, today, 3).map(
    (c) => `${c.kind === 'subscription' ? 'Subscription renews' : 'Expires'}: ${clip(c.name, 40)} ${c.days === 0 ? 'today' : c.days === 1 ? 'tomorrow' : `in ${c.days} days`}`,
  )
  const sections: Section[] = [
    { title: 'Today’s events and classes', lines: dayEvents(b.events, today) },
    { title: 'Tasks due today or overdue (and important ones with no date)', lines: due.map((t) => taskLine(t, b.lists, today, refs.refOf[t.id])) },
    { title: 'Exams in the next two weeks', lines: upcomingExams(exams, courses, today, 14, 5) },
    { title: 'Prayers still to come today', lines: prayers.length ? [prayers.map((p) => `${p.name} ${format(p.time, 'HH:mm')}`).join(', ')] : [] },
    { title: 'Sleep and recovery', lines: health },
    { title: 'Email', lines: mail },
    { title: 'Money', lines: moneyNow },
    { title: 'Birthdays', lines: birthdayLines(people, today, 2) },
    { title: 'Coming up', lines: soon },
    { title: 'Weather', lines: weatherLines(weather) },
  ]
  const worth = sections.some((s) => s.title !== 'Weather' && s.title !== 'Money' && s.lines.length > 0)
  return { text: `${header(b)}\n\n${renderSections(sections)}`, refs, worth }
}

/* ---------- Ask Hub ---------- */

export async function gatherAsk(now: Date): Promise<string> {
  const b = await base(now)
  const { today, profile } = b
  const since14 = now.getTime() - 14 * 86_400_000
  const [
    done,
    exams,
    courses,
    assessments,
    sessions,
    habits,
    habitLogs,
    workouts,
    journal,
    people,
    ideas,
    goals,
    trips,
    parcels,
    countdowns,
    expiries,
    subscriptions,
    savings,
    ious,
    media,
    quranLogs,
    prayerLogs,
    weather,
  ] = await Promise.all([
    db.tasks.where('done').equals(1).filter((t) => (t.completedAt ?? 0) >= since14).toArray(),
    profile.student ? db.exams.where('date').between(today, shift(today, 60), true, true).toArray() : Promise.resolve([]),
    profile.student ? db.courses.toArray() : Promise.resolve([]),
    profile.student ? db.assessments.toArray() : Promise.resolve([]),
    profile.student ? db.studySessions.where('start').aboveOrEqual(now.getTime() - 7 * 86_400_000).toArray() : Promise.resolve([]),
    db.habits.toArray(),
    db.habitLogs.where('date').aboveOrEqual(shift(today, -60)).toArray(),
    db.workouts.where('date').aboveOrEqual(shift(today, -14)).toArray(),
    db.journal.where('date').aboveOrEqual(shift(today, -30)).toArray(),
    db.people.toArray(),
    db.ideas.where('archived').equals(0).toArray(),
    db.goals.toArray(),
    db.trips.where('start').aboveOrEqual(shift(today, -30)).toArray(),
    db.parcels.toArray(),
    db.countdowns.where('date').aboveOrEqual(today).toArray(),
    db.expiries.toArray(),
    db.subscriptions.toArray(),
    db.savingsGoals.toArray(),
    db.ious.where('settled').equals(0).toArray(),
    db.media.where('status').equals('doing').toArray(),
    profile.faith === 'islam' ? db.quranLogs.toArray() : Promise.resolve([]),
    profile.faith === 'islam' ? db.prayerLogs.where('date').aboveOrEqual(shift(today, -6)).toArray() : Promise.resolve([]),
    getSetting<Weather | undefined>('weather', undefined),
  ])
  const open = b.tasks.filter((t) => !t.parentId)
  const picked = pickTasks(b.tasks, today, 30, 40)
  const taskCounts = `${open.length} open tasks in all; ${open.filter((t) => isLate(t, today)).length} overdue; ${done.length} done in the last 14 days`

  const school: string[] = []
  for (const c of courses.filter((c) => !c.archived).slice(0, 12)) {
    const g = courseGrade(assessments.filter((a) => a.courseId === c.id))
    const mins = sessions.filter((s) => s.courseId === c.id).reduce((n, s) => n + s.minutes, 0)
    school.push(`${clip(c.code ? `${c.code} ${c.name}` : c.name, 60)}${g.percent !== null ? ` · current grade ${Math.round(g.percent)}% (${Math.round(g.gradedWeight)}% of the work graded)` : ''}${mins ? ` · studied ${mins} min this past week` : ''}`)
  }
  const studyTotal = sessions.reduce((n, s) => n + s.minutes, 0)
  if (studyTotal) school.push(`Study time in the last 7 days: ${studyTotal} minutes in all`)

  const subs = subscriptions
    .filter((s) => s.active)
    .slice(0, 20)
    .map((s) => `${clip(s.name, 40)} ${formatMoney(s.amount, s.currency)} ${s.cycle}, next ${dayLabel(s.next)}`)
  const savingLines = savings.filter((s) => !s.archived).map((s) => `${clip(s.name, 40)}: saved ${formatMoney(s.saved, s.currency)} of ${formatMoney(s.target, s.currency)}${s.deadline ? ` by ${s.deadline}` : ''}`)
  const iouLines = ious.slice(0, 15).map((i) => `${i.direction === 'theyOwe' ? `${clip(i.person, 30)} owes you` : `You owe ${clip(i.person, 30)}`} ${formatMoney(i.amount, i.currency)}${i.note ? ` (${clip(i.note, 40)})` : ''}`)

  const faith: string[] = []
  if (profile.faith === 'islam') {
    const prayers = await prayerToday(b)
    if (prayers.length) faith.push(`Prayer times today: ${prayers.map((p) => `${p.name} ${format(p.time, 'HH:mm')}`).join(', ')}`)
    const quran = await getPref<QuranPrefs>('quran', DEFAULT_QURAN)
    const week = quranLogs.filter((l) => l.date > shift(today, -7)).reduce((n, l) => n + l.pages, 0)
    if (quranLogs.length) faith.push(`Quran: ${quranStreak(quranLogs, today)}-day reading streak · ${week} pages in the last 7 days (goal ${quran.dailyPages} a day) · reached page ${lastKnownPage(quranLogs) ?? 'unknown'} of 604`)
    if (prayerLogs.length) {
      const tally: Record<PrayerMark, number> = { ontime: 0, late: 0, missed: 0, qada: 0 }
      for (const l of prayerLogs) for (const m of Object.values(l.marks)) if (m) tally[m]++
      faith.push(`Prayers logged in the last 7 days: ${tally.ontime} on time, ${tally.late} late, ${tally.missed} missed, ${tally.qada} made up`)
    }
  }

  const life: string[] = [
    ...trips.filter((t) => t.end >= today).map((t) => `Trip: ${clip(t.name, 40)} to ${clip(t.destination, 40)}, ${t.start} to ${t.end}${t.flights.length ? ` (${t.flights.length} flight${t.flights.length === 1 ? '' : 's'})` : ''}`),
    ...countdowns.slice(0, 8).map((c) => `Countdown: ${clip(c.title, 40)} on ${dayLabel(c.date)}`),
    ...expiries.filter((e) => e.date <= shift(today, 90)).map((e) => `Renewal: ${clip(e.name, 40)} ${e.date < today ? 'expired' : 'expires'} ${e.date}`),
    ...parcels.filter((p) => p.status !== 'delivered').slice(0, 8).map((p) => `Parcel: ${clip(p.name, 40)} (${p.status}${p.expected ? `, expected ${p.expected}` : ''})`),
    ...media.slice(0, 8).map((m) => `Currently ${m.kind === 'book' ? 'reading' : m.kind === 'game' ? 'playing' : m.kind === 'podcast' ? 'listening to' : 'watching'}: ${clip(m.title, 50)}`),
  ]
  const contact = people
    .filter((p) => p.contactEvery && (!p.lastContact || p.lastContact <= shift(today, -p.contactEvery)))
    .slice(0, 8)
    .map((p) => `${clip(p.name, 30)} (last in touch ${p.lastContact ?? 'not recorded'})`)

  const ideaTitles = ideas
    .sort((a, z) => z.pinned - a.pinned || z.updatedAt - a.updatedAt)
    .slice(0, 30)
    .map((i) => clip(i.text.split('\n')[0], 70))

  const sections: Section[] = [
    { title: 'Today and the next 30 days: one-off events', lines: oneOffEvents(b.events, today, 30, 50) },
    { title: 'Repeating events and classes', lines: repeatingEvents(b.events, today, 30) },
    { title: 'Tasks (overdue and due in the next 30 days, then undated by priority)', lines: [taskCounts, ...picked.map((t) => taskLine(t, b.lists, today))] },
    { title: 'Done recently', lines: done.sort((a, z) => (z.completedAt ?? 0) - (a.completedAt ?? 0)).slice(0, 12).map((t) => `${clip(t.title, 70)} (${dayLabel(toKey(new Date(t.completedAt!)))})`) },
    { title: 'Task lists', lines: b.lists.length ? [b.lists.map((l) => clip(l.name, 30)).join(', ')] : [] },
    { title: 'School: courses', lines: school },
    { title: 'Exams in the next 60 days', lines: upcomingExams(exams, courses, today, 60, 12) },
    { title: 'Money', lines: [...(await money(b, true)), ...subs.map((s) => `Subscription: ${s}`), ...savingLines.map((s) => `Saving: ${s}`), ...iouLines] },
    { title: 'Habits', lines: habitLines(habits, habitLogs, today) },
    { title: 'Workouts in the last 14 days', lines: workouts.sort((a, z) => z.date.localeCompare(a.date)).slice(0, 12).map((w) => `${dayLabel(w.date)}: ${clip(w.name, 40)} (${w.sets.length} sets)`) },
    { title: 'Whoop', lines: await whoop(b) },
    { title: 'Apple Health (last 7 days)', lines: await appleHealth(b, 7) },
    { title: 'Journal and mood (last 30 days)', lines: moodLines(journal, today, 30, 5) },
    { title: 'Birthdays in the next 60 days', lines: birthdayLines(people, today, 60, 10) },
    { title: 'People to get in touch with', lines: contact },
    { title: 'Faith', lines: faith },
    { title: 'Goals', lines: goals.length ? goalLines(goals, await db.tasks.filter((t) => !!t.goalId || !!t.listId).toArray(), habits) : [] },
    { title: 'Trips, countdowns, renewals, parcels', lines: life },
    { title: 'Ideas (titles)', lines: ideaTitles },
    { title: 'Weather', lines: weatherLines(weather) },
  ]
  return `${header(b)}\n\n${renderSections(sections)}`
}

/* ---------- Plan my day ---------- */

export interface PlanData {
  text: string
  refs: Refs
  /** Tasks to fit, by ref */
  tasks: Record<string, Task>
  busy: Busy[]
  gaps: Span[]
  /** Planning starts here (minutes since midnight) */
  dayStart: number
  /** Too late in the day, or nothing open */
  reason: '' | 'late' | 'no-tasks' | 'full'
}

export async function gatherPlan(now: Date): Promise<PlanData> {
  const b = await base(now)
  const { today } = b
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const reminders = await getPref<ReminderPrefs>('reminders', DEFAULT_REMINDER_PREFS)
  const bed = toMinutes(reminders.bedtime)
  const dayEnd = bed !== null && bed >= 18 * 60 ? bed - 30 : 22 * 60
  const dayStart = roundUp(nowMin + 5)

  const busy: Busy[] = []
  for (const e of eventsOn(b.events, today)) {
    const start = toMinutes(e.start)
    if (start === null) continue
    const end = toMinutes(e.end) ?? start + 60
    busy.push({ start, end: Math.max(end, start + 15), label: e.title, kind: 'event' })
  }
  for (const p of await prayerToday(b)) {
    const start = p.time.getHours() * 60 + p.time.getMinutes()
    busy.push({ start, end: start + 20, label: p.name, kind: 'prayer' })
  }
  busy.sort((a, z) => a.start - z.start)
  const gaps = freeGaps(busy, dayStart, dayEnd, 15)

  const candidates = b.tasks
    .filter((t) => !t.parentId && !t.dueTime && !isSnoozed(t, today) && (inToday(t, today) || t.status === 'doing'))
    .sort((a, z) => z.priority - a.priority || (a.due ?? '').localeCompare(z.due ?? ''))
    .slice(0, 16)
  const extras = b.tasks
    .filter((t) => !t.parentId && !t.due && t.priority >= 2 && !isSnoozed(t, today) && !candidates.includes(t))
    .sort((a, z) => z.priority - a.priority)
    .slice(0, 4)
  const all = [...candidates, ...extras]
  const refs = makeRefs(all)
  const tasks = Object.fromEntries(all.map((t) => [refs.refOf[t.id], t]))
  const timed = b.tasks.filter((t) => t.due === today && t.dueTime && !t.parentId && !isSnoozed(t, today))

  let reason: PlanData['reason'] = ''
  if (dayEnd - dayStart < 30) reason = 'late'
  else if (!all.length) reason = 'no-tasks'
  else if (!gaps.length) reason = 'full'

  const sections: Section[] = [
    { title: 'Free gaps today (plan only inside these)', lines: gaps.map((g) => `${hhmm(g.start)}–${hhmm(g.end)} (${g.end - g.start} min)`) },
    { title: 'Already fixed today', lines: busy.filter((x) => x.end > dayStart).map((x) => `${hhmm(x.start)}–${hhmm(x.end)} ${clip(x.label, 60)}${x.kind === 'prayer' ? ' (prayer)' : ''}`) },
    { title: 'Tasks due today or overdue, or in progress', lines: candidates.map((t) => taskLine(t, b.lists, today, refs.refOf[t.id])) },
    { title: 'Important tasks with no date (only if there’s room)', lines: extras.map((t) => taskLine(t, b.lists, today, refs.refOf[t.id])) },
    { title: 'Tasks with a set time today (leave these alone)', lines: timed.map((t) => `${t.dueTime} ${clip(t.title, 60)}`) },
    { title: 'Sleep and recovery', lines: await whoop(b) },
  ]
  return { text: `${header(b)}\n\n${renderSections(sections)}`, refs, tasks, busy, gaps, dayStart, reason }
}

/* ---------- Weekly review ---------- */

export interface WeekData {
  text: string
  stats: { label: string; value: string }[]
  /** Hardly anything happened in Hub that week */
  thin: boolean
}

export async function gatherWeek(monday: string, now: Date): Promise<WeekData> {
  const b = await base(now)
  const days = weekDays(monday)
  const sunday = days[6]
  const from = fromKey(monday).getTime()
  const to = addDays(fromKey(sunday), 1).getTime()
  const [done, habits, habitLogs, sessions, courses, journal, expenses, prevExpenses, workouts, healthDays, quranLogs, prayerLogs] = await Promise.all([
    db.tasks.where('done').equals(1).filter((t) => (t.completedAt ?? 0) >= from && (t.completedAt ?? 0) < to).toArray(),
    db.habits.toArray(),
    db.habitLogs.where('date').between(monday, sunday, true, true).toArray(),
    db.studySessions.where('start').between(from, to).toArray(),
    db.courses.toArray(),
    db.journal.where('date').between(monday, sunday, true, true).toArray(),
    expensesBetween(monday, sunday),
    expensesBetween(shift(monday, -7), shift(sunday, -7)),
    db.workouts.where('date').between(monday, sunday, true, true).toArray(),
    db.healthDays.where('date').between(monday, sunday, true, true).toArray(),
    b.profile.faith === 'islam' ? db.quranLogs.where('date').between(monday, sunday, true, true).toArray() : Promise.resolve([]),
    b.profile.faith === 'islam' ? db.prayerLogs.where('date').between(monday, sunday, true, true).toArray() : Promise.resolve([]),
  ])
  // Repeating tasks ticked off this week only move their date, so they count from completedAt too.
  const repeatsDone = b.tasks.filter((t) => t.repeat && (t.completedAt ?? 0) >= from && (t.completedAt ?? 0) < to)
  const prefs = await getPref<MoneyPrefs>('money', DEFAULT_MONEY_PREFS)
  const overdue = b.tasks.filter((t) => !t.parentId && isLate(t, b.today)).length

  const habitWeek = habits
    .filter((h) => !h.archived)
    .slice(0, 12)
    .map((h) => ({ h, met: days.filter((d) => (habitLogs.find((l) => l.habitId === h.id && l.date === d)?.count ?? 0) >= Math.max(1, h.target)).length }))
  const habitText = habitWeek.map(({ h, met }) => `${clip(h.name, 40)}: met on ${met} of 7 days`)
  const studyMin = sessions.reduce((n, s) => n + s.minutes, 0)
  const studyBy = courses
    .map((c) => ({ c, m: sessions.filter((s) => s.courseId === c.id).reduce((n, s) => n + s.minutes, 0) }))
    .filter((x) => x.m > 0)
    .map((x) => `${clip(x.c.name, 40)} ${x.m} min`)
  const moods = journal.filter((j) => j.mood)
  const avgMood = moods.length ? moods.reduce((n, j) => n + j.mood!, 0) / moods.length : 0
  const sleep = healthDays.map((d) => d.sleepHours).filter((n): n is number => typeof n === 'number')
  const avgSleep = sleep.length ? sleep.reduce((a, x) => a + x, 0) / sleep.length : 0
  const eventCount = days.reduce((n, d) => n + eventsOn(b.events, d).length, 0)

  const faith: string[] = []
  if (quranLogs.length) faith.push(`Quran: ${quranLogs.reduce((n, l) => n + l.pages, 0)} pages over ${quranLogs.filter((l) => l.pages > 0).length} days`)
  if (prayerLogs.length) {
    const marks = prayerLogs.flatMap((l) => Object.values(l.marks))
    faith.push(`Prayers logged: ${marks.filter((m) => m === 'ontime').length} on time, ${marks.filter((m) => m === 'late').length} late, ${marks.filter((m) => m === 'missed').length} missed`)
  }

  const allDone = [...done, ...repeatsDone]
  const sections: Section[] = [
    { title: 'The week', lines: [`Monday ${monday} to Sunday ${sunday}`, `${eventCount} events and classes in the calendar`] },
    {
      title: 'Tasks',
      lines: [
        `${allDone.length} tasks done; ${overdue} open tasks are overdue now`,
        ...allDone.slice(0, 15).map((t) => `Done: ${clip(t.title, 70)}`),
      ],
    },
    { title: 'Habits', lines: habitText },
    { title: 'Study', lines: studyMin ? [`${studyMin} minutes of focused study`, ...studyBy] : [] },
    { title: 'Workouts', lines: workouts.map((w) => `${dayLabel(w.date)}: ${clip(w.name, 40)}`) },
    { title: 'Sleep (Apple Health)', lines: sleep.length ? [`About ${avgSleep.toFixed(1)} hours a night over ${sleep.length} nights`] : [] },
    { title: 'Whoop (latest only)', lines: await whoop(b) },
    { title: 'Money', lines: [`This week: ${spendLine(expenses, prefs.currency)}`, `Week before: ${spendLine(prevExpenses, prefs.currency)}`] },
    {
      title: 'Journal and mood',
      lines: journal
        .sort((a, z) => a.date.localeCompare(z.date))
        .map((j) => `${dayLabel(j.date)}: ${j.mood ? `mood ${j.mood}/5` : 'no mood'}${j.text.trim() ? ` · “${clip(j.text, 80)}”` : ''}`),
    },
    { title: 'Faith', lines: faith },
  ]
  const fmt = (n: number) => formatMoney(n, prefs.currency, { whole: true })
  const spent = expenses.filter((e) => !e.excluded && e.currency === prefs.currency && e.amount > 0).reduce((n, e) => n + e.amount, 0)
  // What the review shows at the top, in the app's language (the text above is for Claude).
  const oneDecimal = (n: number) => formatNumber(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const stats = [
    { label: t('Tasks done'), value: formatNumber(allDone.length) },
    ...(habitWeek.length ? [{ label: t('Habit days'), value: `${formatNumber(habitWeek.reduce((n, x) => n + x.met, 0))}/${formatNumber(habitWeek.length * 7)}` }] : []),
    ...(studyMin ? [{ label: t('Study'), value: studyMin >= 60 ? t('{h}h {m}m', { h: Math.floor(studyMin / 60), m: studyMin % 60 }) : t('{m}m', { m: studyMin }) }] : []),
    ...(spent ? [{ label: t('Spent'), value: fmt(spent) }] : []),
    ...(moods.length ? [{ label: t('Mood'), value: `${oneDecimal(avgMood)}/${formatNumber(5)}` }] : []),
    ...(avgSleep ? [{ label: t('Sleep'), value: t('{h}h', { h: oneDecimal(avgSleep) }) }] : []),
  ]
  const thin = allDone.length + habitLogs.length + sessions.length + journal.length + expenses.length + workouts.length < 3
  return { text: `${header(b)}\n\n${renderSections(sections)}`, stats, thin }
}
