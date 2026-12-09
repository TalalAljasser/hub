import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, Field, Sheet } from '../../components/ui'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { Flight } from '../../types'

const clean = (s: string) => s.trim() || undefined

/** Add or change one flight. Times are local to each airport, as on the booking. */
export function FlightSheet({ flight, onSave, onDelete, onClose }: { flight: Flight | null; onSave: (f: Flight) => void; onDelete?: () => void; onClose: () => void }) {
  const [number, setNumber] = useState(flight?.number ?? '')
  const [from, setFrom] = useState(flight?.from ?? '')
  const [to, setTo] = useState(flight?.to ?? '')
  const [departs, setDeparts] = useState(flight?.departs ?? '')
  const [arrives, setArrives] = useState(flight?.arrives ?? '')
  const [booking, setBooking] = useState(flight?.booking ?? '')
  const [seat, setSeat] = useState(flight?.seat ?? '')

  const valid = (v: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)
  const canSave = !!(number.trim() || from.trim() || to.trim() || valid(departs))

  function save() {
    if (!canSave) return
    haptic('success')
    onSave({
      number: clean(number.toUpperCase()),
      from: clean(from),
      to: clean(to),
      departs: valid(departs) ? departs.slice(0, 16) : undefined,
      arrives: valid(arrives) ? arrives.slice(0, 16) : undefined,
      booking: clean(booking.toUpperCase()),
      seat: clean(seat.toUpperCase()),
    })
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={flight ? t('Edit flight') : t('Add a flight')}
      footer={
        <>
          {flight && onDelete ? (
            <Button
              variant="danger"
              onClick={() => {
                onDelete()
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Remove')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" disabled={!canSave} onClick={save}>
            {flight ? t('Save') : t('Add')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Field label={t('Flight number')}>
          <input className="field" value={number} onChange={(e) => setNumber(e.target.value)} placeholder={t('e.g. {example}', { example: 'UA 917' })} autoCapitalize="characters" autoComplete="off" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('From')}>
            <input className="field" value={from} onChange={(e) => setFrom(e.target.value)} placeholder={t('e.g. {example}', { example: 'JFK' })} autoCapitalize="characters" autoComplete="off" />
          </Field>
          <Field label={t('To')}>
            <input className="field" value={to} onChange={(e) => setTo(e.target.value)} placeholder={t('e.g. {example}', { example: 'NRT' })} autoCapitalize="characters" autoComplete="off" />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('Departs (local time)')}>
            <input className="field" type="datetime-local" value={valid(departs) ? departs.slice(0, 16) : ''} onChange={(e) => setDeparts(e.target.value)} />
          </Field>
          <Field label={t('Lands (local time)')}>
            <input className="field" type="datetime-local" value={valid(arrives) ? arrives.slice(0, 16) : ''} min={valid(departs) ? departs.slice(0, 16) : undefined} onChange={(e) => setArrives(e.target.value)} />
          </Field>
        </div>
        <p className="-mt-2 text-xs text-slate-400 dark:text-slate-500">{t('Use the times on your booking: each is local to its airport.')}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Booking reference')}>
            <input className="field" value={booking} onChange={(e) => setBooking(e.target.value)} placeholder={t('e.g. {example}', { example: 'XYZ123' })} autoCapitalize="characters" autoComplete="off" />
          </Field>
          <Field label={t('Seat')}>
            <input className="field" value={seat} onChange={(e) => setSeat(e.target.value)} placeholder={t('e.g. {example}', { example: '12A' })} autoCapitalize="characters" autoComplete="off" />
          </Field>
        </div>
      </form>
    </Sheet>
  )
}
