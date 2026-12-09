import { describe, expect, it } from 'vitest'
import { DATA_TABLES, db, vaultClash } from './db'

describe('vaultClash', () => {
  const header = (salt: string) => ({ salt, iterations: 600_000, check: { iv: 'x', data: 'y' }, createdAt: 1 })

  it('restores the vault when it is the same one, or there is none here yet', () => {
    expect(vaultClash(header('abc'), header('abc'))).toBe(false)
    expect(vaultClash(undefined, header('abc'))).toBe(false)
    expect(vaultClash(header('abc'), undefined)).toBe(false)
    expect(vaultClash(undefined, undefined)).toBe(false)
  })

  it('leaves a different vault here alone (new passphrase or a fresh vault since the backup)', () => {
    expect(vaultClash(header('new-salt'), header('old-salt'))).toBe(true)
  })
})

describe('DATA_TABLES', () => {
  it('backs up every table of Hub’s own except the per-device kv', () => {
    // Dexie Cloud's own tables (sharing: realms, members, roles; sync state: $…) aren't Hub's data.
    const cloud = new Set(['realms', 'members', 'roles'])
    const all = db.tables.map((t) => t.name).filter((n) => !n.startsWith('$') && !n.startsWith('_') && !cloud.has(n))
    expect([...DATA_TABLES].sort()).toEqual(all.filter((n) => n !== 'kv').sort())
  })
})
