import { format, formatDistanceStrict } from 'date-fns'
import { AlertTriangle, Check, Landmark, Link2, Loader2, RefreshCw, Unlink } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, Card, cx } from '../../components/ui'
import { daysLeft, useBank } from '../../lib/bank'
import { useNow } from '../../lib/hooks'

/** What happened when you came back from the bank's page. */
const RESULT: Record<string, { text: string; ok?: boolean }> = {
  connected: { text: 'Revolut is linked. Getting your transactions…', ok: true },
  denied: { text: 'Revolut wasn’t linked: you cancelled or didn’t allow access.' },
  error: { text: 'Couldn’t finish linking Revolut. Try again.' },
  expired: { text: 'That took too long. Try linking again.' },
  noaccounts: { text: 'No accounts were shared. Link again and tick your accounts.' },
}

const REGIONS = [
  { value: 'GB', label: 'UK account' },
  { value: 'LT', label: 'EU account' },
]

/** Live Revolut link: connect, see when it last synced, sync now, unlink. */
export function BankCard({ result, onSeeSpending }: { result: string | null; onSeeSpending: () => void }) {
  const { state, available, busy, error, sync, connect, disconnect } = useBank()
  const [region, setRegion] = useState('GB')
  const banner = result ? RESULT[result] : undefined
  const startedSync = useRef(false)
  const now = useNow(30_000).getTime()

  // Coming back linked: fetch transactions straight away (banks give the most history now).
  useEffect(() => {
    if (result !== 'connected' || startedSync.current) return
    startedSync.current = true
    void sync()
  }, [result, sync])

  if (!available) return null

  const left = daysLeft(state.validUntil, now)
  const name = state.bank ?? 'Revolut'
  const linked = state.connected && !state.expired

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
          <p className="font-medium">{linked ? `${name} is linked` : state.expired ? `${name} link ended` : 'Link Revolut'}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {linked
              ? state.syncedAt
                ? `Synced ${formatDistanceStrict(state.syncedAt, now, { addSuffix: true })}${state.lastAdded ? ` · ${state.lastAdded} added` : ''}`
                : 'Not synced yet.'
              : state.expired
                ? 'Banks ask you to re-approve every few months. Link again to keep it syncing.'
                : 'New spending shows up here by itself. Read-only: Hub can’t move money.'}
          </p>
        </div>
      </div>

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
          Access ends {format(new Date(state.validUntil!), 'd MMM yyyy')}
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
              <Button disabled={busy} onClick={() => void connect(state.country ?? region)}>
                <Link2 size={16} /> Link again
              </Button>
            )}
            <Button
              variant="ghost"
              className="ml-auto"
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
            <select className="field w-auto" value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Which Revolut account">
              {REGIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <Button variant="primary" disabled={busy || !state.configured || !navigator.onLine} onClick={() => void connect(region)}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={16} />} {state.expired ? 'Link again' : 'Connect Revolut'}
            </Button>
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
