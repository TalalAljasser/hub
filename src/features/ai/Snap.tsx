import { Camera, ImagePlus, Receipt } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, Field, Sheet } from '../../components/ui'
import { aiJson, clip, imageForAi, nowForAi, type AiImage } from '../../lib/ai'
import { todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { OTHER, findCategory, guessCategory } from '../money/categories'
import { currencyOptions, formatExpense } from '../money/format'
import { useMoneyPrefs } from '../money/hooks'
import { addExpense, deleteExpense } from '../money/store'
import { createDrafts } from './create'
import { parseReceipt, parseSnap, readAmount, type Draft, type ReceiptDraft } from './items'
import { AddSelected, AiNotReady, DraftList, ErrorNote, Thinking } from './parts'
import { aiErrorText, useAiState } from './status'

/**
 * Snap to add: a photo of a poster, letter or timetable becomes events and tasks; a
 * receipt becomes a Money entry. Nothing is saved until you confirm.
 */
export function SnapSheet({ open, onClose, mode }: { open: boolean; onClose: () => void; mode: 'events' | 'receipt' }) {
  const state = useAiState(open)
  const [prefs] = useMoneyPrefs()
  const camera = useRef<HTMLInputElement>(null)
  const library = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState('')
  const [image, setImage] = useState<AiImage | null>(null)
  const [busy, setBusy] = useState<'read' | 'save' | null>(null)
  const [error, setError] = useState('')
  const [drafts, setDrafts] = useState<Draft[] | null>(null)
  const [note, setNote] = useState('')
  const [receipt, setReceipt] = useState<ReceiptDraft | null>(null)

  // Let go of the picture when it's replaced or the sheet closes.
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  function reset() {
    setPreview('')
    setImage(null)
    setDrafts(null)
    setReceipt(null)
    setNote('')
    setError('')
  }

  function close() {
    if (busy === 'read') return
    reset()
    onClose()
  }

  async function pick(file: File | undefined) {
    if (!file) return
    reset()
    setPreview(URL.createObjectURL(file))
    setBusy('read')
    try {
      const img = await imageForAi(file)
      setImage(img)
      await read(img)
    } catch (e) {
      setError(e instanceof Error && /picture/.test(e.message) ? e.message : 'Couldn’t open that picture. Try another one.')
      setBusy(null)
    }
  }

  async function read(img: AiImage | null = image) {
    if (!img) return
    setBusy('read')
    setError('')
    const today = todayKey()
    try {
      if (mode === 'events') {
        const raw = await aiJson<unknown>({ feature: 'snap-events', data: { now: nowForAi() }, images: [img] })
        const { items, note: why } = parseSnap(raw, today)
        setDrafts(items.length ? items : null)
        setNote(items.length ? '' : why || 'Nothing to add was found in that picture.')
      } else {
        const categories = prefs.categories.length ? prefs.categories : [OTHER]
        const raw = await aiJson<unknown>({
          feature: 'snap-receipt',
          data: { now: nowForAi(), currency: clip(prefs.currency, 10), categories: categories.slice(0, 60).map((c) => clip(c, 60)) },
          images: [img],
        })
        const fallback = findCategory(OTHER, categories) ?? categories[0]
        const r = parseReceipt(raw, { categories, currency: prefs.currency, today, fallbackCategory: fallback })
        // Claude's pick, unless it fell back and the merchant name says more.
        setReceipt(r.category === fallback && r.merchant ? { ...r, category: guessCategory(r.merchant, categories) } : r)
      }
    } catch (e) {
      setError(aiErrorText(e))
    } finally {
      setBusy(null)
    }
  }

  async function addEvents() {
    if (!drafts) return
    setBusy('save')
    try {
      const { text, undo } = await createDrafts(drafts)
      haptic('success')
      toast(text, { tone: 'success', undo })
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t add them. Try again.')
    } finally {
      setBusy(null)
    }
  }

  async function saveReceipt() {
    const amount = receipt && readAmount(receipt.amount)
    if (!receipt || !amount) return
    setBusy('save')
    try {
      const e = await addExpense({ amount, currency: receipt.currency, category: receipt.category, note: receipt.merchant.trim(), date: receipt.date, source: 'manual' })
      haptic('success')
      toast(`Added ${formatExpense(e.amount, e.currency)} · ${e.category}`, { tone: 'success', undo: () => deleteExpense(e.id) })
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save it. Try again.')
    } finally {
      setBusy(null)
    }
  }

  const title = mode === 'events' ? 'Snap to add' : 'Scan a receipt'
  const picked = !!preview
  const footer =
    mode === 'events' && drafts ? (
      <>
        <Button variant="ghost" onClick={reset} disabled={!!busy}>
          New photo
        </Button>
        <AddSelected drafts={drafts} busy={busy === 'save'} onAdd={() => void addEvents()} />
      </>
    ) : mode === 'receipt' && receipt ? (
      <>
        <Button variant="ghost" onClick={reset} disabled={!!busy}>
          New photo
        </Button>
        <Button variant="primary" disabled={!!busy || !readAmount(receipt.amount) || !receipt.date} onClick={() => void saveReceipt()}>
          <Receipt size={16} /> Add to Money
        </Button>
      </>
    ) : undefined

  return (
    <Sheet open={open} onClose={close} title={title} footer={footer}>
      <div className="space-y-3">
        <AiNotReady state={state} />
        <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
        <input ref={library} type="file" accept="image/*" className="hidden" onChange={(e) => void pick(e.target.files?.[0]).finally(() => (e.target.value = ''))} />

        {!picked && (
          <>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {mode === 'events'
                ? 'Take a photo of a poster, letter, timetable or screenshot. Claude finds the dates, and you choose what goes in your calendar and tasks.'
                : 'Take a photo of a receipt. Claude reads the total, the shop and the date, and you check it before it goes into Money.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="primary" className="py-3" disabled={state !== 'ready'} onClick={() => camera.current?.click()}>
                <Camera size={18} /> Take a photo
              </Button>
              <Button className="py-3" disabled={state !== 'ready'} onClick={() => library.current?.click()}>
                <ImagePlus size={18} /> Choose a picture
              </Button>
            </div>
          </>
        )}

        {picked && (
          <div className="flex items-start gap-3">
            <img src={preview} alt="Your photo" className="h-24 w-20 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700" />
            <div className="min-w-0 flex-1">
              {busy === 'read' && <Thinking text={mode === 'events' ? 'Reading the dates…' : 'Reading the receipt…'} />}
              {!busy && !error && note && <p className="py-2 text-sm text-slate-600 dark:text-slate-300">{note}</p>}
              {!busy && drafts && <p className="py-2 text-sm text-slate-600 dark:text-slate-300">Check these, untick anything you don’t want, then add them.</p>}
              {!busy && receipt && !receipt.isReceipt && <p className="py-2 text-sm text-amber-700 dark:text-amber-300">That doesn’t look like a receipt. Fill it in yourself or try another photo.</p>}
              {!busy && (note || error) && (
                <Button size="sm" className="mt-1" onClick={() => library.current?.click()}>
                  <ImagePlus size={14} /> Try another picture
                </Button>
              )}
            </div>
          </div>
        )}

        {error && <ErrorNote text={error} onRetry={image ? () => void read() : undefined} />}

        {drafts && <DraftList drafts={drafts} onChange={setDrafts} />}

        {receipt && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount">
              <input className="field" inputMode="decimal" value={receipt.amount} onChange={(e) => setReceipt({ ...receipt, amount: e.target.value })} placeholder="0.00" />
            </Field>
            <Field label="Currency">
              <select className="field" value={receipt.currency} onChange={(e) => setReceipt({ ...receipt, currency: e.target.value })}>
                {[...new Set([prefs.currency, ...currencyOptions(receipt.currency)])].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <div className="col-span-2">
              <Field label="Where">
                <input className="field" value={receipt.merchant} onChange={(e) => setReceipt({ ...receipt, merchant: e.target.value })} placeholder="Shop or place" />
              </Field>
            </div>
            <Field label="Date">
              <input type="date" className="field" value={receipt.date} max={todayKey()} onChange={(e) => setReceipt({ ...receipt, date: e.target.value })} />
            </Field>
            <Field label="Category">
              <select className="field" value={receipt.category} onChange={(e) => setReceipt({ ...receipt, category: e.target.value })}>
                {[...new Set([...prefs.categories, receipt.category])].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </div>
    </Sheet>
  )
}
