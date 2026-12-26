import { Download, ExternalLink, Share2, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { removeWithUndo, toast } from '../../components/Toast'
import { Button, Field, Sheet } from '../../components/ui'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { VaultItem } from '../../types'
import { VaultChangedError, dropDraft, holdDraft, type NoteDraft, readData, readNote, renameItem, saveNote, sizeWords, touchVault, viewType } from './vault'

/** Renames in the background; says so if the vault changed on another device meanwhile. */
function rename(vaultKey: CryptoKey, item: VaultItem, name: string) {
  renameItem(vaultKey, item, name).catch((e: unknown) => toast(e instanceof VaultChangedError ? e.message : t('Couldn’t rename it.'), { tone: 'error' }))
}

/** No spell check (which can send the text off the device), autocorrect or suggestions. */
const PRIVATE_INPUT = { spellCheck: false, autoCorrect: 'off', autoComplete: 'off' } as const

/** A note in the vault: opened while the sheet is up, sealed again on Save. */
export function VaultNoteSheet({ vaultKey, item, title: initialTitle, draft, onClose }: { vaultKey: CryptoKey; item: VaultItem | null; title: string; draft?: NoteDraft | null; onClose: () => void }) {
  const [title, setTitle] = useState(draft?.title ?? initialTitle)
  const [text, setText] = useState<string | null>(draft?.text ?? (item ? null : ''))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const titleTyped = useRef(!!draft)
  const textTyped = useRef(draft?.text != null)

  // What hasn't been saved, for the vault to keep if it locks now.
  const unsaved = useRef<NoteDraft | null>(null)
  useEffect(() => {
    unsaved.current = titleTyped.current || textTyped.current ? { id: item?.id ?? null, title, text: textTyped.current ? text : null } : null
  })
  useEffect(() => holdDraft(() => unsaved.current), [])

  // Runs again whenever anything in the vault changes: it must never replace what's being typed.
  useEffect(() => {
    if (!item) return
    let live = true
    readNote(vaultKey, item)
      .then((note) => live && !textTyped.current && setText(note))
      .catch(() => live && setError(t('This note can’t be opened with the current passphrase.')))
    return () => {
      live = false
    }
  }, [item, vaultKey])

  async function save() {
    if (text === null || busy) return
    setBusy(true)
    try {
      await saveNote(vaultKey, item?.id ?? null, title, text)
      // It may have locked while saving: don't offer to save it a second time.
      dropDraft()
      haptic('success')
      onClose()
    } catch (e) {
      toast(e instanceof VaultChangedError ? e.message : t('Couldn’t save the note.'), { tone: 'error' })
      setBusy(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={item ? t('Note') : t('New note')}
      footer={
        <>
          {item ? (
            <Button
              variant="danger"
              onClick={async () => {
                await removeWithUndo('vault', item.id, t('Deleted from the vault'))
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" disabled={text === null || busy || (!title.trim() && !text?.trim())} onClick={() => void save()}>
            {busy ? t('Encrypting…') : t('Save')}
          </Button>
        </>
      }
    >
      <div className="space-y-4" onKeyDown={touchVault}>
        {draft && <p className="text-sm text-amber-700 dark:text-amber-300">{t('Not saved yet: this is what you were writing when the vault locked.')}</p>}
        <Field label={t('Title')}>
          <input
            className="field"
            value={title}
            onChange={(e) => {
              titleTyped.current = true
              setTitle(e.target.value)
            }}
            placeholder={t('e.g. Passport details')}
            autoFocus={!item}
            {...PRIVATE_INPUT}
          />
        </Field>
        {error ? (
          <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
        ) : text === null ? (
          <p className="text-sm text-slate-400">{t('Opening…')}</p>
        ) : (
          <Field label={t('Note')}>
            <textarea
              className="field min-h-48 resize-y font-mono text-sm"
              rows={8}
              value={text}
              onChange={(e) => {
                textTyped.current = true
                setText(e.target.value)
              }}
              placeholder={t('Only you can read this.')}
              {...PRIVATE_INPUT}
            />
          </Field>
        )}
      </div>
    </Sheet>
  )
}

/** A photo or PDF from the vault: decrypted into memory to view, open, share or download. */
export function VaultFileSheet({ vaultKey, item, title, onClose }: { vaultKey: CryptoKey; item: VaultItem; title: string; onClose: () => void }) {
  const [file, setFile] = useState<{ url: string; blob: Blob } | null>(null)
  const [error, setError] = useState('')
  const [name, setName] = useState(title)
  // Only types that can't run code open as themselves (see viewType).
  const type = viewType(item.mime)
  const isImage = type.startsWith('image/')

  useEffect(() => {
    let url = ''
    let live = true
    readData(vaultKey, item)
      .then((bytes) => {
        if (!live) return
        const blob = new Blob([bytes], { type })
        url = URL.createObjectURL(blob)
        setFile({ url, blob })
      })
      .catch(() => live && setError(t('This file can’t be opened with the current passphrase.')))
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
    // The contents only: any change in the vault gives a new object, and the view would reload.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, item.data, item.iv, vaultKey, type])

  const canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([file.blob], title, { type: file.blob.type })] })

  async function share() {
    if (!file) return
    try {
      await navigator.share({ files: [new File([file.blob], title, { type: file.blob.type })], title })
    } catch {
      /* cancelled */
    }
  }

  return (
    <Sheet
      open
      onClose={() => {
        if (name.trim() && name !== title) rename(vaultKey, item, name)
        onClose()
      }}
      title={isImage ? t('Photo') : t('File')}
      footer={
        <>
          <Button
            variant="danger"
            onClick={async () => {
              await removeWithUndo('vault', item.id, t('Deleted from the vault'))
              onClose()
            }}
          >
            <Trash2 size={16} /> {t('Delete')}
          </Button>
          <div className="flex gap-2">
            {canShare && (
              <Button onClick={() => void share()}>
                <Share2 size={15} /> {t('Share')}
              </Button>
            )}
            {file && (
              <a
                href={file.url}
                download={title}
                onClick={() => haptic()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-accent-700"
              >
                <Download size={15} /> {t('Download')}
              </a>
            )}
          </div>
        </>
      }
    >
      <Field label={t('Name')}>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== title && rename(vaultKey, item, name)} />
      </Field>
      <p className="mt-1 mb-3 text-xs text-slate-400">{t('{size} · stays encrypted; only this view is opened', { size: sizeWords(item.size) })}</p>
      {error ? (
        <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
      ) : !file ? (
        <p className="text-sm text-slate-400">{t('Opening…')}</p>
      ) : isImage ? (
        <img src={file.url} alt={title} className="max-h-[60dvh] w-full rounded-xl bg-slate-100 object-contain dark:bg-slate-800" />
      ) : (
        <div className="flex flex-col items-start gap-3">
          {type === 'application/pdf' && <iframe src={file.url} title={title} className="hidden h-[60dvh] w-full rounded-xl border border-slate-200 md:block dark:border-slate-700" />}
          <Button onClick={() => window.open(file.url, '_blank', 'noopener')}>
            <ExternalLink size={15} className="rtl:-scale-x-100" /> {t('Open')}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
