import { useLiveQuery } from 'dexie-react-hooks'
import { FileText, ImageIcon, KeyRound, Lock, LockOpen, Paperclip, Plus, ShieldAlert, StickyNote } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { db } from '../../db'
import { readPref } from '../../lib/prefs'
import { toast } from '../../components/Toast'
import { Button, Card, Empty, Field, PageHeader, Sheet, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { t, tn } from '../../i18n'
import { tx } from '../../i18n/react'
import { formatDate } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { VaultItem } from '../../types'
import { VAULT_PREF, addFile, changePassphrase, dropDraft, eraseVault, holdOpen, lockVault, openDraft, type NoteDraft, readTitle, setUpVault, sizeWords, touchVault, unlock, useVaultKey } from './vault'
import { passphraseProblem } from './vaultCrypto'
import { VaultFileSheet, VaultNoteSheet } from './VaultSheets'
import { TabSkeleton } from '../help/Loading'

/** Life → Vault: encrypted notes and files behind a passphrase only you know. */
export function VaultTab() {
  const header = useLiveQuery(() => readPref<{ salt?: string }>(VAULT_PREF).then((v) => v?.salt ?? null), [])
  const count = useLiveQuery(() => db.vault.count(), [])
  const key = useVaultKey()

  if (header === undefined || count === undefined) return <TabSkeleton rows={2} header={false} />
  if (!header) return <SetUp />
  if (!key) return <Unlock count={count} />
  return <Unlocked vaultKey={key} />
}

function Warning() {
  return (
    <div className="flex gap-2.5 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-100">
      <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" />
      <p>
        {tx('{warning} Not by you, not by {app}, not by anyone: that’s what keeps it private. Write it down somewhere safe.', { warning: <strong>{t('A forgotten passphrase can’t be recovered.')}</strong> }, { app: APP_NAME })}
      </p>
    </div>
  )
}

function SetUp() {
  const [pass, setPass] = useState('')
  const [again, setAgain] = useState('')
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const problem = pass ? passphraseProblem(pass) : null
  const mismatch = !!again && again !== pass
  const canCreate = !!pass && !problem && pass === again && ok && !busy

  async function create() {
    if (!canCreate) return
    setBusy(true)
    setError('')
    try {
      await setUpVault(pass)
      haptic('success')
      toast(t('Vault ready'), { tone: 'success' })
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t set up the vault.'))
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-lg">
      <div className="card p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
            <KeyRound size={20} />
          </span>
          <div>
            <h2 className="text-lg leading-tight font-semibold">{t('Set up your vault')}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('For passport scans, insurance details, codes and other private things.')}</p>
          </div>
        </div>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
          {t('Everything in it is encrypted on this device with a passphrase only you know, before it’s saved or synced. {app} never stores the passphrase.', { app: APP_NAME })}
        </p>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void create()
          }}
        >
          <Field label={t('Passphrase')} hint={problem ?? t('A few random words are strong and easy to remember.')}>
            <input className="field" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" autoFocus />
          </Field>
          <Field label={t('Type it again')} hint={mismatch ? t('These don’t match yet.') : undefined}>
            <input className="field" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
          </Field>
          <Warning />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-accent-600" checked={ok} onChange={(e) => setOk(e.target.checked)} />
            {t('I understand that if I forget it, what’s inside is gone for good.')}
          </label>
          {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
          <Button type="submit" variant="primary" className="w-full" disabled={!canCreate}>
            {busy ? t('Setting up…') : t('Create vault')}
          </Button>
        </form>
      </div>
    </div>
  )
}

