import { describe, expect, it } from 'vitest'
import { ITERATIONS, createVault, deriveKey, fromBase64, keyOpens, open, openText, passphraseProblem, randomBytes, seal, sealText, toBase64, unlockVault } from './vaultCrypto'

// Fewer rounds keep the tests quick; the app always uses ITERATIONS.
const FAST = 1000

describe('base64', () => {
  it('round-trips bytes, including large ones', () => {
    const bytes = randomBytes(100_000)
    expect(fromBase64(toBase64(bytes))).toEqual(bytes)
    expect(toBase64(new Uint8Array([104, 105]))).toBe('aGk=')
  })
})

describe('vault crypto', () => {
  it('uses at least 310,000 PBKDF2 rounds', () => {
    expect(ITERATIONS).toBeGreaterThanOrEqual(310_000)
  })

  it('opens with the right passphrase and not with a wrong one', async () => {
    const { header, key } = await createVault('correct horse battery staple', FAST)
    expect(header.iterations).toBe(FAST)
    expect(fromBase64(header.salt)).toHaveLength(16)
    expect(key.extractable).toBe(false)
    expect(await unlockVault('correct horse battery staple', header)).not.toBeNull()
    expect(await unlockVault('Correct horse battery staple', header)).toBeNull()
    expect(await unlockVault('', header)).toBeNull()
  })

  it('round-trips text and files', async () => {
    const key = await deriveKey('pass phrase', randomBytes(16), FAST)
    const note = await sealText(key, 'Passport number in the drawer ✈️', 'item-1')
    expect(await openText(key, note, 'item-1')).toBe('Passport number in the drawer ✈️')
    const file = randomBytes(50_000)
    expect(await open(key, await seal(key, file, 'item-2'), 'item-2')).toEqual(file)
  })

  it('uses a fresh IV every time, so the same text never looks the same', async () => {
    const key = await deriveKey('pass phrase', randomBytes(16), FAST)
    const a = await sealText(key, 'same')
    const b = await sealText(key, 'same')
    expect(a.iv).not.toBe(b.iv)
    expect(a.data).not.toBe(b.data)
  })

  it('refuses anything changed, swapped between items or opened with another key', async () => {
    const salt = randomBytes(16)
    const key = await deriveKey('pass phrase', salt, FAST)
    const sealed = await sealText(key, 'secret', 'item-1')
    const bytes = fromBase64(sealed.data)
    bytes[0] ^= 1
    await expect(openText(key, { ...sealed, data: toBase64(bytes) }, 'item-1')).rejects.toThrow()
    await expect(openText(key, sealed, 'item-2')).rejects.toThrow()
    const other = await deriveKey('another phrase', salt, FAST)
    await expect(openText(other, sealed, 'item-1')).rejects.toThrow()
  })

  it('tells a key still in memory from the vault saved after a passphrase change elsewhere', async () => {
    const before = await createVault('old phrase here', FAST)
    expect(await keyOpens(before.key, before.header)).toBe(true)
    // Another device changes the passphrase (a new salt and check value sync in).
    const after = await createVault('new phrase here', FAST)
    expect(await keyOpens(before.key, after.header)).toBe(false)
    expect(await keyOpens(after.key, after.header)).toBe(true)
  })

  it('derives the same key from the same passphrase and salt', async () => {
    const salt = randomBytes(16)
    const a = await deriveKey('pass phrase', salt, FAST)
    const b = await deriveKey('pass phrase', salt, FAST)
    expect(await openText(b, await sealText(a, 'hello'))).toBe('hello')
  })
})

describe('passphraseProblem', () => {
  it('asks for something long enough and not obvious', () => {
    expect(passphraseProblem('short')).toMatch(/8 characters/)
    expect(passphraseProblem('aaaaaaaaaa')).toMatch(/easy/)
    expect(passphraseProblem('12345678')).toMatch(/easy/)
    expect(passphraseProblem('maple river lantern')).toBeNull()
  })
})
