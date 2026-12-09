/**
 * Bank link (Revolut and other banks) through Enable Banking's open-banking API.
 * Read-only: the server keeps the bank session and hands the app its transactions.
 *
 * Needs an Enable Banking application: secrets EB_APP_ID (the application id) and
 * EB_PRIVATE_KEY (its .pem), with redirect URL https://<this worker>/bank/callback.
 */
import { b64uEncode } from './webpush'
import { providerOpen, requireProvider } from './providers'
import { parkSignIn, rootEnv, signInReturn, stateUser, type Claimed } from './users'
import { HttpError, MINUTE, getJson, json, putJson, randomToken, sha256hex, type Env } from './util'

const API = 'https://api.enablebanking.com'
const DAY = 24 * 60 * MINUTE
/** Most banks let a consent last 90–180 days; ask for the bank's maximum, capped. */
const MAX_CONSENT_DAYS = 180
const MAX_PAGES = 30
const CACHE_MS = 10 * MINUTE

export interface BankAccount {
  uid: string
  name: string
  currency: string
  /** Last 4 of the IBAN / account number, to tell accounts apart. */
  last4?: string
}

interface BankLink {
  sessionId: string
  aspsp: { name: string; country: string }
  accounts: BankAccount[]
  /** ISO time the bank's consent ends. */
  validUntil: string
  connectedAt: number
  /** The bank said the consent is over (expired or withdrawn). */
  expired?: boolean
}

/** One transaction as the app gets it. amount: positive = money out, negative = money in. */
export interface BankTx {
  id: string
  account: string
  date: string
  amount: number
  currency: string
  description: string
  booked: boolean
  mcc?: string
}

export function bankConfigured(env: Env): boolean {
  return !!(env.EB_APP_ID && env.EB_PRIVATE_KEY)
}

/* ---------- Enable Banking API ---------- */

let keyCache: { pem: string; key: CryptoKey } | null = null
let jwtCache: { token: string; exp: number } | null = null

function derLength(n: number): number[] {
  if (n < 0x80) return [n]
  const out: number[] = []
  while (n > 0) {
    out.unshift(n & 0xff)
    n >>= 8
  }
  return [0x80 | out.length, ...out]
}

/** PKCS#1 "RSA PRIVATE KEY" → PKCS#8 "PRIVATE KEY", which WebCrypto can import. */
export function pkcs1ToPkcs8(pkcs1: Uint8Array): Uint8Array<ArrayBuffer> {
  const version = [0x02, 0x01, 0x00]
  const rsaAlg = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]
  const octet = [0x04, ...derLength(pkcs1.length)]
  const bodyLen = version.length + rsaAlg.length + octet.length + pkcs1.length
  const head = [0x30, ...derLength(bodyLen), ...version, ...rsaAlg, ...octet]
  const out = new Uint8Array(head.length + pkcs1.length)
  out.set(head)
  out.set(pkcs1, head.length)
  return out
}

export function pemToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const text = pem.replace(/\\n/g, '\n')
  const m = text.match(/-----BEGIN ([A-Z ]+)-----([\s\S]+?)-----END \1-----/)
  if (!m) throw new Error('EB_PRIVATE_KEY isn’t a PEM key')
  const der = Uint8Array.from(atob(m[2].replace(/\s+/g, '')), (c) => c.charCodeAt(0))
  if (m[1] === 'RSA PRIVATE KEY') return pkcs1ToPkcs8(der)
  if (m[1] === 'PRIVATE KEY') return der
  throw new Error(`EB_PRIVATE_KEY is a ${m[1]}, expected an RSA private key`)
}

async function signingKey(env: Env): Promise<CryptoKey> {
  const pem = env.EB_PRIVATE_KEY!
  if (keyCache?.pem === pem) return keyCache.key
  const key = await crypto.subtle.importKey('pkcs8', pemToPkcs8(pem), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  keyCache = { pem, key }
  return key
}

/** Enable Banking wants a self-signed RS256 JWT (at most 24 hours long) on every call. */
async function jwt(env: Env): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (jwtCache && jwtCache.exp - 300 > now) return jwtCache.token
  const exp = now + 3600
  const enc = new TextEncoder()
  const part = (o: object) => b64uEncode(enc.encode(JSON.stringify(o)))
  const unsigned = `${part({ typ: 'JWT', alg: 'RS256', kid: env.EB_APP_ID })}.${part({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: now, exp })}`
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await signingKey(env), enc.encode(unsigned)))
  jwtCache = { token: `${unsigned}.${b64uEncode(sig)}`, exp }
  return jwtCache.token
}

