/**
 * Apple Health through an iPhone Shortcut: a daily Personal Automation posts the day's
 * numbers (steps, active energy, weight, resting heart rate, sleep) to a secret link,
 * /apple-health?key=<token>. The server keeps them until the app saves them to Health.
 * The key is in the query (not the path) so it never shows in the request log.
 */
import { rememberLink } from './users'
import { HttpError, getJson, json, normalizeDigits, putJson, randomToken, readBody, sameHex, sha256hex, type Env } from './util'

export interface HealthEntry {
  id: string
  /** yyyy-MM-dd as sent; null = the app files it under the day it arrived */
  date: string | null
  steps?: number
  activeKcal?: number
  weightKg?: number
  restingHr?: number
  sleepHours?: number
  /** When it arrived, ms */
  at: number
}

type Field = 'steps' | 'activeKcal' | 'weightKg' | 'restingHr' | 'sleepHours'

const LINK = 'health-link'
const QUEUE = 'health-days'
export const MAX_QUEUE = 90
export const MAX_BODY = 16_000
const DAY = 86_400_000

/** Allowed range, how to combine a list of samples, and names a Shortcut might use. */
const SPEC: Record<Field, { min: number; max: number; whole: boolean; combine: 'sum' | 'last' | 'mean'; names: string[]; label: string; dotThousands?: boolean }> = {
  steps: { min: 0, max: 200_000, whole: true, combine: 'sum', names: ['steps', 'stepcount', 'step'], label: 'steps', dotThousands: true },
  activeKcal: { min: 0, max: 20_000, whole: true, combine: 'sum', names: ['activekcal', 'activeenergy', 'active', 'kcal', 'calories'], label: 'active energy' },
  weightKg: { min: 20, max: 400, whole: false, combine: 'last', names: ['weightkg', 'weight', 'bodymass'], label: 'weight' },
  restingHr: { min: 20, max: 250, whole: true, combine: 'mean', names: ['restinghr', 'restingheartrate', 'rhr', 'resting'], label: 'resting heart rate' },
  sleepHours: { min: 0, max: 24, whole: false, combine: 'sum', names: ['sleephours', 'sleep', 'asleep'], label: 'sleep' },
}

export const FIELDS = Object.keys(SPEC) as Field[]

/**
 * A number from what a Shortcut sends: 8234, "8,234 steps", "1 234", "72,5 kg", "1.234,5".
 * With `dotThousands` (steps, never fractional) "8.234" is 8234 too. Pounds ("165 lb")
 * become kg. null = blank; NaN = not a number.
 */
export function readNumber(v: unknown, dotThousands = false): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN
  if (typeof v !== 'string') return NaN
  const t = normalizeDigits(v).trim()
  if (!t) return null
  const lb = /\b(lb|lbs|pounds?)\b/i.test(t)
  const m = /-?\d[\d\s.,'’  ]*/.exec(t)
  if (!m) return NaN
  let s = m[0].replace(/[\s.,'’  ]+$/, '')
  const dots = (s.match(/\./g) ?? []).length
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '')
  else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) && (dotThousands || dots > 1 || s.includes(','))) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^-?\d{1,3}([\s'’  ]\d{3})+([.,]\d+)?$/.test(s)) s = s.replace(/[\s'’  ]/g, '').replace(',', '.')
  else s = s.replace(',', '.')
  const n = Number(s)
  if (!Number.isFinite(n)) return NaN
  return lb ? n * 0.45359237 : n
}

/**
 * Hours of sleep from 7.5, "7.5", "7:32", "7:32:10", "7 h 32 m", "7 hr 32 min",
 * "7 hours, 32 minutes" or "452 min". null = blank; NaN = not understood.
 */
