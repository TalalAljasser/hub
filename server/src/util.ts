import { b64uEncode } from './webpush'

export interface KVNamespace {
  get(key: string): Promise<string | null>
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}

/** The few D1 calls the server makes (Cloudflare's D1Database, without its type package). */
export interface D1Result<T = Record<string, unknown>> {
  results: T[]
  success: boolean
  meta: { changes: number; [k: string]: unknown }
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>
  run(): Promise<D1Result>
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement
  /** Runs the statements in one transaction. */
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>
}

export interface Env {
  HUB: KVNamespace
  /** Devices, reminders, AI counters and the morning brief (see migrations/). */
  DB: D1Database
  /** Dexie Cloud database the app syncs with. */
  DEXIE_URL: string
  /** Comma-separated origins allowed to call the API (the app's addresses). */
  ALLOWED_ORIGINS: string
  VAPID_PUBLIC_KEY: string
  VAPID_SUBJECT: string
  /** Secret: VAPID private key as JWK JSON. */
  VAPID_PRIVATE_JWK: string
  /** Secret: SHA-256 (hex) of the owner's Dexie Cloud user id. The owner has no AI limits, gets the strongest model and every connection. */
  OWNER_SUB_SHA256?: string
  /** Secret (optional): SHA-256 (hex) of testers' Dexie Cloud user ids, comma-separated. They can use connections that aren't public yet. */
  TESTER_SUBS_SHA256?: string
  /** Connections open to everyone, comma-separated: gmail, outlook, gcal, whoop, bank. The rest are for the owner and testers. */
  PUBLIC_PROVIDERS?: string
  /** '1' pauses AI for everyone but the owner (the off switch). */
  AI_PAUSED?: string
  /** AI requests one device may make in a minute and in an hour (defaults 8 and 60). */
  AI_DEVICE_PER_MINUTE?: string
  AI_DEVICE_PER_HOUR?: string
  /** Secrets: a Dexie Cloud client (from dexie-cloud.key) that may delete users, for Delete account. */
  DEXIE_CLIENT_ID?: string
  DEXIE_CLIENT_SECRET?: string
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
  /** Secret: the owner's Claude API key (everyone else adds their own). */
  ANTHROPIC_API_KEY?: string
  /** Secret: 32 random bytes (base64url) that users' own Claude API keys are encrypted with (aikeys.ts). */
  AI_KEY_SECRET?: string
  /** '1' only for local testing: lets a fake push service on localhost receive pushes. */
  ALLOW_LOCAL_PUSH?: string
  /** Set on a signed-in request's copy of Env (users.ts): who is calling. HUB is then that user's part of the store. */
  user?: User
}

export interface User {
  /** SHA-256 (hex) of their Dexie Cloud user id. */
  id: string
  /** The owner (OWNER_SUB_SHA256): no AI limits. */
  owner: boolean
  /** The owner or a tester: connections that aren't public yet. */
  tester: boolean
  /** The whole store, for the few keys everyone shares (sign-in states, the secret-link index). */
  root: KVNamespace
}

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR
const MAX_BODY = 512 * 1024

export class HttpError extends Error {
  status: number
  /** A fixed code the app can turn into its own (translated) message, e.g. 'ai_no_key'. */
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    if (code) this.code = code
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

/** Arabic-Indic and Persian digits (and Arabic separators) to plain ones, as src/lib/digits.ts does in the app. */
export function normalizeDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',')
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

/** A var read as a number ≥ 0, else `fallback`. String(): a number in wrangler.toml's [vars] arrives as a number. */
export function numberVar(v: unknown, fallback: number): number {
  const raw = String(v ?? '').trim()
  const n = Number(raw)
  return raw && Number.isFinite(n) && n >= 0 ? n : fallback
}

/** A comma- or space-separated var as a list, trimmed and lower-cased. */
export function listVar(v: unknown): string[] {
  return String(v ?? '')
    .split(/[\s,]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

export async function getJson<T>(env: Env, key: string): Promise<T | null> {
  const raw = await env.HUB.get(key)
  return raw ? (JSON.parse(raw) as T) : null
}

export function putJson(env: Env, key: string, value: unknown, options?: { expirationTtl?: number }): Promise<void> {
  return env.HUB.put(key, JSON.stringify(value), options)
}
