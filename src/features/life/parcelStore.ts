import { db, newId } from '../../db'
import { t } from '../../i18n'
import { getProfile } from '../../lib/profile'
import type { Parcel } from '../../types'
import { CARRIER_NAMES, carrierLabel, cleanTracking, trackingUrl, type CarrierId } from './parcels'

export interface ParcelDraft {
  name: string
  carrier?: CarrierId
  tracking?: string
  expected?: string
  status: Parcel['status']
  fromEmailId?: string
}

/** The carrier's display name for a stored carrier (ids are stored, older rows may hold names). */
export function carrierName(c: string | undefined): string {
  return c ? (c in CARRIER_NAMES ? carrierLabel(c as CarrierId) : c) : ''
}

export async function saveParcel(id: string | null, d: ParcelDraft): Promise<string> {
  const now = Date.now()
  const tracking = d.tracking ? cleanTracking(d.tracking) || undefined : undefined
  const clean = {
    name: d.name.trim() || (d.carrier ? t('{carrier} parcel', { carrier: carrierName(d.carrier) }) : t('Parcel')),
    carrier: d.carrier,
    tracking,
    // Where you live picks the right site for carriers with one per country (else the device's region).
    url: tracking ? trackingUrl(d.carrier, tracking, (await getProfile()).country || undefined) : undefined,
    expected: d.expected || undefined,
    status: d.status,
  }
  if (id) {
    const cur = await db.parcels.get(id)
    if (cur) {
      await db.parcels.put({ ...cur, ...clean, updatedAt: now })
      return id
    }
  }
  const p: Parcel = { ...clean, id: newId(), fromEmailId: d.fromEmailId, createdAt: now, updatedAt: now }
  await db.parcels.add(p)
  return p.id
}

export async function setParcelStatus(id: string, status: Parcel['status']): Promise<void> {
  await db.parcels.update(id, { status, updatedAt: Date.now() })
}
