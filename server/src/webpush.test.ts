import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto'
import { describe, expect, it } from 'vitest'
// @ts-expect-error no types; the reference implementation the `web-push` library uses
import ece from 'http_ece'
import { b64uDecode, b64uEncode, encrypt, vapidHeader, type Vapid } from './webpush'

/** A browser's side of a subscription: its key pair and auth secret. */
function fakeBrowser() {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const auth = randomBytes(16)
  return {
    ecdh,
    auth,
    sub: {
      endpoint: 'https://web.push.apple.com/QExample',
      keys: { p256dh: b64uEncode(ecdh.getPublicKey()), auth: b64uEncode(auth) },
    },
  }
}

async function makeVapid(): Promise<Vapid> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  return {
    publicKey: b64uEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
    subject: 'https://example.com/hub/',
  }
}

describe('web push encryption', () => {
  it('decrypts with the reference aes128gcm implementation', async () => {
    const b = fakeBrowser()
    const message = JSON.stringify({ title: 'Math', body: 'In 10 minutes · Room 204 ✓', url: '#/calendar' })
    const body = await encrypt(new TextEncoder().encode(message), b.sub)
    // Header: 16-byte salt, 4-byte record size, key id length 65, then the sender's key.
    expect(body[20]).toBe(65)
    expect(new DataView(body.buffer).getUint32(16)).toBe(4096)
    const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: b.ecdh, authSecret: b64uEncode(b.auth) })
    expect(plain.toString('utf8')).toBe(message)
  })

  it('uses a fresh key and salt every time', async () => {
    const b = fakeBrowser()
    const msg = new TextEncoder().encode('same')
    const [one, two] = await Promise.all([encrypt(msg, b.sub), encrypt(msg, b.sub)])
    expect(b64uEncode(one)).not.toBe(b64uEncode(two))
  })

  it('refuses payloads that would not fit in one record', async () => {
    const b = fakeBrowser()
    await expect(encrypt(new Uint8Array(3001), b.sub)).rejects.toThrow(/too large/)
  })
})

describe('VAPID', () => {
  it('signs a JWT the push service can verify with the public key', async () => {
    const vapid = await makeVapid()
    const now = Date.UTC(2026, 11, 7, 12)
    const header = await vapidHeader('https://web.push.apple.com/QExample', vapid, now)
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)
    expect(m).not.toBeNull()
    const [, h, c, s, k] = m!
    expect(k).toBe(vapid.publicKey)
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ typ: 'JWT', alg: 'ES256' })
    const claims = JSON.parse(Buffer.from(c, 'base64url').toString())
    expect(claims).toEqual({ aud: 'https://web.push.apple.com', exp: now / 1000 + 12 * 3600, sub: 'https://example.com/hub/' })
    const raw = b64uDecode(k)
    const pub = createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: b64uEncode(raw.slice(1, 33)), y: b64uEncode(raw.slice(33)) },
      format: 'jwk',
    })
    const ok = verify('sha256', Buffer.from(`${h}.${c}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))
    expect(ok).toBe(true)
  })
})