class BankApiError extends HttpError {
  code: string
  constructor(status: number, message: string, code: string) {
    super(status, message)
    this.code = code
  }
}

async function eb<T>(env: Env, path: string, init: { method?: string; body?: unknown; psu?: Record<string, string> } = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${await jwt(env)}`,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...init.psu,
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
  const text = await res.text()
  let data: Record<string, unknown> = {}
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const code = String(data.error ?? data.code ?? res.status)
    const detail = String(data.message ?? data.detail ?? data.error_description ?? '').slice(0, 200)
    console.warn('enable banking', init.method ?? 'GET', path.split('?')[0].replace(/\/(accounts|sessions)\/[^/]+/, '/$1/:id'), res.status, code, detail)
    throw new BankApiError(res.status, `Bank link error (${res.status}${detail ? `: ${detail}` : ''})`, code)
  }
  return data as T
}

function notConfigured(): never {
  throw new HttpError(503, 'The bank link isn’t set up on the Hub server yet.')
}

/* ---------- Routes ---------- */

interface Aspsp {
  name: string
  country: string
  logo?: string
  psu_types?: string[]
  maximum_consent_validity?: number
}

async function findBank(env: Env, country: string, bank: string): Promise<Aspsp> {
  const { aspsps = [] } = await eb<{ aspsps?: Aspsp[] }>(env, `/aspsps?country=${encodeURIComponent(country)}&psu_type=personal`)
  const want = bank.trim().toLowerCase()
  const found = aspsps.find((a) => a.name.toLowerCase() === want) ?? aspsps.find((a) => a.name.toLowerCase().includes(want))
  if (!found) throw new HttpError(404, `${bank} isn’t available for ${country} on Enable Banking.`)
  return found
}

/** What the app shows: linked or not, which accounts, until when. */
export async function bankStatus(env: Env): Promise<Response> {
  const link = await getJson<BankLink>(env, 'bank')
  // Not open to this user yet (providers.ts), and not linked: shown as not set up.
  const configured = bankConfigured(env) && (providerOpen(env, 'bank') || !!link)
  if (!link) return json({ configured, connected: false })
  const expired = link.expired || Date.parse(link.validUntil) <= Date.now()
  return json({ configured, connected: !expired, expired, bank: link.aspsp.name, country: link.aspsp.country, accounts: link.accounts, validUntil: link.validUntil, connectedAt: link.connectedAt })
}

/** Starts linking: returns the bank's sign-in page for the app to open. */
export async function bankStart(env: Env, origin: string, body: Record<string, unknown>): Promise<Response> {
  if (!bankConfigured(env)) notConfigured()
  requireProvider(env, 'bank')
  const country = typeof body.country === 'string' && /^[A-Z]{2}$/.test(body.country) ? body.country : 'GB'
  const bankName = typeof body.bank === 'string' && body.bank.trim() ? body.bank.trim().slice(0, 80) : 'Revolut'
  const returnTo = signInReturn(env, body.returnTo)
  const aspsp = await findBank(env, country, bankName)
  const maxSeconds = aspsp.maximum_consent_validity ?? 90 * 86400
  const ms = Math.min(maxSeconds * 1000, MAX_CONSENT_DAYS * DAY) - 10 * MINUTE
  const state = randomToken(16)
  // Kept with the state: the bank sends you back without a device sign-in, so this says whose link it is.
  await putJson(rootEnv(env), `bank-state:${state}`, { returnTo, ...stateUser(env) }, { expirationTtl: 1800 })
  const { url } = await eb<{ url: string }>(env, '/auth', {
    method: 'POST',
    body: {
      access: { valid_until: new Date(Date.now() + ms).toISOString() },
      aspsp: { name: aspsp.name, country: aspsp.country },
      state,
      redirect_url: `${origin}/bank/callback`,
      psu_type: 'personal',
    },
  })
  return json({ url, bank: aspsp.name })
}

interface SessionAccount {
  uid: string
  name?: string
  details?: string
  product?: string
  currency?: string
  account_id?: { iban?: string; other?: { identification?: string } }
}

/** What the bank sent back, kept until the app claims it. */
export interface BankSignIn {
  code: string
}

const page = (result: string) => `#/money?tab=import&bank=${result}`

/** The bank sends you here after you approve (or cancel); then back to the app, which claims it. */
export async function bankCallback(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url)
  const state = url.searchParams.get('state') ?? ''
  const root = rootEnv(env)
  const saved = state ? await getJson<{ returnTo: string; uid?: string }>(root, `bank-state:${state}`) : null
  if (!saved) return Response.redirect(`${env.APP_URL}${page('expired')}`, 302)
  await root.HUB.delete(`bank-state:${state}`)
  const code = url.searchParams.get('code')
  if (!code || url.searchParams.get('error')) return Response.redirect(`${saved.returnTo}${page('denied')}`, 302)
  return parkSignIn(env, saved, 'bank', '#/money?tab=import', { code } satisfies BankSignIn)
}

