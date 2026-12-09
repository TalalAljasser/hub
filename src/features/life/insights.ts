import { addDays, differenceInCalendarDays, format, parse } from 'date-fns'
import { formatNumber, msg, t } from '../../i18n'

/**
 * Life insights: simple patterns across your own data (mood, sleep, study, spending,
 * habits and recovery), only when there's enough of it to say something. Plain averages
 * split into two groups, plus a correlation to say how strong the link looks. Patterns,
 * not proof. Pure, so it's tested; the screen is Insights.tsx.
 */

const dayOf = (key: string) => parse(key, 'yyyy-MM-dd', new Date())
const keyOf = (d: Date) => format(d, 'yyyy-MM-dd')

export interface DayData {
  date: string
  /** 1-5 from the journal */
  mood?: number
  /** Hours slept the night before */
  sleep?: number
  /** Minutes studied */
  study?: number
  /** Money spent (main currency) */
  spend?: number
  /** Share of habits done, 0-1 */
  habits?: number
  /** Whoop recovery that morning, % */
  recovery?: number
}

/** Days with at least this many paired values before an insight shows. */
export const MIN_DAYS = 10
/** ...and at least this many in each group being compared. */
export const MIN_GROUP = 4

/* ---------- Stats ---------- */

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN
}

/** Pearson correlation, -1..1; null with fewer than 3 pairs or no spread. */
export function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length)
  if (n < 3) return null
  const mx = mean(xs.slice(0, n))
  const my = mean(ys.slice(0, n))
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx
    const dy = ys[i] - my
    sxy += dx * dy
    sxx += dx * dx
    syy += dy * dy
  }
  if (sxx === 0 || syy === 0) return null
  return sxy / Math.sqrt(sxx * syy)
}

/** How strong a correlation looks, in words. */
export function strengthWords(r: number | null): string {
  const a = Math.abs(r ?? 0)
  if (a < 0.1) return t('No real link yet')
  if (a < 0.3) return t('A weak link')
  if (a < 0.5) return t('A moderate link')
  return t('A strong link')
}

export interface Group {
  mean: number
  n: number
}

/** Averages of y for pairs where `test(x)` holds and where it doesn't. */
export function split(pairs: [number, number][], test: (x: number) => boolean): { yes: Group; no: Group } {
  const yes = pairs.filter(([x]) => test(x)).map(([, y]) => y)
  const no = pairs.filter(([x]) => !test(x)).map(([, y]) => y)
  return { yes: { mean: mean(yes), n: yes.length }, no: { mean: mean(no), n: no.length } }
}