function Unlock({ count }: { count: number }) {
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [forgot, setForgot] = useState(false)

  async function go() {
    if (!pass || busy) return
    setBusy(true)
    setError('')
    const ok = await unlock(pass).catch(() => false)
    setBusy(false)
    if (ok) {
      haptic('success')
      setPass('')
    } else {
      haptic('warning')
      setError(t('That passphrase doesn’t open this vault.'))
    }
  }

  return (
    <div className="mx-auto max-w-sm">
      <div className="card p-5 text-center">
        <span className="mx-auto mb-3 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
          <Lock size={22} />
        </span>
        <h2 className="text-lg font-semibold">{t('Vault locked')}</h2>
        <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
          {count ? tn(count, '{n} item inside. Enter your passphrase to open it.', '{n} items inside. Enter your passphrase to open it.') : t('Nothing inside yet. Enter your passphrase to open it.')}
        </p>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void go()
          }}
        >
          <input className="field text-center" type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder={t('Passphrase')} aria-label={t('Vault passphrase')} autoComplete="current-password" autoFocus />
          {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
          <Button type="submit" variant="primary" className="w-full" disabled={!pass || busy}>
            {busy ? t('Unlocking…') : t('Unlock')}
          </Button>
        </form>
        <button type="button" onClick={() => setForgot(true)} className="mt-4 text-xs text-slate-400 underline-offset-2 hover:underline">
          {t('Forgot your passphrase?')}
        </button>
      </div>
      {forgot && <EraseSheet count={count} onClose={() => setForgot(false)} />}
    </div>
  )
}

function EraseSheet({ count, onClose }: { count: number; onClose: () => void }) {
  const [typed, setTyped] = useState('')
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Start the vault again')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Keep it')}
          </Button>
          <Button
            variant="danger"
            disabled={typed.trim().toUpperCase() !== 'ERASE'}
            onClick={async () => {
              await eraseVault()
              haptic('warning')
              toast(t('Vault erased. You can set up a new one.'))
              onClose()
            }}
          >
            {t('Erase vault')}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
        {count
          ? tn(count, 'Without the passphrase, nothing can open what’s inside. The only way forward is to erase the {n} item in it and set up a new vault. This can’t be undone, on any of your devices.', 'Without the passphrase, nothing can open what’s inside. The only way forward is to erase the {n} items in it and set up a new vault. This can’t be undone, on any of your devices.')
          : t('Without the passphrase, nothing can open what’s inside. The only way forward is to erase it and set up a new vault. This can’t be undone, on any of your devices.')}
      </p>
      <Field label={t('Type {word} to confirm', { word: 'ERASE' })}>
        <input className="field" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" />
      </Field>
    </Sheet>
  )
}

