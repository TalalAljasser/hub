import { GB } from 'chrono-node/en'
import { format } from 'date-fns'
import { msg, t } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import type { Parcel } from '../../types'

/**
 * Parcels: which carrier a tracking number belongs to (from its format), the carrier's
 * tracking page, and spotting delivery emails in your inbox. Pure, so it's tested.
 */

export type CarrierId =
  | 'amazon'
  | 'aramex'
  | 'auspost'
  | 'canadapost'
  | 'dhl'
  | 'dpd'
  | 'evri'
  | 'fedex'
  | 'royalmail'
  | 'smsa'
  | 'ups'
  | 'usps'
  | 'other'

/** Carriers' own names, which stay as they are in every language; 'Other' is marked with msg() (see carrierLabel). */
export const CARRIER_NAMES: Record<CarrierId, string> = {
  amazon: 'Amazon',
  aramex: 'Aramex',
  auspost: 'Australia Post',
  canadapost: 'Canada Post',
  dhl: 'DHL',
  dpd: 'DPD',
  evri: 'Evri',
  fedex: 'FedEx',
  royalmail: 'Royal Mail',
  smsa: 'SMSA Express',
  ups: 'UPS',
  usps: 'USPS',
  other: msg('Other'),
}

/** A carrier's name to show: its own name, or "Other" in the app's language. */
export function carrierLabel(id: CarrierId): string {
  return id === 'other' ? t(CARRIER_NAMES.other) : CARRIER_NAMES[id]
}

/** A to Z, with Other last. */
export const CARRIER_ORDER: CarrierId[] = ['amazon', 'aramex', 'auspost', 'canadapost', 'dhl', 'dpd', 'evri', 'fedex', 'royalmail', 'smsa', 'ups', 'usps', 'other']

/** Marked with msg(): show them with t(). */
export const STATUS_LABELS: Record<Parcel['status'], string> = {
  ordered: msg('Ordered'),
  shipped: msg('On its way'),
  out: msg('Out for delivery'),
  delivered: msg('Delivered'),
}

export const STATUS_ORDER: Parcel['status'][] = ['ordered', 'shipped', 'out', 'delivered']

/** The country the device is set to ("GB", "US"), when its locale says one. */
export function deviceCountry(): string | undefined {
  try {
    return new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale).region
  } catch {
    return undefined
  }
}

/** Upper case, no spaces or dashes. */
export function cleanTracking(s: string): string {
  return normalizeDigits(s).toUpperCase().replace(/[\s-]/g, '')
}

/** National posts Hub knows, by country code. */
const POSTS: Record<string, CarrierId> = { GB: 'royalmail', US: 'usps', CA: 'canadapost', AU: 'auspost' }

/** International post: two letters, nine digits and the country it was posted in ("LX123456789CN"). */
const POSTAL = /^[A-Z]{2}\d{9}([A-Z]{2})$/

/**
 * The carrier a tracking number most likely belongs to, from its shape. Numbers that
 * several carriers use (e.g. 12 digits) go to the likeliest one; you can change it.
 * `country` is where you live: post from abroad is tracked by your own country's post.
 */
export function detectCarrier(raw: string, country = deviceCountry()): CarrierId | null {
  const n = cleanTracking(raw)
  if (!n) return null
  if (/^1Z[0-9A-Z]{16}$/.test(n)) return 'ups'
  if (/^TBA\d{9,13}$/.test(n) || /^(?:AMZ|QLA)[0-9A-Z]{9,14}$/.test(n)) return 'amazon'
  // Posted in a country whose post Hub knows (Royal Mail's tracked services end in GB).
  const postedIn = POSTAL.exec(n)?.[1]
  if (postedIn && POSTS[postedIn]) return POSTS[postedIn]
  if (/^(?:JJD|JVGL|GM)\d{10,24}$/.test(n) || /^JD\d{16,20}$/.test(n)) return 'dhl'
  // Evri (UK): 16 characters, usually starting with H or T.
  if (/^[HT][0-9A-Z]{15}$/.test(n) && /\d{6}/.test(n)) return 'evri'
  if (/^\d+$/.test(n)) {
    // USPS: 22 digits starting 92 to 95, or 30 or more with the ZIP code in front (420…).
    if ((n.length === 22 && /^9[2-5]/.test(n)) || (n.length >= 30 && /^420\d{5}9[2-5]/.test(n))) return 'usps'
    if (n.length === 14) return 'dpd'
    if (n.length === 10) return 'dhl'
    if (n.length === 12 || n.length === 15 || n.length === 20 || n.length === 22) return 'fedex'
    if (n.length === 16) return 'evri'
  }
  // Post from elsewhere: your own country's post carries it the last part of the way.
  if (postedIn) return (country && POSTS[country.toUpperCase()]) || null
  return null
}

