import { afterAll, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), with no Dexie Cloud: these tests never sync.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { db } from '../../db'
import type { Flight, TripStop } from '../../types'
import { initials } from './avatar'
import { squareParams, yearDigits, type ComingItem } from './logic'
import { activeFilter, cleanTitle } from './media'
import { telNumber, whatsappNumber } from './nudges'
import { cleanTracking, detectCarrier, statusFromText } from './parcels'
import { restoreFlight, restoreStop, saveTrip, setFlights, setPlan } from './tripStore'
import { takesRemote } from './useNotesDraft'
import { changePassphrase, dropDraft, eraseVault, getHeader, holdDraft, lockVault, openDraft, setUpVault } from './vault'
import { unlockVault } from './vaultCrypto'

afterAll(() => vi.unstubAllEnvs())

describe('typed text', () => {
  it('takes Arabic digits in a birth year, phone and tracking number', () => {
    expect(yearDigits('١٩٩٠')).toBe('1990')
    expect(telNumber('٠٥٠١٢٣٤٥٦٧')).toBe('0501234567')
    expect(whatsappNumber('٠٥٠١٢٣٤٥٦٧', 'SA')).toBe('966501234567')
    expect(cleanTracking('١٢٣٤ ٥٦٧٨-٩٠١٢٣٤')).toBe('12345678901234')
    expect(detectCarrier(cleanTracking('١٥٥٠١٢٣٤٥٦٧٨٩٠'))).toBe(detectCarrier('15501234567890'))
  })

  it('drops the "(0)" only after a country code', () => {
    expect(telNumber('+44 (0)7700 900123')).toBe('+447700900123')
    expect(whatsappNumber('0044 (0) 7700 900123', 'GB')).toBe('447700900123')
    expect(telNumber('(0)7700 900123')).toBe('07700900123')
  })

  it('doesn’t read "not delivered" as delivered', () => {
    for (const s of ['Your parcel has not been delivered', 'It hasn’t been delivered', 'It has not yet been delivered', 'Your order was not delivered today']) {
      expect(statusFromText(s)).not.toBe('delivered')
    }
    expect(statusFromText('Your parcel has been delivered')).toBe('delivered')
  })

  it('keeps a title that starts with a decimal number, and still strips numbering', () => {
    expect(cleanTitle('9.5 Weeks').title).toBe('9.5 Weeks')
    expect(cleanTitle('3.The Bear').title).toBe('The Bear')
    expect(cleanTitle('-Dune').title).toBe('Dune')
  })

  it('keeps an emoji whole in initials', () => {
    expect(initials('🌸 Sara')).toBe('🌸S')
  })
})

describe('screens', () => {
  it('falls back to All when the chosen kind is gone', () => {
    expect(activeFilter('book', ['movie'])).toBe('all')
    expect(activeFilter('book', ['movie', 'book'])).toBe('book')
  })

  it('never opens Renewals for an exam', () => {
    const item = (kind: ComingItem['kind'], id: string) => ({ kind, id, name: id, date: '2027-01-01', days: 1 }) as ComingItem
    expect(squareParams([item('exam', 'x'), item('birthday', 'b')])).toEqual({ tab: 'people' })
    expect(squareParams([item('exam', 'x')])).toBeUndefined()
  })

  it('takes in notes saved elsewhere only while the box is untouched', () => {
    expect(takesRemote('', '', 'from the phone')).toBe(true)
    expect(takesRemote('typing', '', 'from the phone')).toBe(false)
    expect(takesRemote('typed ', '', 'typed')).toBe(false)
  })
})

describe('undo on a trip', () => {
  const flight = (from: string) => ({ from, to: 'LIS', date: '2027-01-01' }) as Flight
  const stop = (title: string) => ({ date: '2027-01-01', title }) as TripStop

  it('puts back only what was removed', async () => {
    const id = await saveTrip(null, { name: 'Trip', destination: 'Lisbon', start: '2027-01-01', end: '2027-01-02' })
    await setFlights(id, [flight('B')])
    await setPlan(id, [stop('B')])
    await restoreFlight(id, flight('A'))
    await restoreStop(id, stop('A'))
    const row = (await db.trips.get(id))!
    expect(row.flights?.map((f) => f.from)).toEqual(['B', 'A'])
    expect(row.plan?.map((s) => s.title).sort()).toEqual(['A', 'B'])
  })
})

describe('the vault', () => {
  const PASS = 'correct horse battery staple'
  const keyNow = async () => (await unlockVault(PASS, (await getHeader())!))!

  it('keeps an unsaved note through a lock, until it’s closed', async () => {
    await setUpVault(PASS)
    const stop = holdDraft(() => ({ id: null, title: 'Bank', text: 'half written' }))
    lockVault()
    stop()
    expect(await openDraft(await keyNow())).toEqual({ id: null, title: 'Bank', text: 'half written' })
    dropDraft()
    expect(await openDraft(await keyNow())).toBeNull()
    await eraseVault()
  })

  it('says what to do when an item can’t be opened', async () => {
    await setUpVault(PASS)
    await db.vault.add({ id: 'x', kind: 'note', mime: 'text/plain', size: 1, title: 'AAAAAAAAAAAAAAAA.AAAA', data: 'AAAA', iv: 'AAAAAAAAAAAAAAAA', createdAt: 1, updatedAt: 1 })
    // setUpVault left it unlocked with this key.
    await expect(changePassphrase(await keyNow(), 'another long passphrase here')).rejects.toThrow(/Delete it/)
    await eraseVault()
  })
})
