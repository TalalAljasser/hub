import { db, newId } from '../../db'
import { t } from '../../i18n'
import type { Flight, Trip, TripStop } from '../../types'
import { nextOrder } from './logic'
import { createChecklist } from './store'

export type TripDraft = Pick<Trip, 'name' | 'destination' | 'start' | 'end' | 'timezone' | 'notes'>

export async function saveTrip(id: string | null, draft: TripDraft): Promise<string> {
  const now = Date.now()
  const clean: TripDraft = {
    destination: draft.destination.trim(),
    name: draft.name.trim() || draft.destination.trim(),
    start: draft.start,
    end: draft.end && draft.end >= draft.start ? draft.end : draft.start,
    timezone: draft.timezone || undefined,
    notes: draft.notes?.trim() || undefined,
  }
  if (id) {
    const cur = await db.trips.get(id)
    if (cur) {
      // Spread the stored row so sync bookkeeping and flights, plan and packing stay.
      await db.trips.put({ ...cur, ...clean, updatedAt: now })
      return id
    }
  }
  const trip: Trip = { ...clean, id: newId(), flights: [], plan: [], createdAt: now, updatedAt: now }
  await db.trips.add(trip)
  return trip.id
}

export async function setFlights(id: string, flights: Flight[]): Promise<void> {
  await db.trips.update(id, { flights, updatedAt: Date.now() })
}

export async function setPlan(id: string, plan: TripStop[]): Promise<void> {
  const sorted = [...plan].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99'))
  await db.trips.update(id, { plan: sorted, updatedAt: Date.now() })
}

/** Undo of a removed flight: puts back just that one, keeping what was added or changed since. */
export async function restoreFlight(id: string, flight: Flight): Promise<void> {
  await db.transaction('rw', db.trips, async () => {
    const cur = await db.trips.get(id)
    if (cur) await setFlights(id, [...(cur.flights ?? []), flight])
  })
}

/** The same for a stop in the day-by-day plan. */
export async function restoreStop(id: string, stop: TripStop): Promise<void> {
  await db.transaction('rw', db.trips, async () => {
    const cur = await db.trips.get(id)
    if (cur) await setPlan(id, [...(cur.plan ?? []), stop])
  })
}

export async function setTripNotes(id: string, notes: string): Promise<void> {
  await db.trips.update(id, { notes: notes.trim() || undefined, updatedAt: Date.now() })
}

export async function linkPackingList(id: string, listId: string | undefined): Promise<void> {
  await db.trips.update(id, { packingListId: listId, updatedAt: Date.now() })
}

/** A new packing list (Life → Lists) filled with `items`, linked to the trip. */
export async function makePackingList(trip: Trip, items: string[]): Promise<string> {
  const list = await createChecklist(t('Packing · {place}', { place: trip.destination || trip.name }), 'packing')
  const now = Date.now()
  const existing = await db.checklistItems.where('listId').equals(list.id).toArray()
  let order = nextOrder(existing)
  await db.checklistItems.bulkAdd(
    items.map((text) => ({ id: newId(), listId: list.id, text, done: 0 as const, order: order++, createdAt: now, updatedAt: now })),
  )
  await linkPackingList(trip.id, list.id)
  return list.id
}