const enough = (s: { yes: Group; no: Group }) => s.yes.n >= MIN_GROUP && s.no.n >= MIN_GROUP
/** A mood average with one decimal: "4.5", "3.0". */
const one = (x: number) => formatNumber(Math.round(x * 10) / 10, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
/** A whole percentage: "75%". */
const percent = (x: number) => formatNumber(Math.round(x) / 100, { style: 'percent' })

/* ---------- Insights ---------- */

export interface Compare {
  kind: 'compare'
  a: { label: string; value: number; n: number }
  b: { label: string; value: number; n: number }
  /** Highest possible value, for the bars (5 for mood, 100 for recovery) */
  max: number
  format: 'mood' | 'percent' | 'money'
}

export interface Weekdays {
  kind: 'weekdays'
  /** Monday first; null for a weekday with no data */
  values: (number | null)[]
  high: number
  low: number
}

export interface Insight {
  id: 'sleep-mood' | 'study-mood' | 'spend-weekday' | 'spend-mood' | 'habits-recovery'
  title: string
  sentence: string
  /** "A weak link", from the correlation */
  strength?: string
  r?: number | null
  /** Days it's based on */
  n: number
  chart: Compare | Weekdays
}

const hoursWords = (h: number) => (Number.isInteger(h) ? t('{h}h', { h }) : t('{h}h {m}m', { h: Math.floor(h), m: Math.round((h % 1) * 60) }))
const minutesWords = (m: number) => (m >= 60 && m % 60 === 0 ? t('{h}h', { h: m / 60 }) : m > 60 ? hoursWords(m / 60) : t('{m} min', { m }))

export function sleepVsMood(days: DayData[]): Insight | null {
  const pairs = days.filter((d) => d.mood !== undefined && d.sleep !== undefined && d.sleep > 0).map((d) => [d.sleep!, d.mood!] as [number, number])
  if (pairs.length < MIN_DAYS) return null
  for (const cut of [7, 6.5, 7.5, 6, 8]) {
    const s = split(pairs, (h) => h >= cut)
    if (!enough(s)) continue
    const r = pearson(
      pairs.map(([x]) => x),
      pairs.map(([, y]) => y),
    )
    const diff = s.yes.mean - s.no.mean
    const vars = { hours: hoursWords(cut), a: one(s.yes.mean), b: one(s.no.mean) }
    const sentence =
      Math.abs(diff) < 0.15
        ? t('Your mood was about the same whether you slept {hours}+ or less ({a} vs {b}).', vars)
        : t('On days you slept {hours}+, your mood averaged {a} vs {b} after shorter nights.', vars)
    return {
      id: 'sleep-mood',
      title: t('Sleep and mood'),
      sentence,
      strength: strengthWords(r),
      r,
      n: pairs.length,
      chart: { kind: 'compare', a: { label: t('{hours}+ sleep', { hours: hoursWords(cut) }), value: s.yes.mean, n: s.yes.n }, b: { label: t('Less'), value: s.no.mean, n: s.no.n }, max: 5, format: 'mood' },
    }
  }
  return null
}

export function studyVsMood(days: DayData[]): Insight | null {
  if (!days.some((d) => (d.study ?? 0) > 0)) return null
  // Days with a mood; no study logged that day counts as none.
  const pairs = days.filter((d) => d.mood !== undefined).map((d) => [d.study ?? 0, d.mood!] as [number, number])
  if (pairs.length < MIN_DAYS) return null
  for (const cut of [60, 120, 30, 1]) {
    const s = split(pairs, (m) => m >= cut)
    if (!enough(s)) continue
    const r = pearson(
      pairs.map(([x]) => x),
      pairs.map(([, y]) => y),
    )
    const diff = s.yes.mean - s.no.mean
    const same = Math.abs(diff) < 0.15
    const vars = { time: minutesWords(cut), a: one(s.yes.mean), b: one(s.no.mean) }
    const sentence =
      cut === 1
        ? same
          ? t('Your mood was about the same on days you studied at all and other days ({a} vs {b}).', vars)
          : t('On days you studied at all, your mood averaged {a} vs {b} on other days.', vars)
        : same
          ? t('Your mood was about the same on days you studied {time} or more and other days ({a} vs {b}).', vars)
          : t('On days you studied {time} or more, your mood averaged {a} vs {b} on other days.', vars)
    return {
      id: 'study-mood',
      title: t('Study and mood'),
      sentence,
      strength: strengthWords(r),
      r,
      n: pairs.length,
      chart: {
        kind: 'compare',
        a: { label: cut === 1 ? t('Studied') : t('{time}+ study', { time: minutesWords(cut) }), value: s.yes.mean, n: s.yes.n },
        b: { label: t('Other days'), value: s.no.mean, n: s.no.n },
        max: 5,
        format: 'mood',
      },
    }
  }
  return null
}

/** Marked with msg(): shown with t(). Monday first. */
const WEEKDAYS = [msg('Mondays'), msg('Tuesdays'), msg('Wednesdays'), msg('Thursdays'), msg('Fridays'), msg('Saturdays'), msg('Sundays')]

/**
 * Average spent on each day of the week, counting days with nothing spent as zero, from
 * the first spending day to yesterday (today isn't over yet). Needs three weeks.
 */
export function spendByWeekday(days: DayData[], money: (n: number) => string, today: string): Insight | null {
  const last = keyOf(addDays(dayOf(today), -1))
  const spent = days.filter((d) => (d.spend ?? 0) > 0 && d.date <= last).sort((a, b) => a.date.localeCompare(b.date))
  if (spent.length < MIN_DAYS) return null
  const first = spent[0].date
  const span = differenceInCalendarDays(dayOf(last), dayOf(first)) + 1
  if (span < 21) return null
  const byDate = new Map(days.map((d) => [d.date, d.spend ?? 0]))
  const sums = Array<number>(7).fill(0)
  const counts = Array<number>(7).fill(0)
  for (let d = dayOf(first); keyOf(d) <= last; d = addDays(d, 1)) {
    const wd = (d.getDay() + 6) % 7
    sums[wd] += byDate.get(keyOf(d)) ?? 0
    counts[wd]++
  }
  const values = sums.map((s, i) => (counts[i] ? s / counts[i] : null))
  const known = values.map((v, i) => [v, i] as const).filter((x): x is readonly [number, number] => x[0] !== null)
  const high = known.reduce((a, b) => (b[0] > a[0] ? b : a))
  const low = known.reduce((a, b) => (b[0] < a[0] ? b : a))
  if (high[0] <= 0) return null
  const sentence =
    high[0] - low[0] < Math.max(1, high[0] * 0.15)
      ? t('Your spending is fairly even through the week (about {amount} a day).', { amount: money(mean(known.map(([v]) => v))) })
      : t('You spend most on {high} (about {most}) and least on {low} ({least}).', { high: t(WEEKDAYS[high[1]]), most: money(high[0]), low: t(WEEKDAYS[low[1]]), least: money(low[0]) })
  return { id: 'spend-weekday', title: t('Spending through the week'), sentence, n: span, chart: { kind: 'weekdays', values, high: high[1], low: low[1] } }
}

export function spendVsMood(days: DayData[], money: (n: number) => string): Insight | null {
  if (!days.some((d) => (d.spend ?? 0) > 0)) return null
  const pairs = days.filter((d) => d.mood !== undefined).map((d) => [d.mood!, d.spend ?? 0] as [number, number])
  if (pairs.length < MIN_DAYS) return null
  const s = split(pairs, (m) => m >= 4)
  if (!enough(s)) return null
  const r = pearson(
    pairs.map(([x]) => x),
    pairs.map(([, y]) => y),
  )
  const close = Math.abs(s.yes.mean - s.no.mean) < Math.max(1, Math.max(s.yes.mean, s.no.mean) * 0.1)
  const vars = { a: money(s.yes.mean), b: money(s.no.mean) }
  const sentence = close
    ? t('You spend about the same on good days and harder ones ({a} vs {b}).', vars)
    : t('On good days (mood 4–5) you spent {a} on average, vs {b} on other days.', vars)
  return {
    id: 'spend-mood',
    title: t('Spending and mood'),
    sentence,
    strength: strengthWords(r),
    r,
    n: pairs.length,
    chart: { kind: 'compare', a: { label: t('Good days'), value: s.yes.mean, n: s.yes.n }, b: { label: t('Other days'), value: s.no.mean, n: s.no.n }, max: Math.max(s.yes.mean, s.no.mean) * 1.15 || 1, format: 'money' },
  }
}

/** Habits one day against recovery the next morning (recovery reflects the day before). */
export function habitsVsRecovery(days: DayData[]): Insight | null {
  const byDate = new Map(days.map((d) => [d.date, d]))
  const pairs: [number, number][] = []
  for (const d of days) {
    if (d.habits === undefined) continue
    const next = byDate.get(keyOf(addDays(dayOf(d.date), 1)))
    if (next?.recovery !== undefined) pairs.push([d.habits, next.recovery])
  }
  if (pairs.length < MIN_DAYS) return null
  const r = pearson(
    pairs.map(([x]) => x),
    pairs.map(([, y]) => y),
  )
  for (const cut of [1, 0.5]) {
    const s = split(pairs, (x) => x >= cut - 1e-9)
    if (!enough(s)) continue
    const diff = s.yes.mean - s.no.mean
    const same = Math.abs(diff) < 2
    const vars = { a: percent(s.yes.mean), b: percent(s.no.mean) }
    const sentence =
      cut === 1
        ? same
          ? t('Your recovery was about the same the morning after you finished all your habits ({a} vs {b}).', vars)
          : t('The morning after you finished all your habits, recovery averaged {a} vs {b}.', vars)
        : same
          ? t('Your recovery was about the same the morning after you did at least half your habits ({a} vs {b}).', vars)
          : t('The morning after you did at least half your habits, recovery averaged {a} vs {b}.', vars)
    return {
      id: 'habits-recovery',
      title: t('Habits and recovery'),
      sentence,
      strength: strengthWords(r),
      r,
      n: pairs.length,
      chart: { kind: 'compare', a: { label: cut === 1 ? t('All habits') : t('Half or more'), value: s.yes.mean, n: s.yes.n }, b: { label: t('Fewer'), value: s.no.mean, n: s.no.n }, max: 100, format: 'percent' },
    }
  }
  return null
}

export function allInsights(days: DayData[], money: (n: number) => string, today: string): Insight[] {
  return [sleepVsMood(days), studyVsMood(days), spendVsMood(days, money), spendByWeekday(days, money, today), habitsVsRecovery(days)].filter((x): x is Insight => !!x)
}

/* ---------- Putting the days together ---------- */

export interface InsightSources {
  journal: { date: string; mood?: number }[]
  /** Apple Health / typed-in days */
  healthDays: { date: string; sleepHours?: number }[]
  /** Whoop, by day */
  whoopDays: Record<string, { sleep?: number; recovery?: number }>
  study: { start: number; minutes: number }[]
  expenses: { date: string; amount: number; currency: string; excluded?: 0 | 1 }[]
  currency: string
  habits: { id: string; target: number; archived: 0 | 1; createdAt: number }[]
  habitLogs: { habitId: string; date: string; count: number }[]
}

/** One entry per day from `from` to `to` (inclusive), with whatever's known that day. */
export function buildDays(src: InsightSources, from: string, to: string): DayData[] {
  const days = new Map<string, DayData>()
  const at = (date: string) => {
    let d = days.get(date)
    if (!d) {
      d = { date }
      days.set(date, d)
    }
    return d
  }
  const inRange = (date: string) => date >= from && date <= to
  for (const j of src.journal) if (j.mood && inRange(j.date)) at(j.date).mood = j.mood
  for (const [date, w] of Object.entries(src.whoopDays)) {
    if (!inRange(date)) continue
    if (w.sleep !== undefined && w.sleep > 0) at(date).sleep = w.sleep
    if (w.recovery !== undefined) at(date).recovery = w.recovery
  }
  // Apple Health / typed-in sleep wins over Whoop's when both exist.
  for (const h of src.healthDays) if (h.sleepHours && inRange(h.date)) at(h.date).sleep = h.sleepHours
  for (const s of src.study) {
    const date = keyOf(new Date(s.start))
    if (inRange(date)) at(date).study = (at(date).study ?? 0) + s.minutes
  }
  for (const e of src.expenses) {
    if (e.excluded || e.amount <= 0 || e.currency !== src.currency || !inRange(e.date)) continue
    at(e.date).spend = (at(e.date).spend ?? 0) + e.amount
  }
  // Habit completion for days with at least one log (a day with none may just not be tracked).
  const habits = src.habits.filter((h) => !h.archived)
  if (habits.length) {
    const target = new Map(habits.map((h) => [h.id, Math.max(1, h.target)]))
    const created = new Map(habits.map((h) => [h.id, keyOf(new Date(h.createdAt))]))
    const logged = new Map<string, Map<string, number>>()
    for (const l of src.habitLogs) {
      if (!target.has(l.habitId) || !inRange(l.date)) continue
      const m = logged.get(l.date) ?? new Map<string, number>()
      m.set(l.habitId, l.count)
      logged.set(l.date, m)
    }
    for (const [date, m] of logged) {
      const active = habits.filter((h) => created.get(h.id)! <= date)
      if (!active.length) continue
      const done = active.filter((h) => (m.get(h.id) ?? 0) >= target.get(h.id)!).length
      at(date).habits = done / active.length
    }
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/** Adds the latest Whoop numbers to the day-by-day record (kept for a little over a year). */
export function mergeWhoop(
  days: Record<string, { sleep?: number; recovery?: number }>,
  latest: { sleep?: { hours: number; day: string | null }; recovery?: { score: number; day: string | null } },
): Record<string, { sleep?: number; recovery?: number }> | null {
  let changed = false
  const next = { ...days }
  if (latest.sleep?.day && latest.sleep.hours > 0 && next[latest.sleep.day]?.sleep !== latest.sleep.hours) {
    next[latest.sleep.day] = { ...next[latest.sleep.day], sleep: latest.sleep.hours }
    changed = true
  }
  if (latest.recovery?.day && next[latest.recovery.day]?.recovery !== latest.recovery.score) {
    next[latest.recovery.day] = { ...next[latest.recovery.day], recovery: latest.recovery.score }
    changed = true
  }
  if (!changed) return null
  const keys = Object.keys(next).sort()
  for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete next[k]
  return next
}