/** Looks like a tracking number, even when Hub can't tell whose (post from abroad, say). */
function isTrackingNumber(n: string): boolean {
  return !!detectCarrier(n) || POSTAL.test(n)
}

/**
 * The carrier's own tracking page for a number. Where a carrier has a site per country
 * (Amazon, DPD), `country` picks the UK one for UK users; otherwise its worldwide page.
 */
export function trackingUrl(carrier: CarrierId | string | undefined, raw: string, country = deviceCountry()): string | undefined {
  const n = encodeURIComponent(cleanTracking(raw))
  if (!n) return undefined
  const uk = country?.toUpperCase() === 'GB'
  switch (carrier) {
    case 'amazon':
      return uk ? `https://track.amazon.co.uk/tracking/${n}` : `https://track.amazon.com/tracking/${n}`
    case 'aramex':
      return `https://www.aramex.com/track/results?ShipmentNumber=${n}`
    case 'auspost':
      return `https://auspost.com.au/mypost/track/details/${n}`
    case 'canadapost':
      return `https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=${n}`
    case 'dhl':
      return `https://www.dhl.com/global-en/home/tracking.html?tracking-id=${n}&submit=1`
    case 'dpd':
      return uk ? `https://track.dpd.co.uk/search?reference=${n}` : `https://tracking.dpd.de/status/en_US/parcel/${n}`
    case 'evri':
      return `https://www.evri.com/track/parcel/${n}/details`
    case 'fedex':
      return `https://www.fedex.com/fedextrack/?trknbr=${n}`
    case 'royalmail':
      return `https://www.royalmail.com/track-your-item#/tracking-results/${n}`
    case 'smsa':
      return `https://www.smsaexpress.com/trackingdetails?tracknumbers=${n}`
    case 'ups':
      return `https://www.ups.com/track?tracknum=${n}`
    case 'usps':
      return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`
    default:
      // Unknown carrier: a free site that tracks most of them.
      return `https://t.17track.net/en#nums=${n}`
  }
}

/* ---------- Finding parcels in emails ---------- */

export interface MailLike {
  id: string
  subject: string
  snippet: string
  from: { name: string; email: string }
  /** ISO time */
  date: string
}

export interface ParcelCandidate {
  emailId: string
  name: string
  carrier?: CarrierId
  tracking?: string
  status: Parcel['status']
  /** yyyy-MM-dd */
  expected?: string
}

const STRONG = /\b(dispatched|shipped|has shipped|on (?:its|the) way|out for delivery|been delivered|was delivered|delivered today|is delivered|in transit|tracking (?:number|code|link)|track (?:your|my) (?:parcel|order|package|delivery)|parcel|courier|arriving|arrives|estimated delivery|delivery (?:date|window|update)|your delivery|ready for collection|order (?:confirmed|confirmation)|thanks for your order|thank you for your order)\b/i
const MARKETING = /\b(\d+% off|sale|deals?|discount|offer|newsletter|free delivery on|voucher|win\b)/i

const SENDER_CARRIERS: [RegExp, CarrierId][] = [
  [/royal ?mail|parcelforce/i, 'royalmail'],
  [/\busps\b/i, 'usps'],
  [/canada ?post|postescanada/i, 'canadapost'],
  [/australia ?post|auspost/i, 'auspost'],
  [/\bdpd\b/i, 'dpd'],
  [/evri|hermes/i, 'evri'],
  [/\bups\b/i, 'ups'],
  [/\bdhl\b/i, 'dhl'],
  [/fedex/i, 'fedex'],
  [/aramex/i, 'aramex'],
  [/\bsmsa\b/i, 'smsa'],
  [/amazon/i, 'amazon'],
]