export function readHours(v: unknown): number | null {
  if (typeof v !== 'string') return readNumber(v)
  const t = normalizeDigits(v).trim().toLowerCase()
  if (!t) return null
  const clock = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t)
  if (clock) return Number(clock[1]) + Number(clock[2]) / 60 + Number(clock[3] ?? 0) / 3600
  // In Arabic too: "٧ س ٣٢ د", "7 ساعات و32 دقيقة".
  const h = /(\d+(?:[.,]\d+)?)\s*(?:(?:h|hr|hrs|hour|hours)\b|(?:ساعات|ساعة|ساعه|س)(?![\u0621-\u064a]))/.exec(t)
  const mins = /(\d+(?:[.,]\d+)?)\s*(?:(?:m|min|mins|minute|minutes)\b|(?:دقائق|دقيقة|دقيقه|د)(?![\u0621-\u064a]))/.exec(t)
  if (h || mins) {
    const n = (x: RegExpExecArray | null) => (x ? Number(x[1].replace(',', '.')) : 0)
    // Arabic says one and two hours without a number: "ساعة و٣٠ دقيقة", "ساعتان و١٥ دقيقة".
    const word = h ? 0 : /ساعت(?:ان|ين)/.test(t) ? 2 : /ساع[ةه]/.test(t) ? 1 : /hour/.test(t) ? NaN : 0
    return n(h) + word + n(mins) / 60
  }
  return readNumber(t)
}

const norm = (k: string) => k.toLowerCase().replace(/[^a-z]/g, '')

function readField(f: Field, raw: unknown): number | undefined {
  const spec = SPEC[f]
  const one = (x: unknown) => (f === 'sleepHours' ? readHours(x) : readNumber(x, spec.dotThousands))
  let n: number | null
  if (Array.isArray(raw)) {
    const xs = raw.slice(0, 500).map(one).filter((x): x is number => x !== null)
    if (xs.some((x) => Number.isNaN(x))) n = NaN
    else if (!xs.length) n = null
    else n = spec.combine === 'sum' ? xs.reduce((a, b) => a + b, 0) : spec.combine === 'last' ? xs[xs.length - 1] : xs.reduce((a, b) => a + b, 0) / xs.length
  } else n = one(raw)
  if (n === null) return undefined
  if (Number.isNaN(n)) throw new HttpError(400, `Couldn’t read ${spec.label} as a number.`)
  if (n < spec.min || n > spec.max) throw new HttpError(400, `${spec.label[0].toUpperCase()}${spec.label.slice(1)} should be between ${spec.min} and ${spec.max}.`)
  return spec.whole ? Math.round(n) : Math.round(n * 100) / 100
}

/** yyyy-MM-dd (or the start of an ISO time) within the last 400 days and not past tomorrow; null when missing. */
export function readDate(v: unknown, now: number): string | null {
  if (v === null || v === undefined || v === '') return null
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(normalizeDigits(v).trim()) : null
  if (!m) throw new HttpError(400, 'date should look like 2026-12-09.')
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const d = new Date(t)
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) throw new HttpError(400, 'That date doesn’t exist.')
  if (t < now - 400 * DAY || t > now + 2 * DAY) throw new HttpError(400, 'date is too far from today.')
  return `${m[1]}-${m[2]}-${m[3]}`
}

/** Checks and reads one post. Throws HttpError(400) with a message the Shortcut shows. */
export function readHealthPost(fields: Record<string, unknown>, now: number, id: string): HealthEntry {
  const byName = new Map(Object.entries(fields).map(([k, v]) => [norm(k), v]))
  const entry: HealthEntry = { id, date: readDate(byName.get('date') ?? byName.get('day'), now), at: now }
  for (const f of FIELDS) {
    const name = SPEC[f].names.find((n) => byName.has(n))
    if (!name) continue
    const n = readField(f, byName.get(name))
    if (n !== undefined) entry[f] = n
  }
  if (!FIELDS.some((f) => entry[f] !== undefined)) {
    throw new HttpError(400, 'Nothing to log. Send at least one of steps, activeKcal, weightKg, restingHr or sleepHours.')
  }
  return entry
}

/**
 * Adds an entry to the waiting list. A second post for the same date is merged into the
 * first (newer numbers win) under a new id, so an app that's picking up the old one
 * doesn't lose the new numbers. Keeps the newest MAX_QUEUE.
 */
