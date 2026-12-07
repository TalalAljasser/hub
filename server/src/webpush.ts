/**
 * Web Push with only WebCrypto, so it runs on Cloudflare Workers (and Node for tests).
 * - Payload encryption: RFC 8291 (aes128gcm content coding, RFC 8188).
 * - Sender identification: VAPID, RFC 8292.
 */

export interface PushSubscriptionJSON {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export interface Vapid {
  /** Uncompressed P-256 public key (65 bytes), base64url. */
  publicKey: string
  /** Private key as a JWK (kty EC, crv P-256, with d, x, y). */
  privateJwk: JsonWebKey
  /** Contact for the push service: an https URL or mailto: address. */
  subject: string
}

const enc = new TextEncoder()

export function b64uEncode(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function b64uDecode(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8))
}

/** Record size written in the header; one record holds the whole payload. */
const RECORD_SIZE = 4096
/** Leaves room for the padding delimiter and the 16-byte tag inside one record. */
export const MAX_PAYLOAD = 3000

/** Encrypts `payload` for one subscription (RFC 8291). Returns the request body. */
export async function encrypt(payload: Uint8Array, sub: PushSubscriptionJSON): Promise<Uint8Array<ArrayBuffer>> {
  if (payload.length > MAX_PAYLOAD) throw new Error('Push payload too large')
  const uaPublic = b64uDecode(sub.keys.p256dh)
  const authSecret = b64uDecode(sub.keys.auth)
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('Bad p256dh key')
  if (authSecret.length < 16) throw new Error('Bad auth secret')

  const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256))

  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  // 0x02 marks the last (and only) record; no extra padding.
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, new Uint8Array([2]))))

  const header = new Uint8Array(21)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, RECORD_SIZE)
  header[20] = asPublic.length
  return concat(header, asPublic, sealed)
}

const signingKeys = new Map<string, Promise<CryptoKey>>()

/** `Authorization` header value identifying us to the push service (VAPID). */
export async function vapidHeader(endpoint: string, vapid: Vapid, now = Date.now()): Promise<string> {
  let key = signingKeys.get(vapid.publicKey)
  if (!key) {
    const { d, x, y } = vapid.privateJwk
    key = crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d, x, y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
    signingKeys.set(vapid.publicKey, key)
  }
  const part = (o: object) => b64uEncode(enc.encode(JSON.stringify(o)))
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: vapid.subject,
  })}`
  // WebCrypto returns the raw r||s signature that JWTs use.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await key, enc.encode(unsigned)))
  return `vapid t=${unsigned}.${b64uEncode(sig)}, k=${vapid.publicKey}`
}

export interface PushResult {
  status: number
  /** The subscription is gone (app removed, permission revoked): stop sending to it. */
  gone: boolean
  text?: string
}

export async function sendPush(
  sub: PushSubscriptionJSON,
  message: unknown,
  vapid: Vapid,
  opts: { ttl?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string } = {},
): Promise<PushResult> {
  const body = await encrypt(enc.encode(JSON.stringify(message)), sub)
  const headers: Record<string, string> = {
    Authorization: await vapidHeader(sub.endpoint, vapid),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(opts.ttl ?? 3600),
    Urgency: opts.urgency ?? 'high',
  }
  if (opts.topic) headers.Topic = opts.topic
  const res = await fetch(sub.endpoint, { method: 'POST', headers, body })
  const text = res.ok ? undefined : (await res.text()).slice(0, 300)
  return { status: res.status, gone: res.status === 404 || res.status === 410, text }
}
