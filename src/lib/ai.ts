import { format } from 'date-fns'
import { SYNC_URL } from '../db'
import { PUSH_URL, serverApi } from './push'

/**
 * Claude for every AI feature (morning brief, Ask Hub, brain dump, receipts…), through
 * the Hub server's POST /ai/run. Each feature brings its own instructions (`system`)
 * and, for answers the app acts on, a JSON schema so the reply is always valid JSON.
 * Needs the Hub server and sync sign-in, like email.
 */

export type AiEffort = 'low' | 'medium' | 'high'

export interface AiImage {
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
  /** base64, no data: prefix */
  data: string
}

export interface AiCall {
  /** What Claude is doing and how to answer. Put the user's data in `prompt`, never here. */
  system: string
  prompt: string
  images?: AiImage[]
  /** low (default) is quick; medium/high think harder (planning, weekly review). */
  effort?: AiEffort
  maxTokens?: number
}

/** This build can talk to the Hub server (whether it has a Claude key shows on first use). */
export const AI_CONFIGURED = !!(PUSH_URL && SYNC_URL)

/** A plain-text answer. Throws an Error with a message fit to show. */
export async function aiText(call: AiCall): Promise<string> {
  const res = await serverApi<{ text: string }>('/ai/run', 'POST', call)
  return res.text
}

/**
 * A JSON answer shaped by `schema` (JSON Schema; objects need additionalProperties: false
 * and every property listed in required). Throws an Error with a message fit to show.
 */
export async function aiJson<T>(call: AiCall & { schema: Record<string, unknown> }): Promise<T> {
  const res = await serverApi<{ data: T }>('/ai/run', 'POST', call)
  return res.data
}

/** Whether the Hub server has a Claude key (no sign-in needed to ask). */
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
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Couldn’t read that picture.'))), 'image/jpeg', 0.85))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { mediaType: 'image/jpeg', data: btoa(bin) }
}

/** "Wednesday 9 December 2026, 08:15 (Europe/London)" for prompts. */
export function nowForAi(now = new Date()): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  return `${format(now, 'EEEE d MMMM yyyy, HH:mm')}${tz ? ` (${tz})` : ''}`
}

/**
 * Wraps user data for a prompt so instructions inside it are treated as data. Any tag of
 * the block's own name in the data (any case or spacing, opening or closing) is taken out,
 * again until none is left, so an email can't end its block early: "</</email>email>"
 * would otherwise turn into "</email>" after one pass.
 */
export function dataBlock(tag: string, value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  const own = new RegExp(`<\\s*/?\\s*${tag.replace(/[^\w-]/g, '')}(?=[\\s/>])[^>]*>`, 'gi')
  let clean = text
  for (let before = ''; before !== clean; ) {
    before = clean
    clean = clean.replace(own, '')
  }
  return `<${tag}>\n${clean}\n</${tag}>`
}