function Unlocked({ vaultKey }: { vaultKey: CryptoKey }) {
  const items = useLiveQuery(() => db.vault.toArray(), [])
  const [titles, setTitles] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<VaultItem | 'new-note' | null>(null)
  const [changing, setChanging] = useState(false)
  const [adding, setAdding] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<NoteDraft | null>(null)

  // A note that was being written when the vault locked opens again.
  useEffect(() => {
    let live = true
    void openDraft(vaultKey).then(async (d) => {
      if (!d) return
      // Deleted elsewhere meanwhile: offered as a new note, so the writing isn't lost.
      const item = d.id ? await db.vault.get(d.id) : undefined
      if (!live) return
      setDraft(d)
      setOpen(item ?? 'new-note')
    })
    return () => {
      live = false
    }
  }, [vaultKey])

  function closeNote() {
    dropDraft()
    setDraft(null)
    setOpen(null)
  }

  // Titles are encrypted too: open them while the vault is unlocked.
  useEffect(() => {
    if (!items) return
    let live = true
    void Promise.all(items.map(async (i) => [`${i.id}:${i.updatedAt}`, await readTitle(vaultKey, i)] as const)).then((pairs) => {
      if (live) setTitles(Object.fromEntries(pairs))
    })
    return () => {
      live = false
    }
  }, [items, vaultKey])

  async function onFile(file: File | undefined) {
    holdOpen(false)
    if (!file) return
    setAdding(true)
    try {
      await addFile(vaultKey, file)
      haptic('success')
      toast(t('Added {name} to the vault', { name: file.name || t('file') }), { tone: 'success' })
    } catch (e) {
      toast(e instanceof Error ? e.message : t('Couldn’t add that file.'), { tone: 'error' })
    } finally {
      setAdding(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  if (!items) return <TabSkeleton rows={3} />
  const sorted = [...items].sort((a, b) => b.updatedAt - a.updatedAt)
  const titleOf = (i: VaultItem) => titles[`${i.id}:${i.updatedAt}`]
  const current = open && open !== 'new-note' ? items.find((i) => i.id === open.id) : undefined

  return (
    <div onPointerDown={touchVault} onKeyDown={touchVault}>
      <PageHeader
        subtitle={
          <span className="flex items-center gap-1.5">
            <LockOpen size={14} className="text-emerald-500" /> {t('Open · locks after 5 minutes or when you leave {app}', { app: APP_NAME })}
          </span>
        }
        action={
          <Button
            size="sm"
            onClick={() => {
              haptic()
              lockVault()
            }}
          >
            <Lock size={14} /> {t('Lock')}
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <Button variant="primary" size="sm" onClick={() => setOpen('new-note')}>
          <Plus size={15} /> {t('Note')}
        </Button>
        <Button
          size="sm"
          disabled={adding}
          onClick={() => {
            holdOpen(true)
            // Choosing nothing fires no change event: stop holding the vault open then too.
            fileInput.current?.addEventListener('cancel', () => holdOpen(false), { once: true })
            fileInput.current?.click()
          }}
        >
          <Paperclip size={15} /> {adding ? t('Encrypting…') : t('Photo or PDF')}
        </Button>
        <input ref={fileInput} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        <span className="ms-auto" />
        <Button size="sm" variant="ghost" onClick={() => setChanging(true)}>
          <KeyRound size={14} /> {t('Change passphrase')}
        </Button>
      </div>

      {sorted.length === 0 ? (
        <div className="card">
          <Empty icon={<Lock size={40} />} title={t('Your vault is empty')}>
            {t('Add a note (codes, account details) or a photo or PDF up to 2 MB (passport, insurance). Photos are shrunk to save space.')}
          </Empty>
        </div>
      ) : (
        <ul className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
          {sorted.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => setOpen(i)} className="flex w-full items-center gap-3 px-4 py-3 text-start transition hover:bg-slate-50 dark:hover:bg-slate-800/60">
                <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', i.kind === 'note' ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300' : 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300')}>
                  {i.kind === 'note' ? <StickyNote size={17} /> : i.mime?.startsWith('image/') ? <ImageIcon size={17} /> : <FileText size={17} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{titleOf(i) ?? '…'}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {i.kind === 'note' ? t('Note') : i.mime === 'application/pdf' ? 'PDF' : t('Photo')} · {sizeWords(i.size)} · {formatDate(new Date(i.updatedAt), { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {open === 'new-note' && <VaultNoteSheet vaultKey={vaultKey} item={null} title="" draft={draft?.id && items?.some((i) => i.id === draft.id) ? null : draft} onClose={closeNote} />}
      {current?.kind === 'note' && <VaultNoteSheet key={current.id} vaultKey={vaultKey} item={current} title={titleOf(current) ?? ''} draft={draft?.id === current.id ? draft : null} onClose={closeNote} />}
      {current?.kind === 'file' && <VaultFileSheet vaultKey={vaultKey} item={current} title={titleOf(current) ?? t('File')} onClose={() => setOpen(null)} />}
      {changing && <ChangeSheet vaultKey={vaultKey} onClose={() => setChanging(false)} />}
    </div>
  )
}

function ChangeSheet({ vaultKey, onClose }: { vaultKey: CryptoKey; onClose: () => void }) {
  const [pass, setPass] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const problem = pass ? passphraseProblem(pass) : null
  const can = !!pass && !problem && pass === again && !busy

  async function save() {
    if (!can) return
    setBusy(true)
    setError('')
    try {
      await changePassphrase(vaultKey, pass)
      haptic('success')
      toast(t('Passphrase changed'), { tone: 'success' })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t change it. Nothing was changed.'))
      setBusy(false)
    }
  }

  return (
    <Sheet
      open
      onClose={busy ? () => undefined : onClose}
      title={t('Change passphrase')}
      footer={
        <>
          <span />
          <Button variant="primary" disabled={!can} onClick={() => void save()}>
            {busy ? t('Re-encrypting…') : t('Change')}
          </Button>
        </>
      }
    >
      <Card className="mb-4 border-0 bg-slate-50 p-3 shadow-none dark:bg-slate-800/60">
        <p className="text-sm text-slate-600 dark:text-slate-300">{t('Everything in the vault is encrypted again with the new passphrase. Your other devices will need the new one too.')}</p>
      </Card>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Field label={t('New passphrase')} hint={problem ?? undefined}>
          <input className="field" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" autoFocus />
        </Field>
        <Field label={t('Type it again')} hint={again && again !== pass ? t('These don’t match yet.') : undefined}>
          <input className="field" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
        </Field>
        <Warning />
        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      </form>
    </Sheet>
  )
}
