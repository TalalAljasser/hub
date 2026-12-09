/**
 * Quick capture (Siri / Shortcuts → Hub inbox) and the calendar-feed proxy.
 */
import { rememberLink } from './users'
import { HttpError, getJson, json, putJson, randomToken, readBody, sameHex, sha256hex, type Env } from './util'

interface CaptureItem {
  id: string
  text: string
  at: number
}

const MAX_INBOX = 100
const MAX_CALENDAR = 5 * 1024 * 1024

/* ---------- Capture link ---------- */

/** Makes a new secret capture link (the old one stops working). */
export async function newCaptureToken(env: Env, origin: string): Promise<Response> {
  const token = randomToken(24)
  const hash = await sha256hex(token)
  await rememberLink(env, 'capture', 'capture', hash)
  await putJson(env, 'capture', { hash, createdAt: Date.now() })
  return json({ url: `${origin}/capture/${token}` })
}

export async function captureStatus(env: Env): Promise<Response> {
  const saved = await getJson<{ createdAt: number }>(env, 'capture')
  return json({ exists: !!saved, createdAt: saved?.createdAt ?? null })
}

export async function deleteCaptureToken(env: Env): Promise<Response> {
  await rememberLink(env, 'capture', 'capture', null)
  await env.HUB.delete('capture')
  return json({ ok: true })
}

/**
 * Adds a line to the inbox. Called by an Apple Shortcut ("Hey Siri, add to Hub"):
 * POST with JSON {"text": "..."}, a form, or plain text; or GET ?text=...
 * The app turns inbox lines into tasks next time it's open.
 */
export async function capture(req: Request, env: Env, token: string): Promise<Response> {
  const saved = await getJson<{ hash: string }>(env, 'capture')
  if (!saved || !sameHex(saved.hash, await sha256hex(token))) throw new HttpError(401, 'This Hub capture link is no longer valid. Copy a new one from Hub → Settings.')

  let text = new URL(req.url).searchParams.get('text') ?? ''
  if (req.method === 'POST') {
    const raw = await readBody(req, 8000)
    const type = req.headers.get('Content-Type') ?? ''
    if (type.includes('json') || raw.trim().startsWith('{')) {
      try {
        const v = JSON.parse(raw) as Record<string, unknown>
        const found = ['text', 'Text', 'task', 'title', 'body'].map((k) => v[k]).find((x) => typeof x === 'string')
        text = typeof found === 'string' ? found : ''
      } catch {
        text = raw
      }
    } else if (type.includes('form')) {
      // A plain sentence sent as a form ("call mum") has no field names.
      text = new URLSearchParams(raw).get('text') ?? (raw.includes('=') ? '' : safeDecode(raw.replace(/\+/g, ' ')))
    } else if (raw.trim()) {
      text = raw
    }
  }
  text = text.replace(/\s+/g, ' ').trim().slice(0, 500)
  if (!text) throw new HttpError(400, 'Nothing to add.')

  const inbox = (await getJson<CaptureItem[]>(env, 'inbox')) ?? []
  inbox.push({ id: randomToken(9), text, at: Date.now() })
  await putJson(env, 'inbox', inbox.slice(-MAX_INBOX))
  return new Response(`Added to Hub: ${text}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}

export async function getInbox(env: Env): Promise<Response> {
  return json((await getJson<CaptureItem[]>(env, 'inbox')) ?? [])
}

/** The app took these lines; remove them. */
export async function ackInbox(env: Env, body: Record<string, unknown>): Promise<Response> {
  const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string') : []
  const inbox = (await getJson<CaptureItem[]>(env, 'inbox')) ?? []
  const left = inbox.filter((i) => !ids.includes(i.id))
  if (left.length !== inbox.length) await putJson(env, 'inbox', left)
  return json({ ok: true, left: left.length })
}

/** decodeURIComponent, but a stray % ("call mum 100%") keeps the text instead of failing. */
function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/* ---------- Calendar feeds ---------- */

/** Local names, IPv6 literals and private / loopback / link-local IPv4 (URL() has already turned 0x7f.1 etc. into dotted form). */
export function privateHost(h: string): boolean {
  if (h.startsWith('[') || /(^|\.)(localhost|local|internal|home\.arpa)\.?$/i.test(h)) return true
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h)
  if (!ip) return false
  const [a, b] = [Number(ip[1]), Number(ip[2])]
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
}

function publicUrl(url: URL): URL {
  if (url.protocol !== 'https:') throw new HttpError(400, 'Calendar links must start with https://')
  if (privateHost(url.hostname)) throw new HttpError(400, 'Not a public calendar link.')
  return url
}

/**
 * Fetches a calendar feed (.ics) for the app: Moodle, Outlook and Google calendar
 * links don't allow a web page to read them directly.
 */
export async function proxyCalendar(raw: string | null): Promise<Response> {
  if (!raw) throw new HttpError(400, 'Missing url')
  let url: URL
  try {
    url = new URL(raw.trim().replace(/^webcals?:\/\//i, 'https://'))
  } catch {
    throw new HttpError(400, 'That isn’t a web link.')
  }
  publicUrl(url)

  // Redirects are followed by hand so each new address gets the same check (a public link
  // could otherwise redirect to a private one).
  let res: Response | undefined
  for (let hop = 0; hop <= 5; hop++) {
    try {
      res = await fetch(url.toString(), { headers: { Accept: 'text/calendar, */*', 'User-Agent': 'Hub calendar sync' }, redirect: 'manual' })
    } catch {
      throw new HttpError(502, 'Couldn’t reach that calendar.')
    }
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('Location') : null
    if (!next) break
    try {
      url = publicUrl(new URL(next, url))
    } catch (e) {
      throw e instanceof HttpError ? e : new HttpError(502, 'That calendar link redirects somewhere odd.')
    }
    res = undefined
  }
  if (!res) throw new HttpError(502, 'That calendar link redirects too many times.')
  if (!res.ok) throw new HttpError(502, `The calendar answered ${res.status}. Check the link.`)
  const length = Number(res.headers.get('Content-Length') ?? 0)
  if (length > MAX_CALENDAR) throw new HttpError(413, 'That calendar is too big.')
  const text = await res.text()
  if (text.length > MAX_CALENDAR) throw new HttpError(413, 'That calendar is too big.')
  if (!text.includes('BEGIN:VCALENDAR')) throw new HttpError(422, 'That link isn’t a calendar feed.')
  return new Response(text, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' } })
}
