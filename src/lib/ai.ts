import { format } from 'date-fns'
import { SYNC_URL } from '../db'
import { LANG, LOCALE, t, type Lang } from '../i18n'
import { ApiError, PUSH_URL, serverApi } from './push'

/**
 * Claude for every AI feature (morning brief, Ask Hub, brain dump, receipts…), through
 * the Hub server's POST /ai/run. The app names the feature and sends its data; the
 * instructions, the model and the limits are the server's (server/src/prompts.ts), and
 * answers come in the app's language. Needs the Hub server and sync sign-in, like email,
 * and runs on the user's own Claude API key (saveAiKey), kept encrypted on the server.
 */

/** The features the server knows (server/src/prompts.ts). */
export type AiFeature =
  | 'brief'
  | 'ask'
  | 'plan'
  | 'snap-events'
  | 'snap-receipt'
  | 'dump'
  | 'review'
  | 'triage'
  | 'insight'
  | 'coach'
  | 'meal'
  | 'steps'
  | 'money-report'
  | 'categories'
  | 'revision'

export interface AiImage {
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
  /** base64, no data: prefix */
  data: string
}

export interface AiRequest {
  feature: AiFeature
  /** The feature's data (the server says which fields each takes, and how much). */
  data: Record<string, unknown>
  images?: AiImage[]
}

/** This build can talk to the Hub server (whether it has a Claude key shows on first use). */
export const AI_CONFIGURED = !!(PUSH_URL && SYNC_URL)

/** The language AI answers in: the app's. */
export function appLanguage(): Lang {
  return LANG
}

/** What every AI request says about itself: the request format, and the app's language and locale. */
export function aiContext(): { v: 2; lang: Lang; locale: string } {
  return { v: 2, lang: appLanguage(), locale: LOCALE }
}

/** A plain-text answer. Throws an AiError with a message fit to show. */
export async function aiText(req: AiRequest): Promise<string> {
  const res = await call<{ text: string }>(req)
  return res.text
}

/** A JSON answer, in the shape the server's schema for the feature gives. Throws an AiError with a message fit to show. */
export async function aiJson<T>(req: AiRequest): Promise<T> {
  const res = await call<{ data: T }>(req)
  return res.data
}

async function call<T>(req: AiRequest): Promise<T> {
  try {
    return await serverApi<T>('/ai/run', 'POST', { ...aiContext(), ...req })
  } catch (e) {
    throw friendlyAiError(e)
  }
}

/** An AI request that didn't work, with a message fit to show and the server's code (e.g. 'ai_no_key'). */
export class AiError extends Error {
  status: number
  code: string
  constructor(message: string, status: number, code: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/**
 * What the server's codes mean, in the app's words. For requests the app sends with v: 2,
 * the server answers { error: <code> } (push.ts keeps it as the error's message).
 */
export function aiCodeText(code: string, status = 0): string | null {
  switch (code) {
    case 'ai_no_key':
      return t('AI runs on your own Claude account. Add your Claude API key to use it.')
    case 'ai_key_shape':
      return t('That doesn’t look like a Claude API key. It starts with sk-ant-.')
    case 'ai_key_refused':
      return t('Anthropic didn’t accept that key. Check it’s copied in full and hasn’t been turned off.')
    case 'ai_key_credit':
      return t('Your Anthropic account is out of credit. Add some in the Claude Console, then try again.')
    case 'ai_paused':
      return t('AI is paused for now. Try again later.')
    case 'ai_rate':
      return t('That’s a lot of AI requests at once. Wait a minute and try again.')
    case 'ai_busy':
      return t('Claude is busy. Try again in a minute.')
    case 'ai_too_big':
      return t('That’s too much for AI in one go. Try something shorter.')
    case 'update_required':
    case 'ai_unknown_feature':
    case 'ai_bad_request':
      return t('Update Hub to keep using this.')
    case 'ai_refused':
      return t('Claude wouldn’t do that one.')
    case 'ai_too_long':
      return t('That came out too long. Try asking for less.')
    case 'ai_bad_answer':
      return t('Claude’s answer came back garbled. Try again.')
    case 'ai_not_configured':
      return t('AI isn’t available on the Hub server right now.')
    case 'ai_unreachable':
    case 'ai_failed':
      return t('Claude is having trouble right now. Try again in a moment.')
  }
  if (status === 413) return t('That’s too much for AI in one go. Try something shorter.')
  if (status === 426) return t('Update Hub to keep using this.')
  return null
}

/**
 * Turns what an AI request threw into an AiError with a friendly message (or leaves it, when
 * it isn't about AI). The server's codes are worded here, in the app's language; a code this
 * version doesn't know yet gets a plain "something went wrong" rather than the code itself.
 */
export function friendlyAiError(e: unknown): unknown {
  if (!(e instanceof ApiError)) return e
  const code = /^[a-z_]+$/.test(e.message) ? e.message : ''
  const text = aiCodeText(code, e.status) ?? (code ? t('Something went wrong. Try again.') : null)
  return text ? new AiError(text, e.status, code || String(e.status)) : e
}

/** Saves the user's own Claude API key on the server (checked with Anthropic first). Returns its last four characters. */
export async function saveAiKey(key: string): Promise<string> {
  try {
    const res = await serverApi<{ key: 'own'; hint: string }>('/ai/key', 'PUT', { key: key.trim() })
    return res.hint
  } catch (e) {
    throw friendlyAiError(e)
  }
}

/** Removes the user's own Claude API key from the server. */
export async function removeAiKey(): Promise<void> {
  try {
    await serverApi('/ai/key', 'DELETE')
  } catch (e) {
    throw friendlyAiError(e)
  }
}

/** Where people make a Claude API key (the Claude Console). */
export const AI_KEY_URL = 'https://platform.claude.com/settings/keys'

/** Whether the Hub server does AI (no sign-in needed to ask; whether this account has a key is in its status). */
export async function aiAvailable(): Promise<boolean> {
  if (!AI_CONFIGURED || !navigator.onLine) return false
  try {
    const res = await fetch(`${PUSH_URL}/status`)
    return !!((await res.json()) as { ai?: boolean }).ai
  } catch {
    return false
  }
}

/** A photo, shrunk so its longest side is at most `maxSide`, as JPEG for Claude. */
export async function imageForAi(file: Blob, maxSide = 1568): Promise<AiImage> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')!
  // JPEG has no transparency and would turn it black: paint it white.
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error(t('Couldn’t read that picture.')))), 'image/jpeg', 0.85))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { mediaType: 'image/jpeg', data: btoa(bin) }
}

/** "Wednesday 9 December 2026, 08:15 (Europe/London)" for AI data (always English: the server reads it). */
export function nowForAi(now = new Date()): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  return `${format(now, 'EEEE d MMMM yyyy, HH:mm')}${tz ? ` (${tz})` : ''}`
}

/** Text cut to what the server takes for a field (it refuses anything longer). */
export function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max)
}
