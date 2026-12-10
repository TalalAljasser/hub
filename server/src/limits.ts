/**
 * Who pays for AI, and how fast it may be asked. Everyone's AI runs on their own Claude API
 * key (aikeys.ts), so it's theirs to pay for; the owner's runs on the server's key.
 *
 * Before each request:
 * - the off switch (AI_PAUSED) pauses AI for everyone but the owner;
 * - each device may make a few requests a minute and an hour (AI_DEVICE_PER_MINUTE / _PER_HOUR),
 *   so a runaway loop can't run up anyone's bill.
 * Requests on the server's key are counted towards the month in D1 (ai_spend), worked out
 * from what each answer actually used at the model's price, for the owner to look at.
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

export const aiPaused = (env: Env) => /^(1|true|yes|on)$/i.test(String(env.AI_PAUSED ?? '').trim())

/* ---------- Before and after each request ---------- */

/** What was set aside for a request on the server's key, settled afterwards. */
export interface Ticket {
  month: string
  /** Millionths of a dollar set aside for a request on the server's key; 0 for the user's own. */
  reserved: number
  /** Whether it goes on the month (requests on the server's key). */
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
 * Checks a request may go ahead (the off switch, the device's rate) and, on the server's key,
 * sets `reserve` aside on the month. Throws a coded HttpError when it can't go ahead.
 * `device` is left out for the server's own requests (the morning brief).
 */
export async function takeTicket(env: Env, opts: { device?: string; serverKey: boolean; reserve: number; now?: number }): Promise<Ticket> {
  const user = env.user
  if (!user) throw new HttpError(401, 'Not signed in')
  const now = opts.now ?? Date.now()
  if (!user.owner && aiPaused(env)) throw new HttpError(503, 'AI is paused for now.', 'ai_paused')

  if (!user.owner && opts.device) {
    const minute = Math.floor(now / MINUTE) * MINUTE
    const hour = Math.floor(now / HOUR) * HOUR
    if (!(await bump(env, `m:device:${opts.device}`, minute, numberVar(env.AI_DEVICE_PER_MINUTE, 8)))) {
      throw new HttpError(429, 'Too many AI requests at once. Wait a minute and try again.', 'ai_rate')
    }
    if (!(await bump(env, `h:device:${opts.device}`, hour, numberVar(env.AI_DEVICE_PER_HOUR, 60)))) {
      throw new HttpError(429, 'Too many AI requests this hour. Try again later.', 'ai_rate')
    }
  }

  const t: Ticket = { month: monthOf(now), reserved: 0, counted: opts.serverKey }
  if (!t.counted) return t
  t.reserved = Math.max(0, Math.ceil(opts.reserve))
  await env.DB.prepare('INSERT INTO ai_spend (month, spent, reserved) VALUES (?1, 0, ?2) ON CONFLICT (month) DO UPDATE SET reserved = reserved + excluded.reserved')
    .bind(t.month, t.reserved)
    .run()
  return t
}

/** After a request on the server's key: what it really cost goes on the month (instead of what was set aside). */
export async function settle(env: Env, t: Ticket, cost: number): Promise<void> {
  if (!t.counted) return
  await env.DB.prepare('UPDATE ai_spend SET reserved = MAX(0, reserved - ?2), spent = spent + ?3 WHERE month = ?1').bind(t.month, t.reserved, Math.max(0, Math.ceil(cost))).run()
  t.reserved = 0
  t.counted = false
}
