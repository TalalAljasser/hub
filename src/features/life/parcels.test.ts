import { describe, expect, it } from 'vitest'
import { cleanTracking, detectCarrier, expectedFromText, findTrackingNumbers, parcelFromEmail, parcelName, statusFromText, trackingUrl } from './parcels'

describe('detectCarrier', () => {
  it('knows each carrier’s number format', () => {
    expect(detectCarrier('1Z999AA10123456784')).toBe('ups')
    expect(detectCarrier('AB123456789GB')).toBe('royalmail')
    expect(detectCarrier('ab 123 456 789 gb')).toBe('royalmail')
    expect(detectCarrier('15501234567890')).toBe('dpd')
    expect(detectCarrier('H01ABC0012345678')).toBe('evri')
    expect(detectCarrier('T00LHA1234567890')).toBe('evri')
    expect(detectCarrier('1234567890')).toBe('dhl')
    expect(detectCarrier('JJD000390007856201')).toBe('dhl')
    expect(detectCarrier('123456789012')).toBe('fedex')
    expect(detectCarrier('TBA123456789012')).toBe('amazon')
    expect(detectCarrier('LX123456789CN')).toBe('royalmail')
  })

  it('says null for things that aren’t tracking numbers', () => {
    expect(detectCarrier('')).toBeNull()
    expect(detectCarrier('hello')).toBeNull()
    expect(detectCarrier('12345')).toBeNull()
    expect(detectCarrier('HELLOWORLDTHERE1')).toBeNull()
  })

  it('cleans spaces and dashes', () => {
    expect(cleanTracking(' ab-123 456 ')).toBe('AB123456')
  })
})

describe('trackingUrl', () => {
  it('links to the carrier’s page', () => {
    expect(trackingUrl('royalmail', 'ab123456789gb')).toBe('https://www.royalmail.com/track-your-item#/tracking-results/AB123456789GB')
    expect(trackingUrl('ups', '1Z999AA10123456784')).toBe('https://www.ups.com/track?tracknum=1Z999AA10123456784')
    expect(trackingUrl('evri', 'H01ABC0012345678')).toContain('evri.com/track/parcel/H01ABC0012345678')
    expect(trackingUrl(undefined, 'XYZ')).toContain('17track')
    expect(trackingUrl('dpd', '')).toBeUndefined()
  })
})

describe('finding parcels in email', () => {
  const mail = (subject: string, snippet = '', from = { name: 'ASOS', email: 'orders@asos.com' }) => ({ id: 'm1', subject, snippet, from, date: '2026-12-07T10:00:00Z' })

  it('finds tracking numbers in text', () => {
    expect(findTrackingNumbers('Your tracking number is AB123456789GB. Order 123-4567890-1234567')).toEqual(['AB123456789GB'])
    expect(findTrackingNumbers('Track it: 1Z999AA10123456784')).toEqual(['1Z999AA10123456784'])
    // Plain digits only count next to the word "track".
    expect(findTrackingNumbers('Call us on 1234567890')).toEqual([])
    expect(findTrackingNumbers('Tracking number 15501234567890')).toEqual(['15501234567890'])
  })

  it('reads the status from the words', () => {
    expect(statusFromText('Your parcel is out for delivery')).toBe('out')
    expect(statusFromText('Your order has been delivered')).toBe('delivered')
    expect(statusFromText('It will be delivered tomorrow, it has been dispatched')).toBe('shipped')
    expect(statusFromText('Thanks for your order!')).toBe('ordered')
  })

  it('names the parcel after the shop', () => {
    expect(parcelName({ subject: 'Your parcel from ASOS is on its way', from: { name: 'Evri', email: 'noreply@evri.com' } })).toBe('ASOS')
    expect(parcelName({ subject: 'Your order has been dispatched', from: { name: 'Waterstones', email: 'orders@waterstones.com' } })).toBe('Waterstones: Your order has been dispatched')
    expect(parcelName({ subject: 'Dispatched', from: { name: '', email: 'no-reply@shop.example.co.uk' } })).toBe('Example: Dispatched')
  })

  it('reads an expected date', () => {
    const sent = new Date(2026, 11, 7, 10)
    expect(expectedFromText('Arriving Thursday', sent)).toBe('2026-12-10')
    expect(expectedFromText('Estimated delivery: 12 December', sent)).toBe('2026-12-12')
    expect(expectedFromText('Hello there', sent)).toBeUndefined()
  })

  it('turns a shipping email into a parcel', () => {
    const c = parcelFromEmail(mail('Your parcel from ASOS is on its way', 'Track it with AB123456789GB. Arriving Thursday', { name: 'Royal Mail', email: 'no-reply@royalmail.com' }))
    expect(c).toMatchObject({ emailId: 'm1', name: 'ASOS', carrier: 'royalmail', tracking: 'AB123456789GB', status: 'shipped' })
    expect(c?.expected).toMatch(/^2026-12-1\d$/)
  })

  it('uses the sender to guess the carrier when there’s no number', () => {
    expect(parcelFromEmail(mail('Your DPD parcel is out for delivery', 'Your driver is Sam', { name: 'DPD', email: 'notify@dpd.co.uk' }))).toMatchObject({ carrier: 'dpd', status: 'out' })
  })

  it('ignores marketing and everyday emails', () => {
    expect(parcelFromEmail(mail('20% off everything this weekend', 'Plus free delivery on orders over £30'))).toBeNull()
    expect(parcelFromEmail(mail('Lunch on Friday?', 'Are you free?', { name: 'Sam', email: 'sam@example.com' }))).toBeNull()
  })
})
