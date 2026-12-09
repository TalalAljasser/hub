import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronDown, ExternalLink, MailSearch, Package, PackageCheck, Plus, Trash2, Truck } from 'lucide-react'
import { useState } from 'react'
import { db } from '../../db'
import { SwipeRow, type SwipeAction } from '../../components/SwipeRow'
import { removeWithUndo, toast } from '../../components/Toast'
import { Button, Empty, Field, PageHeader, Sheet, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { formatDateFns, isRtl, t, tn } from '../../i18n'
import { fromKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { PUSH_CONFIGURED } from '../../lib/push'
import type { Parcel } from '../../types'
import { daysBetween, whenWords } from './logic'
import { ParcelEmail } from './ParcelEmail'
import { carrierName, saveParcel, setParcelStatus } from './parcelStore'
import { CARRIER_ORDER, STATUS_LABELS, STATUS_ORDER, carrierLabel, detectCarrier, trackingUrl, type CarrierId } from './parcels'
import { TabSkeleton } from '../help/Loading'

const STATUS_TONE: Record<Parcel['status'], string> = {
  ordered: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  shipped: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  out: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  delivered: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
}

function expectedWords(expected: string | undefined, today: string): { text: string; late: boolean } | null {
  if (!expected) return null
  const days = daysBetween(today, expected)
  if (days < 0) return { text: t('Expected {when}', { when: whenWords(days).toLowerCase() }), late: true }
  if (days <= 1) return { text: t('Arrives {when}', { when: whenWords(days).toLowerCase() }), late: false }
  const d = fromKey(expected)
  return { text: t('Arrives {when}', { when: formatDateFns(d, days < 7 ? 'EEEE' : 'EEE d MMM') }), late: false }
}

/** Life → Parcels: what's on its way, with carrier tracking links, and finding them in your email. */
export function ParcelsTab({ today }: { today: string }) {
  const parcels = useLiveQuery(() => db.parcels.toArray(), [])
  const [editing, setEditing] = useState<Parcel | 'new' | null>(null)
  const [finding, setFinding] = useState(false)
  const [showDone, setShowDone] = useState(false)

  if (!parcels) return <TabSkeleton rows={2} />
  const active = parcels
    .filter((p) => p.status !== 'delivered')
    .sort((a, b) => (a.expected ?? '9999').localeCompare(b.expected ?? '9999') || b.createdAt - a.createdAt)
  const delivered = parcels.filter((p) => p.status === 'delivered').sort((a, b) => b.updatedAt - a.updatedAt)

  return (
    <div>
      <PageHeader
        subtitle={active.length ? tn(active.length, '{n} on the way', '{n} on the way') : t('Track deliveries in one place')}
        action={
          <div className="flex gap-2">
            {PUSH_CONFIGURED && (
              <Button size="sm" onClick={() => setFinding(true)}>
                <MailSearch size={15} /> <span className="hidden sm:inline">{t('Find in email')}</span>
                <span className="sm:hidden">{t('Email')}</span>
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={() => setEditing('new')}>
              <Plus size={15} /> {t('Add')}
            </Button>
          </div>
        }
      />

      {active.length === 0 ? (
        <div className="card">
          <Empty icon={<Package size={40} />} title={t('Nothing on its way')}>
            {t('Add a parcel with its tracking number and {app} works out the carrier and links to its tracking page.', { app: APP_NAME })}
            {PUSH_CONFIGURED ? ` ${t('Or find them in your email.')}` : ''}
          </Empty>
        </div>
      ) : (
        <ul className="card divide-y divide-slate-100 overflow-hidden p-0 dark:divide-slate-800">
          {active.map((p) => (
            <ParcelRow key={p.id} parcel={p} today={today} onOpen={() => setEditing(p)} />
          ))}
        </ul>
      )}
      {/* Right to left, the swipes go the other way (see ParcelRow). */}
      {active.length > 0 && <p className="mt-1.5 px-1 text-xs text-slate-400 dark:text-slate-500">{t('Swipe right when it arrives, left to delete.')}</p>}

      {delivered.length > 0 && (
        <section className="mt-5">
          <div className="flex items-center justify-between px-1">
            <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} className="flex items-center gap-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
              {t('Delivered · {n}', { n: delivered.length })}
              <ChevronDown size={14} className={cx('transition', showDone && 'rotate-180')} />
            </button>
            {showDone && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void removeWithUndo('parcels', delivered.map((p) => p.id), tn(delivered.length, 'Cleared {n} delivered', 'Cleared {n} delivered'))}
              >
                {t('Clear all')}
              </Button>
            )}
          </div>
          {showDone && (
            <ul className="card mt-2 divide-y divide-slate-100 overflow-hidden p-0 dark:divide-slate-800">
              {delivered.map((p) => (
                <ParcelRow key={p.id} parcel={p} today={today} onOpen={() => setEditing(p)} />
              ))}
            </ul>
          )}
        </section>
      )}

      {editing && <ParcelSheet parcel={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {finding && <ParcelEmail parcels={parcels} onClose={() => setFinding(false)} />}
    </div>
  )
}

function ParcelRow({ parcel: p, today, onOpen }: { parcel: Parcel; today: string; onOpen: () => void }) {
  const when = p.status !== 'delivered' ? expectedWords(p.expected, today) : null
  const url = p.url ?? (p.tracking ? trackingUrl(p.carrier, p.tracking) : undefined)
  const done = p.status === 'delivered'
  // Delivered is a swipe towards the end of the line and Delete towards the start: right and left, the other way round right to left.
  const arrived: SwipeAction | undefined = done
    ? undefined
    : {
        label: t('Delivered'),
        icon: <PackageCheck size={18} />,
        tone: 'bg-emerald-500',
        onAction: () => {
          haptic('success')
          void setParcelStatus(p.id, 'delivered')
          toast(t('{name} delivered', { name: p.name }), { undo: () => setParcelStatus(p.id, p.status) })
        },
      }
  const remove: SwipeAction = { label: t('Delete'), icon: <Trash2 size={18} />, tone: 'bg-rose-500', onAction: () => void removeWithUndo('parcels', p.id, t('Deleted {name}', { name: p.name })) }
  const carrier = carrierName(p.carrier)
  return (
    <li>
      <SwipeRow className="bg-white dark:bg-slate-900" right={isRtl ? remove : arrived} left={isRtl ? arrived : remove}>
        <div className="flex items-center gap-3 px-4 py-3">
          <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-start">
            <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', done ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300')}>
              {done ? <PackageCheck size={19} /> : p.status === 'out' ? <Truck size={19} /> : <Package size={19} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cx('block truncate font-medium', done && 'text-slate-500 dark:text-slate-400')}>{p.name}</span>
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span className={cx('shrink-0 rounded px-1.5 py-px font-medium', STATUS_TONE[p.status])}>{t(STATUS_LABELS[p.status])}</span>
                {when && <span className={cx('truncate', when.late && 'text-rose-600 dark:text-rose-400')}>{when.text}</span>}
                {!when && p.carrier && <span className="truncate">{carrier}</span>}
              </span>
            </span>
          </button>
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              onClick={() => haptic()}
              className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-accent-600 hover:bg-accent-50 dark:text-accent-400 dark:hover:bg-accent-500/10"
              aria-label={carrier ? t('Track {name} on {carrier}', { name: p.name, carrier }) : t('Track {name} on the carrier’s site', { name: p.name })}
            >
              {t('Track')} <ExternalLink size={12} className="rtl:-scale-x-100" />
            </a>
          )}
        </div>
      </SwipeRow>
    </li>
  )
}

