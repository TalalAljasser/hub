import { useSyncExternalStore } from 'react'
import { db, newId } from '../../db'
import { formatNumber, t } from '../../i18n'
import { deletePref, readPref, writePref } from '../../lib/prefs'
import type { VaultItem } from '../../types'
import { createVault, keyOpens, open, openText, seal, sealText, unlockVault, type Sealed, type VaultHeader } from './vaultCrypto'

/**
 * The vault while Hub is open: the key lives only in this module's memory (never stored,
 * never synced) and is dropped after a few minutes without use, when Hub goes into the
 * background, or on Lock. Items are stored encrypted, titles included.
 */

export const VAULT_PREF = 'vault'
export const LOCK_AFTER_MS = 5 * 60_000
export const MAX_FILE_BYTES = 2 * 1024 * 1024

let key: CryptoKey | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let hold = false
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

/** A note being written when the vault locked. `text` is null if only the title was changed. */
export interface NoteDraft {
  id: string | null
  title: string
  text: string | null
}

let writing: (() => NoteDraft | null) | null = null
/** That draft, sealed with the key and held in memory only, until it's offered back. */
let kept: Promise<Sealed> | null = null

/** The open note sheet says how to read what hasn't been saved; returns how to stop. */
export function holdDraft(read: () => NoteDraft | null): () => void {
  writing = read
  return () => {
    if (writing === read) writing = null
  }
}

/** The draft kept at the last lock, if this key opens it. It stays until dropDraft. */
export async function openDraft(k: CryptoKey): Promise<NoteDraft | null> {
  if (!kept) return null
  try {
    return JSON.parse(await openText(k, await kept, 'draft')) as NoteDraft
  } catch {
    return null
  }
}

/** Saved or closed by you: nothing left to offer. */
export function dropDraft(): void {
  kept = null
}

export function lockVault(): void {
  clearTimeout(timer)
  if (!key) return
  // Sealed before the key goes: locking closes the sheet, and what was typed with it.
  const draft = writing?.()
  if (draft) kept = sealText(key, JSON.stringify(draft), 'draft')
  key = null
  emit()
}

/** Keeps the vault open a few more minutes (call on any use). */
export function touchVault(): void {
  if (!key) return
  clearTimeout(timer)
  timer = setTimeout(lockVault, LOCK_AFTER_MS)
}

/** While choosing a file the page can briefly look hidden; don't lock for that. */
export function holdOpen(on: boolean): void {
  hold = on
  if (on) setTimeout(() => (hold = false), 120_000)
}

function setKey(k: CryptoKey) {
  key = k
  touchVault()
  emit()
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !hold) lockVault()
  })
  window.addEventListener('pagehide', () => lockVault())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
const snapshot = () => key

/** The key while unlocked; null when locked. */
export function useVaultKey(): CryptoKey | null {
  return useSyncExternalStore(subscribe, snapshot)
}

/* ---------- Header (salt + check value, synced) ---------- */

export async function getHeader(): Promise<VaultHeader | null> {
  const v = await readPref<Partial<VaultHeader>>(VAULT_PREF)
  return v?.salt && v.check && v.iterations ? (v as VaultHeader) : null
}

export async function setUpVault(passphrase: string): Promise<void> {
  if (await getHeader()) throw new Error(t('There’s already a vault. Unlock it instead.'))
  const { header, key: k } = await createVault(passphrase)
  await writePref(VAULT_PREF, header)
  setKey(k)
}

/** True if the passphrase opened it. */
export async function unlock(passphrase: string): Promise<boolean> {
  const header = await getHeader()
  if (!header) return false
  const k = await unlockVault(passphrase, header)
  if (k) setKey(k)
  return !!k
}

/** The vault was changed on another device (a new passphrase, or erased) while it was open here. */
export class VaultChangedError extends Error {
  constructor() {
    super(t('The vault was changed on another device, perhaps a new passphrase. Unlock it again.'))
  }
}

/**
 * Before anything is sealed: the key must still open the vault as it's saved now. If the
 * passphrase was changed on another device while the vault was open here, an item sealed
 * with the old key could never be opened with the new passphrase. Locks and throws if not.
 */
async function checkKey(k: CryptoKey): Promise<VaultHeader> {
  const header = await getHeader()
  if (header && (await keyOpens(k, header))) return header
  lockVault()
  throw new VaultChangedError()
}

/* ---------- Items ---------- */

const pack = (s: Sealed) => `${s.iv}.${s.data}`
const unpack = (s: string): Sealed => {
  const [iv, data] = s.split('.')
  return { iv, data }
}

export interface OpenedTitle {
  id: string
  title: string
}

export async function readTitle(k: CryptoKey, item: VaultItem): Promise<string> {
  try {
    return await openText(k, unpack(item.title), `title:${item.id}`)
  } catch {
    return t('Can’t be opened')
  }
}

export async function readData(k: CryptoKey, item: VaultItem): Promise<Uint8Array<ArrayBuffer>> {
  return open(k, { data: item.data, iv: item.iv }, `data:${item.id}`)
}

export async function readNote(k: CryptoKey, item: VaultItem): Promise<string> {
  return new TextDecoder().decode(await readData(k, item))
}

async function sealItem(k: CryptoKey, id: string, title: string, bytes: Uint8Array<ArrayBuffer>) {
  const [t, d] = await Promise.all([sealText(k, title, `title:${id}`), seal(k, bytes, `data:${id}`)])
  return { title: pack(t), data: d.data, iv: d.iv }
}

