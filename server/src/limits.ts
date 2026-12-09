/**
 * What AI may cost, and who may use how much of it. Counted in D1, where each check and
 * count is one statement, so two requests at the same moment can't both take the last one.
 *
 * Before each request, in order:
 * - the off switch (AI_PAUSED) and the monthly budget (AI_MONTHLY_BUDGET_USD) pause AI for everyone;
 * - each device may make a few requests a minute and an hour (AI_DEVICE_PER_MINUTE / _PER_HOUR);
 * - each user has a daily allowance (AI_DAILY_LIMIT, or AI_PLUS_DAILY_LIMIT with Plus).
 * The owner is exempt from all of these, but what they use still counts towards the month.
 *
 * The month's spending is worked out from what each answer actually used (its token counts
 * at the model's price). While a request runs, the most it could cost is set aside, so
 * many requests at once can't overshoot the budget either.
 */
import type { Tier } from './prompts'
import { HOUR, HttpError, MINUTE, numberVar, type Env } from './util'

export const MODELS = { fast: 'claude-haiku-5-5', smart: 'claude-sonnet-5-5', owner: 'claude-opus-5-5' } as const

/** The model for a feature: the owner always gets the strongest. */
export function modelFor(env: Env, tier: Tier): string {
  if (env.user?.owner) return MODELS.owner
  return tier === 'fast' ? MODELS.fast : MODELS.smart
}

/** US dollars per million tokens. Models not listed are priced high, to be safe. */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  // Where a declined request may be answered instead (server-side fallback).
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5 },
}
const UNKNOWN_PRICE = { input: 5, output: 25, cacheRead: 0.5 }
/** Haiku 5.5 costs five times as much for a prompt over 100K tokens. */
const HAIKU_LONG = { at: 100_000, times: 5 }

function priceOf(model: string, promptTokens: number) {
  const p = PRICES[model] ?? Object.entries(PRICES).find(([id]) => model.startsWith(`${id}-`))?.[1] ?? UNKNOWN_PRICE
  const times = model.startsWith(MODELS.fast) && promptTokens > HAIKU_LONG.at ? HAIKU_LONG.times : 1
  return { input: p.input * times, output: p.output * times, cacheRead: p.cacheRead * times }
}

/** Token counts as the API reports them (one attempt, or the whole answer). */
export interface Usage {
  input_tokens?: number | null
  output_tokens?: number | null
  cache_creation_input_tokens?: number | null
  cache_read_input_tokens?: number | null
  model?: string | null
  type?: string
  iterations?: Usage[] | null
}

/**
 * What an answer cost, in millionths of a dollar. When Claude declined and another model
 * answered (server-side fallback), each attempt is listed in `iterations` with its model:
 * those are added up. A dollar per million tokens is one millionth of a dollar per token.
 */
export function costOf(model: string, usage: Usage | null | undefined): number {
  if (!usage) return 0
  const parts = usage.iterations?.length ? usage.iterations : [usage]
  let micros = 0
  for (const u of parts) {
    const input = u.input_tokens ?? 0
    const write = u.cache_creation_input_tokens ?? 0
    const read = u.cache_read_input_tokens ?? 0
    const p = priceOf(u.model || model, input + write + read)
    micros += input * p.input + write * p.input * 1.25 + read * p.cacheRead + (u.output_tokens ?? 0) * p.output
  }
  return Math.ceil(micros)
}

/** The most a request could cost: its input (a rough count, generous for Arabic) and every output token it's allowed. */
export function worstCase(model: string, inputChars: number, images: number, maxTokens: number): number {
  const input = Math.ceil(inputChars / 2) + images * 3500
  const p = priceOf(model, input)
  return Math.ceil(input * p.input + maxTokens * p.output)
}

/* ---------- Settings ---------- */

export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10)
export const monthOf = (now: number) => new Date(now).toISOString().slice(0, 7)

export function dailyLimit(env: Env, plus: boolean): number {
  return Math.floor(plus ? numberVar(env.AI_PLUS_DAILY_LIMIT, 200) : numberVar(env.AI_DAILY_LIMIT, 30))
}

/** The month's budget in millionths of a dollar. */
export function monthlyBudget(env: Env): number {
  return Math.round(numberVar(env.AI_MONTHLY_BUDGET_USD, 50) * 1_000_000)
}

export const aiPaused = (env: Env) => /^(1|true|yes|on)$/i.test(String(env.AI_PAUSED ?? '').trim())

export async function hasPlus(env: Env, uid: string): Promise<boolean> {
  const row = await env.DB.prepare('SELECT plus FROM accounts WHERE uid = ?1').bind(uid).first<{ plus: number }>()
  return !!row?.plus
}

/** What a user has used today and may use, for the app. `limit` is null for the owner. */
export async function allowance(env: Env, uid: string, owner: boolean, now = Date.now()): Promise<{ used: number; limit: number | null; plus: boolean }> {
  const [row, plus] = await Promise.all([env.DB.prepare('SELECT used FROM ai_daily WHERE uid = ?1 AND day = ?2').bind(uid, dayOf(now)).first<{ used: number }>(), hasPlus(env, uid)])
  return { used: row?.used ?? 0, limit: owner ? null : dailyLimit(env, plus), plus }
}

