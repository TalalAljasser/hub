import { formatDistanceStrict } from 'date-fns'
import { AlertTriangle, Check, Landmark, Link2, Loader2, RefreshCw, Unlink } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Card, Field, cx } from '../../components/ui'
import { t } from '../../i18n'
import { daysLeft, useBank } from '../../lib/bank'
import { formatDate } from '../../lib/dates'
import { useNow } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { countryName } from '../profile/countries'
import { useProviderAvailable } from '../profile/providers'
import { ServerGated } from '../profile/ServerNote'
import { BANK_COUNTRIES, defaultBankCountry } from './bank'

/** What happened when you came back from the bank's page. */
const RESULT: Record<string, { text: string; ok?: boolean }> = {
  connected: { text: 'Your bank is linked. Getting your transactions…', ok: true },
  denied: { text: 'Your bank wasn’t linked: you cancelled or didn’t allow access.' },
  error: { text: 'Couldn’t finish linking your bank. Try again.' },
  expired: { text: 'That took too long. Try linking again.' },
  noaccounts: { text: 'No accounts were shared. Link again and tick your accounts.' },
}

interface Props {
  result: string | null
  onSeeSpending: () => void
}

/** A live, read-only link to your bank (UK and Europe), when this account may use the Hub server. */
export function BankCard(props: Props) {
  return (
    <ServerGated>
      <BankLink {...props} />
    </ServerGated>
  )
}

/** Connect, see when it last synced, sync now, unlink. */
function BankLink({ result, onSeeSpending }: Props) {
  const { state, available, busy, error, sync, connect, disconnect } = useBank()
  const open = useProviderAvailable('bank')
  const banner = result ? RESULT[result] : undefined
  const startedSync = useRef(false)
  const now = useNow(30_000).getTime()
  const [profile] = useProfile()
  // Which bank to link: the country starts on where you live (when the link reaches it).
  const [pickedCountry, setPickedCountry] = useState('')
  const [bankName, setBankName] = useState('')
  const country = pickedCountry || defaultBankCountry(profile.country) || ''
  const countries = useMemo(() => BANK_COUNTRIES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name)), [])

  // Coming back linked: fetch transactions straight away (banks give the most history now).
  useEffect(() => {
    if (result !== 'connected' || startedSync.current) return
    startedSync.current = true
    void sync()
  }, [result, sync])

  if (!available) return null
  if (!open && !state.connected && !state.expired) {
    return (
      <Card>
        <p className="font-medium">{t('Bank link is coming soon')}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('Linking a bank isn’t open to everyone yet. You can still import statements and log spending by hand.')}</p>
      </Card>
    )
  }

  const left = daysLeft(state.validUntil, now)
  const name = state.bank ?? 'Your bank'
  const linked = state.connected && !state.expired
  // Linking again goes back to the same bank; otherwise you choose one.
  const relink = state.expired && state.country && state.bank ? { country: state.country, bank: state.bank } : null
  const choosing = !linked && !relink

  return (
    <Card>
      {banner && (
        <p
          className={cx(
            'mb-3 rounded-xl px-3 py-2 text-sm',
            banner.ok ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-100',
          )}
        >
          {banner.text}
        </p>
      )}

      <div className="flex items-start gap-3">
        <span
          className={cx(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full',
            linked ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
          )}
        >
          <Landmark size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{linked ? `${name} is linked` : state.expired ? `${name} link ended` : 'Connect your bank'}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {linked
              ? state.syncedAt
                ? `Synced ${formatDistanceStrict(state.syncedAt, now, { addSuffix: true })}${state.lastAdded ? ` · ${state.lastAdded} added` : ''}`
                : 'Not synced yet.'
              : state.expired
                ? 'Banks ask you to re-approve every few months. Link again to keep it syncing.'
                : 'For banks in the UK and Europe. New spending shows up by itself. Read-only.'}
          </p>
        </div>
      </div>

      {choosing && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Country" hint="Is your bank somewhere else? Import a CSV statement instead.">
            <select className="field" value={country} onChange={(e) => setPickedCountry(e.target.value)}>
              {!country && <option value="">Choose a country</option>}
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Bank" hint="Its name as the bank writes it, e.g. ING or Monzo.">
            <input className="field" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Your bank’s name" autoComplete="off" maxLength={80} />
          </Field>
        </div>
      )}

      {linked && (state.accounts?.length ?? 0) > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {state.accounts!.map((a) => (
            <span key={a.uid} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {a.currency || a.name}
              {a.last4 ? ` ··${a.last4}` : ''}
            </span>
          ))}
        </div>
      )}

      {linked && left !== undefined && (
        <p className={cx('mt-3 flex items-center gap-1.5 text-xs', left <= 7 ? 'font-medium text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400')}>
          {left <= 7 && <AlertTriangle size={14} />}
          Access ends {formatDate(new Date(state.validUntil!), { day: 'numeric', month: 'short', year: 'numeric' })}
          {left <= 7 ? ` (${left === 0 ? 'today' : `in ${left} ${left === 1 ? 'day' : 'days'}`}). Link again to keep it going.` : ''}
        </p>
      )}

      {!state.configured && (
        <p className="mt-3 text-sm text-amber-800 dark:text-amber-200">Almost ready: the Hub server still needs its bank-link key.</p>
      )}

      {(error || (state.error && linked)) && <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error || state.error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {linked ? (
          <>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void sync()}
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} Sync now
            </Button>
            {left !== undefined && left <= 7 && (
              <Button disabled={busy || !state.country || !state.bank} onClick={() => void connect(state.country ?? '', state.bank ?? '')}>
                <Link2 size={16} /> Link again
              </Button>
            )}
            <Button
              variant="ghost"
              className="ms-auto"
              disabled={busy}
              onClick={() => {
                if (confirm(`Unlink ${name}? New transactions stop coming in. The ones already in Money stay.`)) void disconnect()
              }}
            >
              <Unlink size={16} /> Unlink
            </Button>
          </>
        ) : (
          <>
            {relink ? (
              <Button variant="primary" disabled={busy || !state.configured || !navigator.onLine} onClick={() => void connect(relink.country, relink.bank)}>
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={16} />} Link again
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={busy || !state.configured || !navigator.onLine || !country || !bankName.trim()}
                onClick={() => void connect(country, bankName.trim())}
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={16} />} Connect your bank
              </Button>
            )}
          </>
        )}
      </div>

      {linked && !busy && !!state.syncedAt && now - state.syncedAt < 10 * 60_000 && (
        <div className="mt-2 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
          <Check size={14} />
          {state.lastAdded ? (
            <>
              {state.lastAdded} new {state.lastAdded === 1 ? 'transaction' : 'transactions'} added.
              <Button size="sm" variant="ghost" onClick={onSeeSpending}>
                See them
              </Button>
            </>
          ) : (
            'Up to date.'
          )}
        </div>
      )}
    </Card>
  )
}
