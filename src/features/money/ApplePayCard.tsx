import { useObservable } from 'dexie-react-hooks'
import { Check, Copy, CreditCard, Loader2, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Button, Card } from '../../components/ui'
import { db } from '../../db'
import { LOCALE, t, tn } from '../../i18n'
import { tx } from '../../i18n/react'
import { createPayLink, DEFAULT_APPLE_PAY, PAY_LINK_KEY, pullPayments, removePayLink, type ApplePayPrefs } from '../../lib/applepay'
import { useNow, useOnline, useSetting } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { PUSH_CONFIGURED } from '../../lib/push'
import { currentLink } from '../connect/linkCopy'
import { noteServerError, serverErrorMessage } from '../profile/serverAccess'
import { ServerGated } from '../profile/ServerNote'

/** The message for a failed server call (the calm one when the server isn't open to this account). */
function errText(e: unknown): string {
  noteServerError(e)
  return serverErrorMessage(e)
}

/**
 * "5 minutes ago", "in 2 hours": a time from now in the app's language, picking the unit
 * the way date-fns' formatDistanceStrict does.
 */
function ago(at: number, now: number): string {
  const ms = at - now
  const sign = ms > 0 ? 1 : -1
  const mins = Math.abs(ms) / 60_000
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'always' })
  const MONTH = 30 * 1440
  const YEAR = 365 * 1440
  if (mins < 1) return rtf.format(sign * Math.round(Math.abs(ms) / 1000), 'second')
  if (mins < 60) return rtf.format(sign * Math.round(mins), 'minute')
  if (mins < 1440) return rtf.format(sign * Math.round(mins / 60), 'hour')
  if (mins < MONTH) return rtf.format(sign * Math.round(mins / 1440), 'day')
  if (mins < YEAR) {
    const months = Math.round(mins / MONTH)
    return months === 12 ? rtf.format(sign, 'year') : rtf.format(sign * months, 'month')
  }
  return rtf.format(sign * Math.round(mins / YEAR), 'year')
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
  const [saved, setSaved] = useSetting<{ url?: string; made?: number }>(PAY_LINK_KEY, {})
  const link = currentLink(saved, prefs)
  const user = useObservable(db.cloud.currentUser)
  const online = useOnline()
  const now = useNow(30_000).getTime()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [note, setNote] = useState<{ text: string; added: boolean } | null>(null)

  if (!PUSH_CONFIGURED) return null

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setErr('')
    setNote(null)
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
      await setSaved(await createPayLink())
    })
  const off = () =>
    run(async () => {
      if (!confirm(t('Turn off Apple Pay auto-log? The iPhone automation stops working. Payments already in Money stay.'))) return
      await removePayLink()
      await setSaved({ url: undefined, made: undefined })
    })
  const check = () =>
    run(async () => {
      const n = await pullPayments()
      setNote({ text: n ? tn(n, '{n} new payment added.', '{n} new payments added.') : t('Nothing new yet.'), added: n > 0 })
    })
  async function copy() {
    if (!link) return
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Card title={t('Apple Pay auto-log')} icon={<CreditCard size={16} className="text-accent-500" />}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-500 dark:text-slate-400">
          {t(
            'Every Apple Pay tap (any card in Wallet) shows up here by itself: the shop, the amount and the card. Online payments and transfers don’t, so import a statement for those now and then.',
          )}
        </p>

        {!user?.isLoggedIn ? (
          <p className="text-slate-500 dark:text-slate-400">{t('Sign in to sync first (Settings → Sync & account).')}</p>
        ) : !link ? (
          <>
            {prefs.on && (
              <p className="text-slate-500 dark:text-slate-400">
                {prefs.lastAt
                  ? t('It’s set up from another device (last payment {when}). To set it up again here, make a new link (the old one stops working).', {
                      when: ago(prefs.lastAt, now),
                    })
                  : t('It’s set up from another device. To set it up again here, make a new link (the old one stops working).')}
              </p>
            )}
            <Button variant="primary" disabled={busy || !online} onClick={() => void make()}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />} {prefs.on ? t('Make a new link') : t('Set up on this iPhone')}
            </Button>
          </>
        ) : (
          <>
            <ol className="list-decimal space-y-2 ps-5 text-slate-600 dark:text-slate-300">
              <li>
                {tx('{copy} (keep it private).', {
                  copy: (
                    <button onClick={() => void copy()} className="inline-flex items-center gap-1 font-semibold text-accent-700 dark:text-accent-300">
                      {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t('Copied') : t('Copy your link')}
                    </button>
                  ),
                })}
              </li>
              <li>
                {tx('Open {shortcuts} → {automation} → {plus} → {transaction}. Pick your cards, choose {run}, tap {next}.', {
                  shortcuts: <b>{t('Shortcuts')}</b>,
                  automation: <b>{t('Automation')}</b>,
                  plus: <b>+</b>,
                  transaction: <b>{t('Transaction')}</b>,
                  run: <b>{t('Run Immediately')}</b>,
                  next: <b>{t('Next')}</b>,
                })}
              </li>
              <li>
                {tx('Tap {blank}, add {get} and paste the link.', {
                  blank: <b>{t('New Blank Automation')}</b>,
                  get: <b>{t('Get Contents of URL')}</b>,
                })}
              </li>
              <li>
                {tx('Tap the arrow next to it: Method {post}, Request Body {json}. Add three {text} fields:', {
                  post: <b>POST</b>,
                  json: <b>JSON</b>,
                  text: <b>{t('Text')}</b>,
                })}
                <ul className="mt-1 space-y-0.5 text-xs">
                  <li>{tx('{key} → Shortcut Input → {field}', { key: <b>merchant</b>, field: <b>{t('Merchant')}</b> })}</li>
                  <li>{tx('{key} → Shortcut Input → {field}', { key: <b>amount</b>, field: <b>{t('Amount')}</b> })}</li>
                  <li>{tx('{key} → Shortcut Input → {field}', { key: <b>card</b>, field: <b>{t('Card')}</b> })}</li>
                  <li className="text-slate-500 dark:text-slate-400">
                    {tx('Optional fourth: {key} → Shortcut Input → {field} (if your Shortcuts offers it), so refunds are spotted', {
                      key: <b>type</b>,
                      field: <b>{t('Type')}</b>,
                    })}
                  </li>
                </ul>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t('An amount with a minus sign (or a refund) is logged as money in, not spending.')}
                </p>
              </li>
              <li>{tx('Tap {done}. Pay with Apple Pay and it lands in Spending.', { done: <b>{t('Done')}</b> })}</li>
            </ol>
            {prefs.lastAt && <p className="text-xs text-slate-500 dark:text-slate-400">{t('Last payment logged {when}.', { when: ago(prefs.lastAt, now) })}</p>}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy || !online} onClick={() => void check()}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {t('Check now')}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy || !online} onClick={() => void make()}>
                {t('New link')}
              </Button>
              <Button size="sm" variant="danger" disabled={busy || !online} onClick={() => void off()}>
                {t('Turn off')}
              </Button>
            </div>
          </>
        )}

        {note && (
          <p className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
            <Check size={14} /> {note.text}
            {note.added && (
              <Button size="sm" variant="ghost" onClick={onSeeSpending}>
                {t('See them')}
              </Button>
            )}
          </p>
        )}
        {err && <p className="text-rose-600 dark:text-rose-400">{err}</p>}
      </div>
    </Card>
  )
}