/** Tracking numbers in some text: tokens a carrier recognises (plain digits only next to "track…"). */
export function findTrackingNumbers(text: string): string[] {
  const out: string[] = []
  const tracky = /track|consignment|parcel (?:number|no)|reference|shipment|waybill|\bawb\b/i.test(text)
  for (const m of text.toUpperCase().matchAll(/\b[0-9A-Z]{10,24}\b/g)) {
    const t = m[0]
    if (!/\d{5}/.test(t)) continue
    if (!isTrackingNumber(t)) continue
    if (/^\d+$/.test(t) && !tracky) continue
    if (!out.includes(t)) out.push(t)
  }
  return out
}

/** Status from the words used: delivered, out for delivery, on its way or just ordered. */
export function statusFromText(text: string): Parcel['status'] {
  const t = text.toLowerCase()
  if (/out for delivery|arriving today|with the driver|driver is on/.test(t)) return 'out'
  if (/\b(has been|was|been|is now|parcel|package|order) delivered\b|\bdelivered (today|to|at|safely)\b|^delivered\b/.test(t) && !/will be delivered|to be delivered|being delivered|once delivered|(?:\bnot|n['’]t|unable to)(?: yet| been| be)* delivered/.test(t)) return 'delivered'
  if (/dispatched|shipped|on (its|the) way|in transit|posted|handed (it )?to|collected by|tracking/.test(t)) return 'shipped'
  if (/order (confirmed|confirmation|received)|thanks for your order|thank you for your order|we('ve| have) got your order/.test(t)) return 'ordered'
  return 'shipped'
}

/** A friendly name: who it's from ("Zara"), taken from the subject or the sender. */
export function parcelName(m: Pick<MailLike, 'subject' | 'from'>): string {
  const subject = m.subject.replace(/^(re|fwd?|fw):\s*/i, '').trim()
  const from = /\b(?:parcel|order|package|delivery|item) from ([A-Z0-9][\w&'.+ -]{1,30}?)(?=\s+(?:is|has|was|will|are)\b|[,.!:|(–-]|$)/i.exec(subject)
  if (from) return from[1].trim()
  const sender = m.from.name.replace(/\b(no-?reply|noreply|do not reply|notifications?|orders?|team|customer service|delivery|shipping|updates?)\b/gi, '').replace(/[<>"]/g, '').trim()
  const domain = m.from.email.split('@')[1]?.split('.').slice(-3)[0] ?? ''
  const who = sender || (domain ? domain.charAt(0).toUpperCase() + domain.slice(1) : '')
  const short = subject.length > 48 ? `${subject.slice(0, 46).trim()}…` : subject
  return who ? (short && !short.toLowerCase().includes(who.toLowerCase()) ? `${who}: ${short}` : short || who) : short || t('Parcel')
}

/** "Arriving Tuesday", "arrives by 12 December", "estimated delivery: tomorrow" → a date. */
export function expectedFromText(text: string, sent: Date): string | undefined {
  const m = /(?:arriv\w*|expected|estimated delivery|delivery (?:date|by|on)|due|get it|delivered)\s*(?:on|by|:)?\s*([^.!|\n]{3,40})/i.exec(text)
  if (!m) return undefined
  const d = GB.parseDate(m[1], sent, { forwardDate: true })
  if (!d || isNaN(d.getTime())) return undefined
  const days = (d.getTime() - sent.getTime()) / 86_400_000
  return days > -1 && days < 60 ? format(d, 'yyyy-MM-dd') : undefined
}

/** A parcel to offer from a shipping or delivery email; null if it isn't one. */
export function parcelFromEmail(m: MailLike): ParcelCandidate | null {
  const text = `${m.subject} · ${m.snippet}`
  const tracking = findTrackingNumbers(text)[0]
  if (!tracking && (!STRONG.test(text) || (MARKETING.test(m.subject) && !/dispatched|shipped|delivered|out for delivery/i.test(m.subject)))) return null
  const carrier = (tracking ? detectCarrier(tracking) : null) ?? SENDER_CARRIERS.find(([re]) => re.test(`${m.from.name} ${m.from.email}`))?.[1]
  const sent = new Date(m.date)
  return {
    emailId: m.id,
    name: parcelName(m),
    carrier: carrier ?? undefined,
    tracking,
    status: statusFromText(text),
    expected: isNaN(sent.getTime()) ? undefined : expectedFromText(text, sent),
  }
}