/** Whether AI is paused for everyone (the off switch, or this month's budget is spent). */
export async function pausedNow(env: Env, now = Date.now()): Promise<boolean> {
  if (aiPaused(env)) return true
  const row = await env.DB.prepare('SELECT spent + reserved AS total FROM ai_spend WHERE month = ?1').bind(monthOf(now)).first<{ total: number }>()
  return (row?.total ?? 0) >= monthlyBudget(env)
}

/* ---------- Before and after each request ---------- */

/** What was taken for a request, given back or settled afterwards. */
export interface Ticket {
  uid: string
  day: string
  month: string
  reserved: number
  /** Whether a day's request was counted (to give back if Claude never answered). */
  counted: boolean
}

/** One more in a window, unless it already has `limit`: true when allowed. */
export async function bump(env: Env, key: string, slot: number, limit: number): Promise<boolean> {
  const row = await env.DB.prepare('INSERT INTO rate (key, slot, n) VALUES (?1, ?2, 1) ON CONFLICT (key, slot) DO UPDATE SET n = n + 1 WHERE n < ?3 RETURNING n')
    .bind(key, slot, limit)
    .first()
  return !!row
}

/**
 * Checks and takes what a request needs: a place in the device's rate, one of the day's
 * requests and `reserve` of the month's budget. Throws a coded HttpError when it can't.
 * `device` is left out for the server's own requests (the morning brief).
 */
export async function takeTicket(env: Env, opts: { device?: string; reserve: number; now?: number }): Promise<Ticket> {
  const user = env.user
  if (!user) throw new HttpError(401, 'Not signed in')
  const now = opts.now ?? Date.now()
  const t: Ticket = { uid: user.id, day: dayOf(now), month: monthOf(now), reserved: 0, counted: false }
  const owner = user.owner
  if (!owner && aiPaused(env)) throw new HttpError(503, 'AI is paused for now.', 'ai_paused')

  if (!owner && opts.device) {
    const minute = Math.floor(now / MINUTE) * MINUTE
    const hour = Math.floor(now / HOUR) * HOUR
    if (!(await bump(env, `m:device:${opts.device}`, minute, numberVar(env.AI_DEVICE_PER_MINUTE, 8)))) {
      throw new HttpError(429, 'Too many AI requests at once. Wait a minute and try again.', 'ai_rate')
    }
    if (!(await bump(env, `h:device:${opts.device}`, hour, numberVar(env.AI_DEVICE_PER_HOUR, 60)))) {
      throw new HttpError(429, 'Too many AI requests this hour. Try again later.', 'ai_rate')
    }
  }

  // The month first: a request turned away for the budget shouldn't use up one of the day's.
  const reserve = Math.max(0, Math.ceil(opts.reserve))
  if (owner) {
    await env.DB.prepare('INSERT INTO ai_spend (month, spent, reserved) VALUES (?1, 0, ?2) ON CONFLICT (month) DO UPDATE SET reserved = reserved + excluded.reserved')
      .bind(t.month, reserve)
      .run()
  } else {
    const row = await env.DB.prepare(
      `INSERT INTO ai_spend (month, spent, reserved) SELECT ?1, 0, ?2 WHERE ?2 <= ?3
       ON CONFLICT (month) DO UPDATE SET reserved = reserved + excluded.reserved WHERE spent + reserved + excluded.reserved <= ?3
       RETURNING spent`,
    )
      .bind(t.month, reserve, monthlyBudget(env))
      .first()
    if (!row) throw new HttpError(503, 'AI is paused for now. It’s back next month.', 'ai_budget')
  }
  t.reserved = reserve

  const limit = owner ? Number.MAX_SAFE_INTEGER : dailyLimit(env, await hasPlus(env, user.id))
  const used =
    limit > 0
      ? await env.DB.prepare('INSERT INTO ai_daily (uid, day, used) VALUES (?1, ?2, 1) ON CONFLICT (uid, day) DO UPDATE SET used = used + 1 WHERE used < ?3 RETURNING used')
          .bind(t.uid, t.day, limit)
          .first()
      : null
  if (!used) {
    await settle(env, t, 0)
    throw new HttpError(429, 'Today’s AI allowance is used up. It comes back tomorrow.', 'ai_allowance')
  }
  t.counted = true
  return t
}

/**
 * After a request: what it really cost goes on the month (instead of what was set aside).
 * `answered` false (Claude was never reached, or turned it down with an error) gives the
 * day's request back.
 */
export async function settle(env: Env, t: Ticket, cost: number, answered = true): Promise<void> {
  const statements = [
    env.DB.prepare('UPDATE ai_spend SET reserved = MAX(0, reserved - ?2), spent = spent + ?3 WHERE month = ?1').bind(t.month, t.reserved, Math.max(0, Math.ceil(cost))),
  ]
  if (!answered && t.counted) statements.push(env.DB.prepare('UPDATE ai_daily SET used = MAX(0, used - 1) WHERE uid = ?1 AND day = ?2').bind(t.uid, t.day))
  await env.DB.batch(statements)
  t.reserved = 0
  t.counted = false
}