export async function saveNote(k: CryptoKey, id: string | null, title: string, text: string): Promise<string> {
  touchVault()
  await checkKey(k)
  const now = Date.now()
  const itemId = id ?? newId()
  const bytes = new TextEncoder().encode(text)
  const sealed = await sealItem(k, itemId, title.trim() || t('Note'), bytes)
  const cur = id ? await db.vault.get(id) : undefined
  await db.vault.put({ ...cur, id: itemId, kind: 'note', mime: 'text/plain', size: bytes.length, ...sealed, createdAt: cur?.createdAt ?? now, updatedAt: now })
  return itemId
}

/** Photos are shrunk (longest side 2000px, JPEG) to keep them small; anything else must be under 2 MB. */
export async function prepareFile(file: File): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: string; name: string }> {
  let blob: Blob = file
  let name = file.name || t('File')
  const compressible = /^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)
  if (compressible) {
    try {
      const bitmap = await createImageBitmap(file)
      const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')!
      // JPEG has no transparency and would turn it black: paint it white.
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      const jpeg = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.82))
      if (jpeg && (jpeg.size < file.size || file.size > MAX_FILE_BYTES || !/jpeg/i.test(file.type))) {
        blob = jpeg
        name = name.replace(/\.(png|webp|heic|heif|jpe?g)$/i, '') + '.jpg'
      }
    } catch {
      /* keep the original if it can't be drawn */
    }
  }
  if (blob.size > MAX_FILE_BYTES) throw new Error(t('That’s {size} MB. Files can be up to 2 MB.', { size: formatNumber(blob.size / 1024 / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }))
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || file.type || 'application/octet-stream', name }
}

export async function addFile(k: CryptoKey, file: File): Promise<string> {
  const { bytes, mime, name } = await prepareFile(file)
  touchVault()
  await checkKey(k)
  const id = newId()
  const now = Date.now()
  const sealed = await sealItem(k, id, name, bytes)
  await db.vault.add({ id, kind: 'file', mime, size: bytes.length, ...sealed, createdAt: now, updatedAt: now })
  return id
}

export async function renameItem(k: CryptoKey, item: VaultItem, title: string): Promise<void> {
  touchVault()
  await checkKey(k)
  const sealed = await sealText(k, title.trim() || t('Untitled'), `title:${item.id}`)
  await db.vault.update(item.id, { title: pack(sealed), updatedAt: Date.now() })
}

/**
 * A new passphrase: everything is opened with the old key and sealed again with the new
 * one, then saved in one go (so it's all or nothing). If anything in the vault changed
 * meanwhile (synced from another device), nothing is saved: it would be left sealed with
 * the old passphrase, or an edit made there lost.
 */
export async function changePassphrase(oldKey: CryptoKey, passphrase: string): Promise<void> {
  const before = await checkKey(oldKey)
  const items = await db.vault.toArray()
  const { header, key: k } = await createVault(passphrase)
  const resealed: VaultItem[] = []
  for (const item of items) {
    // The browser's own decrypt error is empty or in English: say what to do instead.
    const [title, data] = await Promise.all([openText(oldKey, unpack(item.title), `title:${item.id}`), readData(oldKey, item)]).catch(() => {
      throw new Error(t('An item in the vault can’t be opened, so nothing was changed. Delete it, then try again.'))
    })
    resealed.push({ ...item, ...(await sealItem(k, item.id, title, data)), updatedAt: Date.now() })
  }
  await db.transaction('rw', db.vault, db.prefs, async () => {
    const now = new Map<string, number>()
    await db.vault.each((i) => void now.set(i.id, i.updatedAt))
    const salt = (await getHeader())?.salt
    if (salt !== before.salt || !sameItems(items, now)) {
      throw new Error(t('Something in the vault changed on another device while this was running. Nothing was changed: try again.'))
    }
    await db.vault.bulkPut(resealed)
    await writePref(VAULT_PREF, header)
  })
  setKey(k)
}

/** The same items, none changed since (by id and updatedAt). */
export function sameItems(before: Pick<VaultItem, 'id' | 'updatedAt'>[], now: Map<string, number>): boolean {
  return before.length === now.size && before.every((i) => now.get(i.id) === i.updatedAt)
}

/** Forgot the passphrase: removes every vault item and the vault itself. Can't be undone. */
export async function eraseVault(): Promise<void> {
  lockVault()
  dropDraft()
  await db.transaction('rw', db.vault, db.prefs, async () => {
    await db.vault.clear()
    await deletePref(VAULT_PREF)
  })
}

/** Types a vault file may be opened as; anything else opens as a plain download. */
const VIEWABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif', 'application/pdf', 'text/plain'])

/**
 * The type to open a decrypted file as. A file opened from the vault runs as Hub, so an
 * HTML or SVG file kept as itself could run code with all your data: those open as plain
 * downloads instead.
 */
export function viewType(mime: string | undefined): string {
  const m = (mime ?? '').toLowerCase().split(';')[0].trim()
  return VIEWABLE.has(m) ? m : 'application/octet-stream'
}

export function sizeWords(bytes: number): string {
  if (bytes < 1024) return t('{n} bytes', { n: formatNumber(bytes, { useGrouping: false }) })
  if (bytes < 1024 * 1024) return t('{n} KB', { n: formatNumber(Math.round(bytes / 1024), { useGrouping: false }) })
  return t('{n} MB', { n: formatNumber(bytes / 1024 / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })
}
