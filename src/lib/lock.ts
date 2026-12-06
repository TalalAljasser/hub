/**
 * App lock: Face ID / Touch ID through a device passkey, with a PIN fallback.
 *
 * This is a privacy screen (it keeps people who pick up your phone or laptop
 * out of the app); it doesn't encrypt the data stored on the device.
 */

export interface LockConfig {
  enabled: boolean
  pinHash?: string
  pinLength?: number
  salt?: string
  /** base64url id of the passkey made for Face ID / Touch ID */
  credentialId?: string
  /** Lock again after the app has been in the background this long */
  autoLockMinutes: number
}

export const DEFAULT_LOCK: LockConfig = { enabled: false, autoLockMinutes: 1 }

function toB64url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(new ArrayBuffer(n))
  crypto.getRandomValues(b)
  return b
}

export function canUseCrypto(): boolean {
  return typeof crypto !== 'undefined' && !!crypto.subtle
}

export function newSalt(): string {
  return toB64url(randomBytes(16))
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64url(salt), iterations: 210_000 },
    key,
    256,
  )
  return toB64url(bits)
}

export async function checkPin(pin: string, cfg: LockConfig): Promise<boolean> {
  if (!cfg.pinHash || !cfg.salt) return false
  return (await hashPin(pin, cfg.salt)) === cfg.pinHash
}

export async function biometricsAvailable(): Promise<boolean> {
  try {
    return (
      typeof PublicKeyCredential !== 'undefined' &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    )
  } catch {
    return false
  }
}

/** Creates a passkey on this device; the OS shows the Face ID / Touch ID prompt. */
export async function registerBiometric(): Promise<string> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: 'Hub' },
      user: { id: randomBytes(16), name: 'Hub app lock', displayName: 'Hub app lock' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'discouraged',
      },
      timeout: 60_000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('Face ID / Touch ID setup was cancelled.')
  return toB64url(cred.rawId)
}

/** Shows the Face ID / Touch ID prompt; resolves true when the user passes. */
export async function verifyBiometric(credentialId: string): Promise<boolean> {
  try {
    const res = await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [{ type: 'public-key', id: fromB64url(credentialId), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000,
      },
    })
    return !!res
  } catch {
    return false
  }
}
