import { Check, MailSearch, Plus, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Empty, Sheet, cx } from '../../components/ui'
import { toast } from '../../components/Toast'
import { APP_NAME } from '../../config'
import { t, tn } from '../../i18n'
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
    toast(tn(todo.length, 'Added {n} parcel', 'Added {n} parcels'), { tone: 'success' })
    onClose()
  }

  const left = fresh.filter((c) => !added.has(c.emailId)).length

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Parcels in your email')}
      footer={
        <>
          <Button variant="ghost" onClick={() => void inbox.refresh()} disabled={inbox.loading || !providers.length}>
            <RefreshCw size={15} className={cx(inbox.loading && 'animate-spin')} /> {t('Check again')}
          </Button>
          <Button variant="primary" disabled={!left} onClick={() => void addAll()}>
            {left ? t('Add all ({n})', { n: left }) : t('Add all')}
          </Button>
        </>
      }
    >
      {!providers.length ? (
        <Empty icon={<MailSearch size={36} />} title={t('No email connected')}>
          {statusError || t('Connect Gmail or Outlook in Settings → Connections, then {app} can spot shipping emails here.', { app: APP_NAME })}
        </Empty>
      ) : (
        <div>
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            {inbox.items.length
              ? t('From your latest emails ({n}). {app} only reads them; nothing changes in your inbox.', { n: inbox.items.length, app: APP_NAME })
              : t('From your latest emails. {app} only reads them; nothing changes in your inbox.', { app: APP_NAME })}
          </p>
          {inbox.error && <p className="mb-2 text-sm text-rose-600 dark:text-rose-400">{inbox.error}</p>}
          {fresh.length === 0 ? (
            <Empty icon={<MailSearch size={36} />} title={inbox.loading ? t('Looking…') : t('No new parcels found')}>
              {inbox.loading
                ? t('Checking your inbox.')
                : candidates.length
                  ? t('You’ve already added the ones {app} found.', { app: APP_NAME })
                  : t('No shipping or delivery emails among your latest ones.')}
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
                        {[t(STATUS_LABELS[c.status]), carrierName(c.carrier), c.tracking].filter(Boolean).join(' · ')}
                      </span>
                      <span className="block truncate text-xs text-slate-400 dark:text-slate-500">{c.subject}</span>
                    </span>
                    <Button size="sm" variant={done ? 'ghost' : 'subtle'} disabled={done} onClick={() => void add(c)}>
                      {done ? (
                        <>
                          <Check size={14} /> {t('Added')}
                        </>
                      ) : (
                        <>
                          <Plus size={14} /> {t('Add')}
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
