import { useObservable } from 'dexie-react-hooks'
import { formatDistanceStrict } from 'date-fns'
import { Check, Copy, CreditCard, Loader2, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Button, Card } from '../../components/ui'
import { db } from '../../db'
import { createPayLink, DEFAULT_APPLE_PAY, PAY_LINK_KEY, pullPayments, removePayLink, type ApplePayPrefs } from '../../lib/applepay'
import { useNow, useOnline, useSetting } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { PUSH_CONFIGURED } from '../../lib/push'
import { noteServerError, serverErrorMessage } from '../profile/serverAccess'
import { ServerGated } from '../profile/ServerNote'

/** The message for a failed server call (the calm one when the server isn't open to this account). */
function errText(e: unknown): string {
  noteServerError(e)
  return serverErrorMessage(e)
}

/** Apple Pay auto-log, when this account may use the Hub server. */
export function ApplePayCard(props: { onSeeSpending: () => void }) {
  return (
    <ServerGated>
      <ApplePaySetup {...props} />
    </ServerGated>
  )
}

/** Set up the iPhone automation that sends each card tap to Hub. */
function ApplePaySetup({ onSeeSpending }: { onSeeSpending: () => void }) {
  const [prefs] = usePref<ApplePayPrefs>('applepay', DEFAULT_APPLE_PAY)
  const [saved, setSaved] = useSetting<{ url?: string }>(PAY_LINK_KEY, {})
  const user = useObservable(db.cloud.currentUser)
  const online = useOnline()
  const now = useNow(30_000).getTime()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [note, setNote] = useState('')

  if (!PUSH_CONFIGURED) return null

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setErr('')
    setNote('')
    try {
      await fn()
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const make = () =>
    run(async () => {
      const url = await createPayLink()
      await setSaved({ url })
    })
  const off = () =>
    run(async () => {
      if (!confirm('Turn off Apple Pay auto-log? The iPhone automation stops working. Payments already in Money stay.')) return
      await removePayLink()
      await setSaved({ url: undefined })
    })
  const check = () =>
    run(async () => {
      const n = await pullPayments()
      setNote(n ? `${n} new ${n === 1 ? 'payment' : 'payments'} added.` : 'Nothing new yet.')
    })
  async function copy() {
    if (!saved.url) return
    await navigator.clipboard.writeText(saved.url)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Card title="Apple Pay auto-log" icon={<CreditCard size={16} className="text-accent-500" />}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-500 dark:text-slate-400">
          Every Apple Pay tap (any card in Wallet) shows up here by itself: the shop, the amount and the card. Online payments and
          transfers don’t, so import a statement for those now and then.
        </p>

        {!user?.isLoggedIn ? (
          <p className="text-slate-500 dark:text-slate-400">Sign in to sync first (Settings → Sync & account).</p>
        ) : !prefs.on || !saved.url ? (
          <>
            {prefs.on && !saved.url && (
              <p className="text-slate-500 dark:text-slate-400">
                It’s set up from another device{prefs.lastAt ? ` (last payment ${formatDistanceStrict(prefs.lastAt, now, { addSuffix: true })})` : ''}. To set it up
                again here, make a new link (the old one stops working).
              </p>
            )}
            <Button variant="primary" disabled={busy || !online} onClick={() => void make()}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />} {prefs.on ? 'Make a new link' : 'Set up on this iPhone'}
            </Button>
          </>
        ) : (
          <>
            <ol className="list-decimal space-y-2 pl-5 text-slate-600 dark:text-slate-300">
              <li>
                <button onClick={() => void copy()} className="inline-flex items-center gap-1 font-semibold text-accent-700 dark:text-accent-300">
                  {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy your link'}
                </button>{' '}
                (keep it private).
              </li>
              <li>
                Open <b>Shortcuts</b> → <b>Automation</b> → <b>+</b> → <b>Transaction</b>. Pick your cards, choose <b>Run Immediately</b>, tap{' '}
                <b>Next</b>.
              </li>
              <li>
                Tap <b>New Blank Automation</b>, add <b>Get Contents of URL</b> and paste the link.
              </li>
              <li>
                Tap the arrow next to it: Method <b>POST</b>, Request Body <b>JSON</b>. Add three <b>Text</b> fields:
                <ul className="mt-1 space-y-0.5 text-xs">
                  <li>
                    <b>merchant</b> → Shortcut Input → <b>Merchant</b>
                  </li>
                  <li>
                    <b>amount</b> → Shortcut Input → <b>Amount</b>
                  </li>
                  <li>
                    <b>card</b> → Shortcut Input → <b>Card</b>
                  </li>
                  <li className="text-slate-500 dark:text-slate-400">
                    Optional fourth: <b>type</b> → Shortcut Input → <b>Type</b> (if your Shortcuts offers it), so refunds are spotted
                  </li>
                </ul>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  An amount with a minus sign (or a refund) is logged as money in, not spending.
                </p>
              </li>
              <li>
                Tap <b>Done</b>. Pay with Apple Pay and it lands in Spending.
              </li>
            </ol>
            {prefs.lastAt && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Last payment logged {formatDistanceStrict(prefs.lastAt, now, { addSuffix: true })}.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy || !online} onClick={() => void check()}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Check now
              </Button>
              <Button size="sm" variant="ghost" disabled={busy || !online} onClick={() => void make()}>
                New link
              </Button>
              <Button size="sm" variant="danger" disabled={busy || !online} onClick={() => void off()}>
                Turn off
              </Button>
            </div>
          </>
        )}

        {note && (
          <p className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
            <Check size={14} /> {note}
            {note.includes('added') && (
              <Button size="sm" variant="ghost" onClick={onSeeSpending}>
                See them
              </Button>
            )}
          </p>
        )}
        {err && <p className="text-rose-600 dark:text-rose-400">{err}</p>}
      </div>
    </Card>
  )
}
