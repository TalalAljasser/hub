/**
 * Apple Pay auto-log: an iPhone Shortcuts automation ("When I tap my card") posts each
 * payment to a secret link. The server keeps them until the app adds them to Money.
 * Separate from the Siri link, so making a new Siri link doesn't break this one.
 */
import { rememberLink } from './users'
import { HttpError, getJson, json, normalizeDigits, putJson, randomToken, readBody, sameHex, sha256hex, type Env } from './util'

export interface Payment {
  id: string
  merchant: string
  /** As the iPhone sent it, e.g. "£4.20", "SAR 18.00" or "-£3.10" (a refund); the app reads it. */
  amount: string
  card?: string
  /** The transaction type if the Shortcut sends one, e.g. "Refund"; the app counts refunds as money in. */
  type?: string
  at: number
}

const LINK = 'pay-link'
const QUEUE = 'payments'
const MAX_QUEUE = 300

export async function newPayLink(env: Env, origin: string): Promise<Response> {
  const token = randomToken(24)
  const hash = await sha256hex(token)
  await rememberLink(env, 'pay', LINK, hash)
  await putJson(env, LINK, { hash, createdAt: Date.now() })
  return json({ url: `${origin}/pay/${token}` })
}

export async function payLinkStatus(env: Env): Promise<Response> {
  const saved = await getJson<{ createdAt: number }>(env, LINK)
  return json({ exists: !!saved, createdAt: saved?.createdAt ?? null })
}

export async function deletePayLink(env: Env): Promise<Response> {
  await rememberLink(env, 'pay', LINK, null)
  await env.HUB.delete(LINK)
  return json({ ok: true })
}

function paramsOf(q: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {}
  q.forEach((v, k) => (out[k] = v))
  return out
}

function pick(v: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const x = v[k]
    if (typeof x === 'string' && x.trim()) return x.trim()
    if (typeof x === 'number' && Number.isFinite(x)) return String(x)
  }
  return ''
}

/** One Apple Pay payment: JSON {merchant, amount, card}, a form, or ?merchant=&amount=&card= */
export async function pay(req: Request, env: Env, token: string): Promise<Response> {
  const saved = await getJson<{ hash: string }>(env, LINK)
  if (!saved || !sameHex(saved.hash, await sha256hex(token))) throw new HttpError(401, 'This Hub Apple Pay link is no longer valid. Copy a new one from Hub → Money → Import.')

  let fields: Record<string, unknown> = paramsOf(new URL(req.url).searchParams)
  if (req.method === 'POST') {
    const raw = await readBody(req, 4000)
    const type = req.headers.get('Content-Type') ?? ''
    if (type.includes('json') || raw.trim().startsWith('{')) {
      try {
        fields = { ...fields, ...(JSON.parse(raw) as Record<string, unknown>) }
      } catch {
        throw new HttpError(400, 'Expected JSON')
      }
    } else if (type.includes('form')) {
      fields = { ...fields, ...paramsOf(new URLSearchParams(raw)) }
    }
  }
  const amount = pick(fields, ['amount', 'Amount', 'total', 'price']).slice(0, 40)
  const named = pick(fields, ['merchant', 'Merchant', 'name', 'shop', 'store'])
  // iPhone sometimes sends the shop without the amount: keep it, the app marks it "amount missing".
  if (!/\d/.test(normalizeDigits(amount)) && !named) throw new HttpError(400, 'Nothing to log.')
  const merchant = (named || 'Apple Pay').replace(/\s+/g, ' ').slice(0, 120)
  const card = pick(fields, ['card', 'Card', 'pass', 'Pass', 'cardOrPass']).replace(/\s+/g, ' ').slice(0, 60)
  // Refunds: the Shortcut may send a type ("Refund") or a refund flag; a minus amount is kept as it is.
  const flagged = fields.refund === true || (typeof fields.refund === 'string' && /^(true|yes|1)$/i.test(fields.refund.trim()))
  const type = (pick(fields, ['type', 'Type', 'transactionType', 'Transaction Type', 'kind']) || (flagged ? 'Refund' : '')).replace(/\s+/g, ' ').slice(0, 40)

  const queue = (await getJson<Payment[]>(env, QUEUE)) ?? []
  queue.push({ id: randomToken(9), merchant, amount, ...(card ? { card } : {}), ...(type ? { type } : {}), at: Date.now() })
  await putJson(env, QUEUE, queue.slice(-MAX_QUEUE))
  return new Response(`Logged in Hub: ${amount || 'payment'} at ${merchant}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}

export async function getPayments(env: Env): Promise<Response> {
  return json((await getJson<Payment[]>(env, QUEUE)) ?? [])
}

/** The app added these to Money; remove them. */
export async function ackPayments(env: Env, body: Record<string, unknown>): Promise<Response> {
  const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string') : []
  const queue = (await getJson<Payment[]>(env, QUEUE)) ?? []
  const left = queue.filter((p) => !ids.includes(p.id))
  if (left.length !== queue.length) await putJson(env, QUEUE, left)
  return json({ ok: true, left: left.length })
}
