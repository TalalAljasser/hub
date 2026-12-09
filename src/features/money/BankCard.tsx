import { AlertTriangle, Check, Landmark, Link2, Loader2, RefreshCw, Unlink } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Card, Field, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { LOCALE, msg, t, tn } from '../../i18n'
import { daysLeft, useBank } from '../../lib/bank'
import { formatDate } from '../../lib/dates'
import { useNow } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { countryName } from '../profile/countries'
import { useProviderAvailable } from '../profile/providers'
import { ServerGated } from '../profile/ServerNote'
import { BANK_COUNTRIES, defaultBankCountry } from './bank'

/** What happened when you came back from the bank's page (English, marked with msg(): shown with t()). */
const RESULT: Record<string, { text: string; ok?: boolean }> = {
  connected: { text: msg('Your bank is linked. Getting your transactions…'), ok: true },
  denied: { text: msg('Your bank wasn’t linked: you cancelled or didn’t allow access.') },
  error: { text: msg('Couldn’t finish linking your bank. Try again.') },
  expired: { text: msg('That took too long. Try linking again.') },
  noaccounts: { text: msg('No accounts were shared. Link again and tick your accounts.') },
}

/** "5 minutes ago": how long ago, in the app's language (the unit picked as date-fns' formatDistanceStrict does). */
function ago(at: number, now: number): string {
  const mins = Math.max(0, now - at) / 60_000
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'always' })
  if (mins < 1) return rtf.format(-Math.round(Math.max(0, now - at) / 1000), 'second')
  if (mins < 60) return rtf.format(-Math.round(mins), 'minute')
  if (mins < 1440) return rtf.format(-Math.round(mins / 60), 'hour')
  if (mins < 30 * 1440) return rtf.format(-Math.round(mins / 1440), 'day')
  return rtf.format(-Math.round(mins / (30 * 1440)), 'month')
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

/** "Access ends 9 Mar 2027", and how soon when it's within a week. */
function accessEnds(date: string, left: number): string {
  if (left > 7) return t('Access ends {date}', { date })
  if (left === 0) return t('Access ends {date} (today). Link again to keep it going.', { date })
  return tn(left, 'Access ends {date} (in {n} day). Link again to keep it going.', 'Access ends {date} (in {n} days). Link again to keep it going.', { date })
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
  const name = state.bank ?? t('Your bank')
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
          {t(banner.text)}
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
          <p className="font-medium">{linked ? t('{name} is linked', { name }) : state.expired ? t('{name} link ended', { name }) : t('Connect your bank')}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {linked
              ? state.syncedAt
                ? state.lastAdded
                  ? tn(state.lastAdded, 'Synced {when} · {n} added', 'Synced {when} · {n} added', { when: ago(state.syncedAt, now) })
                  : t('Synced {when}', { when: ago(state.syncedAt, now) })
                : t('Not synced yet.')
              : state.expired
                ? t('Banks ask you to re-approve every few months. Link again to keep it syncing.')
                : t('For banks in the UK and Europe. New spending shows up by itself. Read-only.')}
          </p>
        </div>
      </div>

      {choosing && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label={t('Country')} hint={t('Is your bank somewhere else? Import a CSV statement instead.')}>
            <select className="field" value={country} onChange={(e) => setPickedCountry(e.target.value)}>
              {!country && <option value="">{t('Choose a country')}</option>}
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Bank')} hint={t('Its name as the bank writes it, e.g. ING or Monzo.')}>
            <input className="field" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder={t('Your bank’s name')} autoComplete="off" maxLength={80} />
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
          {accessEnds(formatDate(new Date(state.validUntil!), { day: 'numeric', month: 'short', year: 'numeric' }), left)}
        </p>
      )}

      {!state.configured && (
        <p className="mt-3 text-sm text-amber-800 dark:text-amber-200">{t('Almost ready: the {app} server still needs its bank-link key.', { app: APP_NAME })}</p>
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
              {busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} {t('Sync now')}
            </Button>
            {left !== undefined && left <= 7 && (
              <Button disabled={busy || !state.country || !state.bank} onClick={() => void connect(state.country ?? '', state.bank ?? '')}>
                <Link2 size={16} /> {t('Link again')}
              </Button>
            )}
            <Button
              variant="ghost"
              className="ms-auto"
              disabled={busy}
              onClick={() => {
                if (confirm(t('Unlink {name}? New transactions stop coming in. The ones already in Money stay.', { name }))) void disconnect()
              }}
            >
              <Unlink size={16} /> {t('Unlink')}
            </Button>
          </>
        ) : (
          <>
            {relink ? (
              <Button variant="primary" disabled={busy || !state.configured || !navigator.onLine} onClick={() => void connect(relink.country, relink.bank)}>
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={16} />} {t('Link again')}
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={busy || !state.configured || !navigator.onLine || !country || !bankName.trim()}
                onClick={() => void connect(country, bankName.trim())}
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={16} />} {t('Connect your bank')}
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
              {tn(state.lastAdded, '{n} new transaction added.', '{n} new transactions added.')}
              <Button size="sm" variant="ghost" onClick={onSeeSpending}>
                {t('See them')}
              </Button>
            </>
          ) : (
            t('Up to date.')
          )}
        </div>
      )}
    </Card>
  )
}
