import { Check, MailSearch, Plus, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Empty, Sheet, cx } from '../../components/ui'
import { toast } from '../../components/Toast'
import { haptic } from '../../lib/haptics'
import { connectedProviders, useInbox, useMailStatus } from '../../lib/mail'
import type { Parcel } from '../../types'
import { carrierName, saveParcel } from './parcelStore'
import { STATUS_LABELS, parcelFromEmail, type ParcelCandidate } from './parcels'

/**
 * Looks through your recent inbox (the emails Hub already has, newest first) for shipping
 * and delivery emails, and offers each as a parcel to add. Nothing is changed in your email.
 */
export function ParcelEmail({ parcels, onClose }: { parcels: Parcel[]; onClose: () => void }) {
  const { status, error: statusError } = useMailStatus()
  const providers = connectedProviders(status)
  const inbox = useInbox(providers)
  const [added, setAdded] = useState<Set<string>>(new Set())

  const known = useMemo(() => new Set(parcels.flatMap((p) => [p.fromEmailId, p.tracking].filter((x): x is string => !!x))), [parcels])
  const candidates = useMemo(() => {
    const out: (ParcelCandidate & { subject: string })[] = []
    const seenTracking = new Set<string>()
    for (const m of inbox.items) {
      const c = parcelFromEmail(m)
      if (!c) continue
      if (c.tracking && seenTracking.has(c.tracking)) continue
      if (c.tracking) seenTracking.add(c.tracking)
      out.push({ ...c, subject: m.subject })
    }
    return out
  }, [inbox.items])
  const fresh = candidates.filter((c) => !known.has(c.emailId) && !(c.tracking && known.has(c.tracking)))

  async function add(c: ParcelCandidate) {
    await saveParcel(null, { name: c.name, carrier: c.carrier, tracking: c.tracking, expected: c.expected, status: c.status, fromEmailId: c.emailId })
    haptic('success')
    setAdded((s) => new Set(s).add(c.emailId))
  }

  async function addAll() {
    const todo = fresh.filter((c) => !added.has(c.emailId))
    for (const c of todo) await add(c)
    toast(`Added ${todo.length} ${todo.length === 1 ? 'parcel' : 'parcels'}`, { tone: 'success' })
    onClose()
  }

  const left = fresh.filter((c) => !added.has(c.emailId)).length

  return (
    <Sheet
      open
      onClose={onClose}
      title="Parcels in your email"
      footer={
        <>
          <Button variant="ghost" onClick={() => void inbox.refresh()} disabled={inbox.loading || !providers.length}>
            <RefreshCw size={15} className={cx(inbox.loading && 'animate-spin')} /> Check again
          </Button>
          <Button variant="primary" disabled={!left} onClick={() => void addAll()}>
            Add all{left ? ` (${left})` : ''}
          </Button>
        </>
      }
    >
      {!providers.length ? (
        <Empty icon={<MailSearch size={36} />} title="No email connected">
          {statusError || 'Connect Gmail or Outlook in Settings → Connections, then Hub can spot shipping emails here.'}
        </Empty>
      ) : (
        <div>
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">From your latest emails{inbox.items.length ? ` (${inbox.items.length})` : ''}. Hub only reads them; nothing changes in your inbox.</p>
          {inbox.error && <p className="mb-2 text-sm text-rose-600 dark:text-rose-400">{inbox.error}</p>}
          {fresh.length === 0 ? (
            <Empty icon={<MailSearch size={36} />} title={inbox.loading ? 'Looking…' : 'No new parcels found'}>
              {inbox.loading ? 'Checking your inbox.' : candidates.length ? 'You’ve already added the ones Hub found.' : 'No shipping or delivery emails among your latest ones.'}
            </Empty>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {fresh.map((c) => {
                const done = added.has(c.emailId)
                return (
                  <li key={c.emailId} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.name}</span>
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {[STATUS_LABELS[c.status], carrierName(c.carrier), c.tracking].filter(Boolean).join(' · ')}
                      </span>
                      <span className="block truncate text-[11px] text-slate-400 dark:text-slate-500">{c.subject}</span>
                    </span>
                    <Button size="sm" variant={done ? 'ghost' : 'subtle'} disabled={done} onClick={() => void add(c)}>
                      {done ? (
                        <>
                          <Check size={14} /> Added
                        </>
                      ) : (
                        <>
                          <Plus size={14} /> Add
                        </>
                      )}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  )
}