function ParcelSheet({ parcel, onClose }: { parcel: Parcel | null; onClose: () => void }) {
  const [name, setName] = useState(parcel?.name ?? '')
  const [tracking, setTracking] = useState(parcel?.tracking ?? '')
  const [carrier, setCarrier] = useState<CarrierId | ''>((parcel?.carrier as CarrierId | undefined) ?? '')
  const [carrierTouched, setCarrierTouched] = useState(!!parcel?.carrier)
  const [expected, setExpected] = useState(parcel?.expected ?? '')
  const [status, setStatus] = useState<Parcel['status']>(parcel?.status ?? 'shipped')
  const guess = detectCarrier(tracking)
  const shownCarrier: CarrierId | '' = carrierTouched ? carrier : (guess ?? carrier)
  const canSave = !!(name.trim() || tracking.trim())

  async function save() {
    if (!canSave) return
    await saveParcel(parcel?.id ?? null, { name, tracking, carrier: shownCarrier || undefined, expected, status, fromEmailId: parcel?.fromEmailId })
    haptic('success')
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={parcel ? t('Parcel') : t('Add a parcel')}
      footer={
        <>
          {parcel ? (
            <Button
              variant="danger"
              onClick={async () => {
                await removeWithUndo('parcels', parcel.id, t('Deleted {name}', { name: parcel.name }))
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" disabled={!canSave} onClick={() => void save()}>
            {parcel ? t('Save') : t('Add')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Field label={t('Tracking number')} hint={guess && !carrierTouched ? t('Looks like {carrier}.', { carrier: carrierLabel(guess) }) : t('From the shipping email or receipt.')}>
          <input className="field font-mono" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder={t('e.g. {example}', { example: '1Z999AA10123456784' })} autoCapitalize="characters" autoComplete="off" autoFocus={!parcel} />
        </Field>
        <Field label={t('What is it')}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Headphones from Amazon')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Carrier')}>
            <select
              className="field"
              value={shownCarrier}
              onChange={(e) => {
                setCarrier(e.target.value as CarrierId | '')
                setCarrierTouched(true)
              }}
            >
              <option value="">{t('Not sure')}</option>
              {CARRIER_ORDER.map((c) => (
                <option key={c} value={c}>
                  {carrierLabel(c)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Expected')}>
            <input className="field" type="date" value={expected} onChange={(e) => setExpected(e.target.value)} />
          </Field>
        </div>
        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Where it’s at')}</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label={t('Status')}>
            {STATUS_ORDER.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={status === s}
                onClick={() => {
                  haptic()
                  setStatus(s)
                }}
                className={cx(
                  'flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition',
                  status === s
                    ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-400 dark:bg-accent-500/15 dark:text-accent-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800',
                )}
              >
                {status === s && <Check size={13} />}
                {t(STATUS_LABELS[s])}
              </button>
            ))}
          </div>
        </div>
      </form>
    </Sheet>
  )
}
