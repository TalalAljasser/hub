/**
 * Crash reports, for people who turned them on (Settings → Privacy & data). The app sends
 * what went wrong and where in the code; it's written to the Worker logs (kept 3 days, as
 * the privacy policy says) and nothing is stored. No account is needed, and nothing that
 * identifies the person is kept: their address is only used, hashed, to slow down floods.
 *
 * POST /crash { message, stack?, version?, where?, lang? } → 204.
 */
import { bump } from './limits'
import { HttpError, MINUTE, parseJson, readBody, sha256hex, type Env } from './util'

/** Reports one address may send a minute, and all of them together. */
const PER_SENDER = 5
const PER_MINUTE = 120

export async function crashReport(req: Request, env: Env, now = Date.now()): Promise<Response> {
  const body = parseJson(await readBody(req, 16 * 1024))
  const slot = Math.floor(now / MINUTE) * MINUTE
  const sender = await sha256hex(`crash:${req.headers.get('CF-Connecting-IP') ?? 'unknown'}`)
  if (!(await bump(env, `crash:${sender.slice(0, 32)}`, slot, PER_SENDER)) || !(await bump(env, 'crash:all', slot, PER_MINUTE))) {
    throw new HttpError(429, 'Too many reports. Try again later.')
  }
  console.error('app crash', cleanReport(body))
  return new Response(null, { status: 204 })
}

/** Only the expected fields, cut to size, with web addresses reduced to their path. */
export function cleanReport(body: Record<string, unknown>): Record<string, string> {
  const text = (v: unknown, max: number) => (typeof v === 'string' ? scrub(v).slice(0, max) : '')
  const message = text(body.message, 500)
  if (!message) throw new HttpError(400, 'Nothing to report.')
  const out: Record<string, string> = { message }
  const stack = text(body.stack, 4000)
  if (stack) out.stack = stack
  const version = text(body.version, 20)
  if (/^[\w.+-]+$/.test(version)) out.version = version
  const where = text(body.where, 80)
  if (/^#?\/[\w/-]*$/.test(where)) out.where = where
  if (body.lang === 'ar' || body.lang === 'en') out.lang = body.lang
  return out
}

/**
 * Leaves out what could be personal: query strings and fragments of web addresses (where
 * tokens and search words go), email addresses and long runs of digits.
 */
export function scrub(s: string): string {
  return s
    .replace(/(https?:\/\/[^\s?#)'"]+)[?#][^\s)'"]*/g, '$1')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<email>')
    .replace(/\d{6,}/g, '<number>')
}
