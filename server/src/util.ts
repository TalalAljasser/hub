import { b64uEncode } from './webpush'

export interface KVNamespace {
  get(key: string): Promise<string | null>
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}

export interface Env {
  HUB: KVNamespace
  /** Dexie Cloud database the app syncs with. */
  DEXIE_URL: string
  /** Comma-separated origins allowed to call the API (the app's addresses). */
  ALLOWED_ORIGINS: string
  VAPID_PUBLIC_KEY: string
  VAPID_SUBJECT: string
  /** Secret: VAPID private key as JWK JSON. */
  VAPID_PRIVATE_JWK: string
  /** Secret: SHA-256 (hex) of the Dexie Cloud user id that owns this Hub. */
  OWNER_SUB_SHA256: string
  /** Secret (optional): SHA-256 (hex) of more Dexie Cloud user ids allowed in, comma-separated. Empty: only the owner. */
  ALLOWED_SUBS_SHA256?: string
  /** AI requests a day for each user other than the owner (default 40). */
  AI_DAILY_LIMIT?: string
  /** Where the app lives (Whoop sends you back here after connecting). */
  APP_URL: string
  /** Secrets from the Whoop developer app; Whoop stays off until both are set. */
  WHOOP_CLIENT_ID?: string
  WHOOP_CLIENT_SECRET?: string
  /** Secrets from the Enable Banking application (bank link); off until both are set. */
  EB_APP_ID?: string
  /** The application's private key (.pem). */
  EB_PRIVATE_KEY?: string
  /** Gmail: secrets from the Google Cloud OAuth client; off until both are set. */
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  /** School Outlook: the Microsoft Entra app registration (tenant id is a var). */
  MS_CLIENT_ID?: string
  MS_CLIENT_SECRET?: string
  MS_TENANT_ID?: string
  /** Secret: Claude API key for AI email drafting. */
  ANTHROPIC_API_KEY?: string
  /** '1' only for local testing: lets a fake push service on localhost receive pushes. */
  ALLOW_LOCAL_PUSH?: string
  /** Set on a signed-in request's copy of Env (users.ts): who is calling. HUB is then that user's part of the store. */
  user?: User
}

export interface User {
  /** SHA-256 (hex) of their Dexie Cloud user id. */
  id: string
  owner: boolean
  /** The whole store, for the few keys everyone shares (sign-in states, secret-link index, the user list, devices). */
  root: KVNamespace
}

export const MINUTE = 60_000
const MAX_BODY = 512 * 1024

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

export async function readBody(req: Request, max = MAX_BODY): Promise<string> {
  const text = await req.text()
  if (text.length > max) throw new HttpError(413, 'Too large')
  return text
}

export function parseJson(text: string): Record<string, unknown> {
  try {
    const v = JSON.parse(text || '{}')
    if (v && typeof v === 'object') return v as Record<string, unknown>
  } catch {
    /* fall through */
  }
  throw new HttpError(400, 'Expected JSON')
}

export async function sha256hex(s: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function randomToken(bytes = 32): string {
  return b64uEncode(crypto.getRandomValues(new Uint8Array(bytes)))
}

/** Constant-time comparison of two hex strings. */
export function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export function allowedOrigins(env: Env): string[] {
  return env.ALLOWED_ORIGINS.split(',').map((s) => s.trim())
}

export async function getJson<T>(env: Env, key: string): Promise<T | null> {
  const raw = await env.HUB.get(key)
  return raw ? (JSON.parse(raw) as T) : null
}

export function putJson(env: Env, key: string, value: unknown, options?: { expirationTtl?: number }): Promise<void> {
  return env.HUB.put(key, JSON.stringify(value), options)
}