/** Finishes a bank link the app claimed (users.ts): `env` is the user who started it. */
export async function bankClaim(env: Env, { code }: BankSignIn): Promise<Claimed> {
  const done = (result: string): Claimed => ({ result, hash: page(result) })
  try {
    const s = await eb<{ session_id: string; accounts?: SessionAccount[]; aspsp: { name: string; country: string }; access?: { valid_until?: string } }>(env, '/sessions', {
      method: 'POST',
      body: { code },
    })
    const old = await getJson<BankLink>(env, 'bank')
    const link: BankLink = {
      sessionId: s.session_id,
      aspsp: { name: s.aspsp.name, country: s.aspsp.country },
      accounts: (s.accounts ?? []).map((a) => {
        const num = a.account_id?.iban ?? a.account_id?.other?.identification ?? ''
        return {
          uid: a.uid,
          name: (a.name || a.product || a.details || 'Account').slice(0, 60),
          currency: (a.currency ?? '').toUpperCase(),
          ...(num ? { last4: num.replace(/\s+/g, '').slice(-4) } : {}),
        }
      }),
      validUntil: s.access?.valid_until ?? new Date(Date.now() + 90 * DAY).toISOString(),
      connectedAt: Date.now(),
    }
    await putJson(env, 'bank', link)
    await env.HUB.delete('bank-cache')
    // Linking again replaces the old session; close it at the bank.
    if (old?.sessionId && old.sessionId !== link.sessionId) await eb(env, `/sessions/${old.sessionId}`, { method: 'DELETE' }).catch(() => null)
    return done(link.accounts.length ? 'connected' : 'noaccounts')
  } catch (e) {
    console.warn('bank connect failed', e instanceof Error ? e.message : e)
    return done('error')
  }
}

