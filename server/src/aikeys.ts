/**
 * Each user's own Claude API key. Hub's AI runs on the user's own Anthropic account: they
 * add a key in Settings, Anthropic is asked whether it works, and it's kept in D1 encrypted
 * (AES-GCM with the secret AI_KEY_SECRET, sealed to the user, so it can't be moved to
 * another account). It's only used for that user's own requests, the morning brief
 * included, and never sent back: the app sees its last four characters. The owner uses
 * the server's key (ANTHROPIC_API_KEY) instead.
 *
 * GET /ai/key → { key: 'server' | 'own' | null, hint? }
 * PUT /ai/key { key } → { key: 'own', hint }
 * DELETE /ai/key → { key: 'server' | null }
 */
import Anthropic from '@anthropic-ai/sdk'
import { bump } from './limits'
import { HOUR, HttpError, json, type Env } from './util'
import { b64uDecode, b64uEncode } from './webpush'

const KEY_SHAPE = /^sk-ant-[A-Za-z0-9_-]{20,400}$/
/** Keys one user may try in an hour (each is checked with Anthropic). */
const TRIES_PER_HOUR = 10

export type KeySource = 'server' | 'own'

/** Whether users can add their own keys here (AI_KEY_SECRET is set). */
export function ownKeysOn(env: Env): boolean {
  return secretBytes(env).length === 32
}

/** The key the signed-in user's AI requests use, or null when they have none. */
export async function keyFor(env: Env): Promise<{ apiKey: string; source: KeySource } | null> {
  const user = env.user
  if (!user) return null
  if (user.owner && env.ANTHROPIC_API_KEY) return { apiKey: env.ANTHROPIC_API_KEY, source: 'server' }
  const row = await env.DB.prepare('SELECT sealed FROM ai_keys WHERE uid = ?1').bind(user.id).first<{ sealed: string }>()
  if (!row || !ownKeysOn(env)) return null
  try {
    return { apiKey: await open(env, user.id, row.sealed), source: 'own' }
  } catch {
    // Sealed with a secret that has since changed: the user adds their key again.
    console.warn('ai key: couldn’t be opened')
    return null
  }
}

/** GET /ai/key: which key this user's AI uses. */
export async function keyStatus(env: Env): Promise<{ key: KeySource | null; hint?: string }> {
  const user = env.user!
  if (user.owner && env.ANTHROPIC_API_KEY) return { key: 'server' }
  const row = await env.DB.prepare('SELECT hint FROM ai_keys WHERE uid = ?1').bind(user.id).first<{ hint: string }>()
  return row && ownKeysOn(env) ? { key: 'own', hint: row.hint } : { key: null }
}

/** PUT /ai/key and DELETE /ai/key. Errors come back as { error: <code>, message } for the app to word. */
export async function keyRoute(req: Request, env: Env, body: () => Promise<Record<string, unknown>>): Promise<Response> {
  try {
    if (req.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM ai_keys WHERE uid = ?1').bind(env.user!.id).run()
      return json(await keyStatus(env))
    }
    return await putKey(env, await body())
  } catch (e) {
    if (e instanceof HttpError && e.code) return json({ error: e.code, message: e.message }, e.status)
    throw e
  }
}

async function putKey(env: Env, body: Record<string, unknown>): Promise<Response> {
  const uid = env.user!.id
  const key = typeof body.key === 'string' ? body.key.trim() : ''
  if (!KEY_SHAPE.test(key)) throw new HttpError(400, 'That doesn’t look like a Claude API key. It starts with sk-ant-.', 'ai_key_shape')
  if (!ownKeysOn(env)) throw new HttpError(503, 'AI isn’t set up on the Hub server.', 'ai_not_configured')
  const now = Date.now()
  if (!(await bump(env, `h:aikey:${uid}`, Math.floor(now / HOUR) * HOUR, TRIES_PER_HOUR))) {
    throw new HttpError(429, 'That’s a lot of tries. Wait a while and try again.', 'ai_rate')
  }
  await check(key)
  const hint = key.slice(-4)
  await env.DB.prepare(
    `INSERT INTO ai_keys (uid, sealed, hint, updated_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (uid) DO UPDATE SET sealed = excluded.sealed, hint = excluded.hint, updated_at = excluded.updated_at`,
  )
    .bind(uid, await seal(env, uid, key), hint, now)
    .run()
  return json({ key: 'own', hint })
}

/** Asks Anthropic whether the key works (listing models is free). */
async function check(apiKey: string): Promise<void> {
  try {
    await new Anthropic({ apiKey, maxRetries: 1 }).models.list({ limit: 1 })
  } catch (e) {
    // APIConnectionError is a subclass of APIError, so it has to be checked first.
    if (e instanceof Anthropic.APIConnectionError) throw new HttpError(502, 'Couldn’t reach Claude. Try again.', 'ai_unreachable')
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      throw new HttpError(400, 'Anthropic didn’t accept that key.', 'ai_key_refused')
    }
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, 'Claude is busy. Try again in a minute.', 'ai_busy')
    if (e instanceof Anthropic.APIError) {
      console.warn('ai key: check failed', e.status)
      throw new HttpError(502, 'Claude is having trouble right now. Try again in a moment.', 'ai_failed')
    }
    throw e
  }
}

/* ---------- Sealing ---------- */

const enc = new TextEncoder()

function secretBytes(env: Env): Uint8Array<ArrayBuffer> {
  try {
    return b64uDecode((env.AI_KEY_SECRET ?? '').trim())
  } catch {
    return new Uint8Array(0)
  }
}

function aesKey(env: Env): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', secretBytes(env), 'AES-GCM', false, ['encrypt', 'decrypt'])
}

/** "v1.<iv>.<ciphertext>", sealed to the user (their id is the additional data). */
export async function seal(env: Env, uid: string, key: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(uid) }, await aesKey(env), enc.encode(key))
  return `v1.${b64uEncode(iv)}.${b64uEncode(new Uint8Array(box))}`
}

export async function open(env: Env, uid: string, sealed: string): Promise<string> {
  const [v, iv, box] = sealed.split('.')
  if (v !== 'v1' || !iv || !box) throw new Error('Unknown sealed key')
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64uDecode(iv), additionalData: enc.encode(uid) }, await aesKey(env), b64uDecode(box))
  return new TextDecoder().decode(plain)
}