export function addToQueue(queue: HealthEntry[], entry: HealthEntry): HealthEntry[] {
  const same = entry.date ? queue.find((q) => q.date === entry.date) : undefined
  const rest = same ? queue.filter((q) => q !== same) : queue
  const merged = same ? { ...same, ...entry } : entry
  return [...rest, merged].sort((a, b) => a.at - b.at).slice(-MAX_QUEUE)
}

function paramsOf(q: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {}
  q.forEach((v, k) => (out[k] = v))
  return out
}

/** Text the Shortcut shows when it runs. */
export function summary(e: HealthEntry): string {
  const parts: string[] = []
  if (e.steps !== undefined) parts.push(`${e.steps.toLocaleString('en-GB')} steps`)
  if (e.activeKcal !== undefined) parts.push(`${e.activeKcal} kcal active`)
  if (e.weightKg !== undefined) parts.push(`${e.weightKg} kg`)
  if (e.restingHr !== undefined) parts.push(`resting HR ${e.restingHr}`)
  if (e.sleepHours !== undefined) parts.push(`${e.sleepHours} h sleep`)
  return `Saved in Hub${e.date ? ` for ${e.date}` : ''}: ${parts.join(', ')}`
}

export async function newHealthLink(env: Env, origin: string): Promise<Response> {
  const token = randomToken(24)
  const hash = await sha256hex(token)
  await rememberLink(env, 'health', LINK, hash)
  await putJson(env, LINK, { hash, createdAt: Date.now() })
  return json({ url: `${origin}/apple-health?key=${token}` })
}

export async function healthLinkStatus(env: Env): Promise<Response> {
  const saved = await getJson<{ createdAt: number }>(env, LINK)
  return json({ exists: !!saved, createdAt: saved?.createdAt ?? null })
}

export async function deleteHealthLink(env: Env): Promise<Response> {
  await rememberLink(env, 'health', LINK, null)
  await env.HUB.delete(LINK)
  return json({ ok: true })
}

/** POST /apple-health?key=… with JSON {date?, steps?, activeKcal?, weightKg?, restingHr?, sleepHours?}, a form, or query fields. */
export async function healthPost(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url)
  const token = url.searchParams.get('key') ?? ''
  const saved = await getJson<{ hash: string }>(env, LINK)
  if (!token || !saved || !sameHex(saved.hash, await sha256hex(token))) {
    throw new HttpError(401, 'This Hub Apple Health link is no longer valid. Copy a new one from Hub → Health → Body.')
  }
  const query = paramsOf(url.searchParams)
  delete query.key
  let fields: Record<string, unknown> = query
  if (req.method === 'POST') {
    const raw = await readBody(req, MAX_BODY)
    const type = req.headers.get('Content-Type') ?? ''
    if (type.includes('json') || raw.trim().startsWith('{')) {
      let body: unknown
      try {
        body = JSON.parse(raw)
      } catch {
        throw new HttpError(400, 'Expected JSON')
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Expected a JSON object')
      fields = { ...fields, ...(body as Record<string, unknown>) }
    } else if (type.includes('form')) {
      fields = { ...fields, ...paramsOf(new URLSearchParams(raw)) }
    }
  }
  const entry = readHealthPost(fields, Date.now(), randomToken(9))
  const queue = (await getJson<HealthEntry[]>(env, QUEUE)) ?? []
  await putJson(env, QUEUE, addToQueue(queue, entry))
  return new Response(summary(entry), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}

export async function getHealthDays(env: Env): Promise<Response> {
  return json((await getJson<HealthEntry[]>(env, QUEUE)) ?? [])
}

/** The app saved these; remove them. */
export async function ackHealthDays(env: Env, body: Record<string, unknown>): Promise<Response> {
  const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string').slice(0, 500) : []
  const queue = (await getJson<HealthEntry[]>(env, QUEUE)) ?? []
  const left = queue.filter((p) => !ids.includes(p.id))
  if (left.length !== queue.length) await putJson(env, QUEUE, left)
  return json({ ok: true, left: left.length })
}