interface EbTransaction {
  entry_reference?: string | null
  transaction_id?: string | null
  transaction_amount: { amount: string; currency: string }
  credit_debit_indicator?: 'CRDT' | 'DBIT'
  status?: string
  booking_date?: string | null
  value_date?: string | null
  transaction_date?: string | null
  creditor?: { name?: string | null } | null
  debtor?: { name?: string | null } | null
  remittance_information?: string[] | null
  note?: string | null
  merchant_category_code?: string | null
  bank_transaction_code?: { description?: string | null } | null
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

export async function toBankTx(account: string, t: EbTransaction): Promise<BankTx | null> {
  const value = Number(t.transaction_amount?.amount)
  if (!Number.isFinite(value)) return null
  const out = t.credit_debit_indicator ? t.credit_debit_indicator === 'DBIT' : value < 0
  const amount = Math.abs(value) * (out ? 1 : -1)
  const date = (t.booking_date || t.transaction_date || t.value_date || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const party = clean(out ? t.creditor?.name : t.debtor?.name)
  const remit = clean((t.remittance_information ?? []).join(' '))
  const description = (party || remit || clean(t.note) || clean(t.bank_transaction_code?.description) || 'Bank transaction').slice(0, 140)
  const currency = (t.transaction_amount.currency || '').toUpperCase()
  const ref = t.entry_reference || t.transaction_id || (await sha256hex(`${date}|${amount}|${currency}|${description}`)).slice(0, 24)
  return {
    id: ref,
    account,
    date,
    amount: Math.round(amount * 100) / 100,
    currency,
    description,
    booked: !t.status || t.status === 'BOOK',
    ...(t.merchant_category_code ? { mcc: t.merchant_category_code } : {}),
  }
}

function dateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

async function accountTransactions(env: Env, uid: string, from: string, psu: Record<string, string>): Promise<BankTx[]> {
  const out: BankTx[] = []
  let key: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const q = new URLSearchParams({ date_from: from })
    if (key) q.set('continuation_key', key)
    const data = await eb<{ transactions?: EbTransaction[]; continuation_key?: string | null }>(env, `/accounts/${encodeURIComponent(uid)}/transactions?${q}`, { psu })
    for (const t of data.transactions ?? []) {
      const tx = await toBankTx(uid, t)
      if (tx) out.push(tx)
    }
    key = data.continuation_key ?? undefined
    if (!key) break
  }
  return out
}

/**
 * Transactions on every linked account since `from` (yyyy-MM-dd). The app passes
 * your IP and browser along, so the bank treats it as you looking (no daily limit).
 */
export async function bankTransactions(req: Request, env: Env): Promise<Response> {
  if (!bankConfigured(env)) notConfigured()
  const link = await getJson<BankLink>(env, 'bank')
  if (!link) throw new HttpError(409, 'No bank linked.')
  if (link.expired || Date.parse(link.validUntil) <= Date.now()) throw new HttpError(409, 'Bank access has expired. Link it again.')

  const asked = new URL(req.url).searchParams.get('from') ?? ''
  const oldest = dateKey(Date.now() - 730 * DAY)
  let from = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? (asked < oldest ? oldest : asked) : dateKey(Date.now() - 90 * DAY)

  const cached = await getJson<{ at: number; from: string; sessionId: string; transactions: BankTx[] }>(env, 'bank-cache')
  if (cached && cached.sessionId === link.sessionId && cached.from <= from && Date.now() - cached.at < CACHE_MS) {
    return json({ from, accounts: link.accounts, validUntil: link.validUntil, transactions: cached.transactions.filter((t) => t.date >= from) })
  }

  const psu: Record<string, string> = {}
  const ip = req.headers.get('CF-Connecting-IP')
  if (ip) psu['Psu-Ip-Address'] = ip
  const ua = req.headers.get('User-Agent')
  if (ua) psu['Psu-User-Agent'] = ua.slice(0, 300)

  const all: BankTx[] = []
  try {
    for (const a of link.accounts) {
      try {
        all.push(...(await accountTransactions(env, a.uid, from, psu)))
      } catch (e) {
        // Past the first minutes after linking, many banks only give the last 90 days.
        const recent = dateKey(Date.now() - 89 * DAY)
        if (!(e instanceof BankApiError) || e.status === 401 || e.status === 403 || from >= recent) throw e
        from = recent
        all.push(...(await accountTransactions(env, a.uid, from, psu)))
      }
    }
  } catch (e) {
    if (e instanceof BankApiError && (e.status === 401 || e.status === 403 || /expired|revoked|invalid_session|closed/i.test(`${e.code} ${e.message}`))) {
      await putJson(env, 'bank', { ...link, expired: true })
      throw new HttpError(409, 'Bank access has expired. Link it again.')
    }
    throw e
  }
  await putJson(env, 'bank-cache', { at: Date.now(), from, sessionId: link.sessionId, transactions: all }, { expirationTtl: 3600 })
  return json({ from, accounts: link.accounts, validUntil: link.validUntil, transactions: all })
}

export async function bankDisconnect(env: Env): Promise<Response> {
  const link = await getJson<BankLink>(env, 'bank')
  if (link?.sessionId && bankConfigured(env)) await eb(env, `/sessions/${link.sessionId}`, { method: 'DELETE' }).catch(() => null)
  await env.HUB.delete('bank')
  await env.HUB.delete('bank-cache')
  return json({ ok: true })
}
