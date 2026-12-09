/**
 * The vault's encryption, with the browser's own WebCrypto (no libraries):
 * your passphrase → PBKDF2-SHA-256 (600,000 rounds, random salt) → a 256-bit AES-GCM key
 * that can't be exported and only ever lives in memory. Each item gets a fresh random IV,
 * and its id is bound in as additional data so items can't be swapped around. A small
 * "check" value, encrypted with the same key, tells a right passphrase from a wrong one.
 */

import { t } from '../../i18n'

export const ITERATIONS = 600_000
const CHECK_TEXT = 'hub-vault-check-v1'
const enc = new TextEncoder()
const dec = new TextDecoder()

/** What's stored (synced) so the vault can be opened again: never the key or passphrase. */
export interface VaultHeader {
  /** base64 */
  salt: string
  iterations: number
  check: Sealed
  createdAt: number
}

export interface Sealed {
  /** base64 ciphertext */
  data: string
  /** base64 IV */
  iv: string
}

/* ---------- base64 ---------- */

export function toBase64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(n)
  // getRandomValues fills at most 64 KB at a time.
  for (let i = 0; i < n; i += 65_536) crypto.getRandomValues(b.subarray(i, Math.min(n, i + 65_536)))
  return b
}

/* ---------- Keys ---------- */

export async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations = ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/* ---------- Sealing ---------- */

export async function seal(key: CryptoKey, bytes: Uint8Array<ArrayBuffer>, aad = ''): Promise<Sealed> {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, bytes)
  return { data: toBase64(new Uint8Array(ct)), iv: toBase64(iv) }
}

/** Throws if the key is wrong or anything was changed. */
export async function open(key: CryptoKey, sealed: Sealed, aad = ''): Promise<Uint8Array<ArrayBuffer>> {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(sealed.iv), additionalData: enc.encode(aad) }, key, fromBase64(sealed.data))
  return new Uint8Array(pt)
}

export async function sealText(key: CryptoKey, text: string, aad = ''): Promise<Sealed> {
  return seal(key, enc.encode(text), aad)
}

export async function openText(key: CryptoKey, sealed: Sealed, aad = ''): Promise<string> {
  return dec.decode(await open(key, sealed, aad))
}

/* ---------- Setting up and unlocking ---------- */

/** A new vault: a random salt, the key from the passphrase, and the check value. */
export async function createVault(passphrase: string, iterations = ITERATIONS): Promise<{ header: VaultHeader; key: CryptoKey }> {
  const salt = randomBytes(16)
  const key = await deriveKey(passphrase, salt, iterations)
  const check = await sealText(key, CHECK_TEXT, 'check')
  return { header: { salt: toBase64(salt), iterations, check, createdAt: Date.now() }, key }
}

/** True if this key belongs to this header (the vault as it's saved now). */
export async function keyOpens(key: CryptoKey, header: VaultHeader): Promise<boolean> {
  try {
    return (await openText(key, header.check, 'check')) === CHECK_TEXT
  } catch {
    return false
  }
}

/** The key if the passphrase is right; null if it isn't. */
export async function unlockVault(passphrase: string, header: VaultHeader): Promise<CryptoKey | null> {
  const key = await deriveKey(passphrase, fromBase64(header.salt), header.iterations)
  return (await keyOpens(key, header)) ? key : null
}

/** Plain-language strength hint; null when it's fine. */
export function passphraseProblem(p: string): string | null {
  if (p.length < 8) return t('Use at least 8 characters.')
  if (/^(.)\1+$/.test(p) || /^(?:0123|1234|abcd|pass|qwer)/i.test(p)) return t('Too easy to guess. A few random words work well.')
  return null
}
