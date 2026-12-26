/**
 * Transport for London's Unified API (api.tfl.gov.uk): free, no key needed at low rates,
 * and open to web pages (CORS). Line status, stop search and live arrivals. The parsing
 * is pure so it can be tested; the fetches fail with a message fit to show.
 */

import { LANG, formatNumber, msg, t } from '../../i18n'

const API = 'https://api.tfl.gov.uk'

/** Between items of a list: Arabic uses the Arabic comma. */
export const COMMA = LANG === 'ar' ? '، ' : ', '

/** A failed TfL call, with the HTTP status when TfL answered (404: it doesn't know that one). */
export class TflError extends Error {
  status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.status = status
  }
}

/** Modes with lines you can follow, besides buses. */
export const RAIL_MODES = ['tube', 'elizabeth-line', 'overground', 'dlr'] as const

export type Tone = 'good' | 'minor' | 'severe' | 'closed'

/** The lines you can pick even offline (TfL's list replaces it when it loads). */
export const KNOWN_LINES: { id: string; name: string; mode: string }[] = [
  ...['Bakerloo', 'Central', 'Circle', 'District', 'Hammersmith & City', 'Jubilee', 'Metropolitan', 'Northern', 'Piccadilly', 'Victoria', 'Waterloo & City'].map((name) => ({
    id: name.toLowerCase().replace(' & ', '-'),
    name,
    mode: 'tube',
  })),
  { id: 'elizabeth', name: 'Elizabeth line', mode: 'elizabeth-line' },
  ...['Liberty', 'Lioness', 'Mildmay', 'Suffragette', 'Weaver', 'Windrush'].map((name) => ({ id: name.toLowerCase(), name, mode: 'overground' })),
  { id: 'dlr', name: 'DLR', mode: 'dlr' },
]

/** msg() text: show with t(MODE_NAMES[mode]). */
export const MODE_NAMES: Record<string, string> = {
  tube: msg('Underground'),
  'elizabeth-line': msg('Elizabeth line'),
  overground: msg('Overground'),
  dlr: 'DLR',
  bus: msg('Buses'),
  tram: msg('Trams'),
}

/** TfL's words for a line's status (statusSeverityDescription), msg() text for translating. */
const STATUS_WORDS: Record<string, string> = {
  'good service': msg('Good Service'),
  'minor delays': msg('Minor Delays'),
  'severe delays': msg('Severe Delays'),
  'part closure': msg('Part Closure'),
  'planned closure': msg('Planned Closure'),
  'part suspended': msg('Part Suspended'),
  suspended: msg('Suspended'),
  'reduced service': msg('Reduced Service'),
  'special service': msg('Special Service'),
  'bus service': msg('Bus Service'),
  closed: msg('Closed'),
  'service closed': msg('Service Closed'),
  'not running': msg('Not Running'),
  diverted: msg('Diverted'),
  'change of frequency': msg('Change of frequency'),
  'issues reported': msg('Issues Reported'),
  'no issues': msg('No Issues'),
  information: msg('Information'),
  'exit only': msg('Exit Only'),
  'no step free access': msg('No Step Free Access'),
  'part closed': msg('Part Closed'),
}

/**
 * A line's status in the app's language: "Minor Delays, Part Closure" as TfL says it in
 * English; each part TfL commonly uses translated in Arabic (anything else as TfL said it).
 */
export function statusText(status: string): string {
  if (LANG === 'en') return status
  return status
    .split(', ')
    .map((s) => {
      const words = STATUS_WORDS[s.trim().toLowerCase()]
      return words ? t(words) : s
    })
    .join(COMMA)
}

export interface LineStatus {
  id: string
  name: string
  mode: string
  /** TfL severity of the worst current status (10 = good service) */
  severity: number
  /** e.g. "Good Service", "Minor Delays, Part Closure" */
  status: string
  reason?: string
  tone: Tone
}

export interface StopMatch {
  id: string
  name: string
  modes: string[]
}

/** A stop or station you can save and see arrivals for. */
export interface StopChoice {
  id: string
  name: string
  /** Bus stop letter, e.g. "CA" */
  letter?: string
  towards?: string
  modes: string[]
  lines: string[]
}

export interface Arrival {
  id: string
  lineId: string
  line: string
  mode: string
  destination: string
  platform?: string
  /** Seconds until it arrives */
  seconds: number
}

export interface ArrivalGroup {
  key: string
  lineId: string
  line: string
  mode: string
  destination: string
  platform?: string
  /** Minutes until each of the next few */
  minutes: number[]
}

/* ---------- Words and colours ---------- */

/** How worried to look: green, amber, red, or grey when it's simply shut (e.g. at night). */
export function toneOf(severity: number): Tone {
  if (severity === 10 || severity === 18 || severity === 19) return 'good'
  if (severity === 20 || severity === 16) return 'closed'
  if ([1, 2, 3, 4, 5, 6, 11].includes(severity)) return 'severe'
  return 'minor'
}

const TONE_RANK: Record<Tone, number> = { severe: 0, minor: 1, closed: 2, good: 3 }

/** TfL's brand colour for a line (buses red). */
export function lineColour(id: string, mode = ''): string {
  const c: Record<string, string> = {
    bakerloo: '#B36305',
    central: '#E32017',
    circle: '#FFD300',
    district: '#00782A',
    'hammersmith-city': '#F3A9BB',
    jubilee: '#A0A5A9',
    metropolitan: '#9B0056',
    northern: '#000000',
    piccadilly: '#003688',
    victoria: '#0098D4',
    'waterloo-city': '#95CDBA',
    elizabeth: '#6950A1',
    dlr: '#00A4A7',
    liberty: '#676767',
    lioness: '#FAA61A',
    mildmay: '#0071FD',
    suffragette: '#18A95D',
    weaver: '#893B67',
    windrush: '#DC241F',
    tram: '#84B817',
  }
  if (c[id]) return c[id]
  if (mode === 'bus') return '#DC241F'
  if (mode === 'overground') return '#EE7C0E'
  return '#64748B'
}

/** Short label: tube lines keep their name, buses get "Bus 25". */
export function lineLabel(l: Pick<LineStatus, 'name' | 'mode'>): string {
  return l.mode === 'bus' ? t('Bus {name}', { name: l.name }) : l.name
}

/** "Good service on all 4 lines" or "Severe delays: District · Minor delays: Central". */
export function summariseLines(lines: LineStatus[]): string {
  if (!lines.length) return ''
  const bad = lines.filter((l) => l.tone !== 'good')
  if (!bad.length) return lines.length === 1 ? t('Good service on the {line}', { line: lineLabel(lines[0]) }) : t('Good service on all {count} lines', { count: lines.length })
  if (bad.every((l) => l.tone === 'closed')) return bad.length === lines.length ? t('Closed for now') : t('Closed: {lines}', { lines: bad.map(lineLabel).join(COMMA) })
  return bad
    .filter((l) => l.tone !== 'closed')
    .sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone])
    .map((l) => `${lineLabel(l)}: ${LANG === 'en' ? l.status.toLowerCase() : statusText(l.status)}`)
    .join(' · ')
}

/** "Oxford Circus Underground Station" -> "Oxford Circus". */
export function cleanStation(name: string): string {
  // TfL's placeholder when a train's destination isn't known yet.
  if (/^check front of train$/i.test(name.trim())) return t('Check the front of the train')
  return name
    .replace(/\s+(Underground|DLR|Rail|Overground|Elizabeth line|Tram|Bus)\s+Station$/i, '')
    .replace(/\s+Station$/i, '')
    .replace(/\s*\(London\)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function minutesWords(minutes: number): string {
  return minutes <= 0 ? t('due') : t('{minutes} min', { minutes })
}

/** The next few arrivals, with the unit once at the end: "due, 4, 9 min". */
export function arrivalWords(minutes: number[]): string {
  return minutes.map((m, i) => (m > 0 && i < minutes.length - 1 ? formatNumber(m) : minutesWords(m))).join(COMMA)
}

/* ---------- Parsing ---------- */

interface RawLine {
  id?: string
  name?: string
  modeName?: string
  lineStatuses?: { statusSeverity?: number; statusSeverityDescription?: string; reason?: string }[]
}

/** Each line with its worst current status (a line can have several, e.g. part closure + delays). */
export function parseLineStatuses(raw: unknown): LineStatus[] {
  if (!Array.isArray(raw)) return []
  return (raw as RawLine[])
    .filter((l) => l && typeof l.id === 'string')
    .map((l) => {
      const statuses = (l.lineStatuses ?? []).filter((s) => typeof s.statusSeverity === 'number')
      const sorted = [...statuses].sort((a, b) => TONE_RANK[toneOf(a.statusSeverity!)] - TONE_RANK[toneOf(b.statusSeverity!)])
      const worst = sorted[0]
      const severity = worst?.statusSeverity ?? 10
      const names = [...new Set(sorted.map((s) => s.statusSeverityDescription).filter((s): s is string => !!s))]
      const reasons = [...new Set(sorted.map((s) => s.reason?.trim()).filter((s): s is string => !!s))]
      return {
        id: l.id!,
        name: l.name ?? l.id!,
        mode: l.modeName ?? '',
        severity,
        status: names.join(', ') || 'Good Service',
        reason: reasons.join('\n\n') || undefined,
        tone: toneOf(severity),
      }
    })
}

export function parseStopSearch(raw: unknown): StopMatch[] {
  const matches = (raw as { matches?: { id?: string; name?: string; modes?: string[] }[] } | null)?.matches
  if (!Array.isArray(matches)) return []
  return matches
    .filter((m) => typeof m.id === 'string' && typeof m.name === 'string')
    .map((m) => ({ id: m.id!, name: m.name!, modes: m.modes ?? [] }))
}

interface RawStop {
  naptanId?: string
  id?: string
  commonName?: string
  stopType?: string
  stopLetter?: string
  indicator?: string
  modes?: string[]
  lines?: { id?: string; name?: string }[]
  additionalProperties?: { key?: string; value?: string }[]
  children?: RawStop[]
}

const STATION_TYPES = new Set(['NaptanMetroStation', 'NaptanRailStation'])
const BUS_STOP_TYPES = new Set(['NaptanPublicBusCoachTram'])
const GROUP_TYPES = new Set(['NaptanOnstreetBusCoachStopCluster', 'NaptanBusCoachStation', 'NaptanOnstreetBusCoachStopPair', 'TransportInterchange', 'NaptanFerryPort'])

function choiceOf(s: RawStop): StopChoice | null {
  const id = s.naptanId ?? s.id
  if (!id || !s.commonName) return null
  const letter = s.stopLetter && !s.stopLetter.startsWith('->') ? s.stopLetter : undefined
  const towards = s.additionalProperties?.find((p) => p.key === 'Towards')?.value || undefined
  return {
    id,
    name: cleanStation(s.commonName),
    letter,
    towards,
    modes: (s.modes ?? []).filter((m) => m !== 'national-rail' && m !== 'international-rail'),
    lines: [...new Set((s.lines ?? []).map((l) => l.name).filter((n): n is string => !!n))],
  }
}

/**
 * The stops you can pick from a search result: a station is itself; a bus stop group or
 * a big interchange ("HUB…") is opened up into its stations and lettered bus stops, since
 * TfL only gives arrivals for those.
 */
export function choicesFromStop(raw: unknown): StopChoice[] {
  const root = raw as RawStop | null
  if (!root || typeof root !== 'object') return []
  const out: StopChoice[] = []
  const seen = new Set<string>()
  const push = (s: RawStop) => {
    const c = choiceOf(s)
    if (c && !seen.has(c.id) && c.modes.length) {
      seen.add(c.id)
      out.push(c)
    }
  }
  const walk = (s: RawStop, depth: number) => {
    const type = s.stopType ?? ''
    if (STATION_TYPES.has(type) || BUS_STOP_TYPES.has(type)) {
      push(s)
      return
    }
    if (depth > 3) return
    if (depth === 0 || GROUP_TYPES.has(type) || (s.naptanId ?? s.id ?? '').startsWith('HUB')) {
      for (const c of s.children ?? []) walk(c, depth + 1)
    }
  }
  walk(root, 0)
  return out
}

interface RawArrival {
  id?: string
  lineId?: string
  lineName?: string
  modeName?: string
  destinationName?: string
  towards?: string
  platformName?: string
  timeToStation?: number
}

export function parseArrivals(raw: unknown): Arrival[] {
  if (!Array.isArray(raw)) return []
  return (raw as RawArrival[])
    .filter((a) => typeof a.timeToStation === 'number' && a.lineId)
    .map((a) => ({
      id: a.id ?? `${a.lineId}-${a.timeToStation}`,
      lineId: a.lineId!,
      line: a.lineName ?? a.lineId!,
      mode: a.modeName ?? '',
      destination: cleanStation(a.destinationName || a.towards || 'Check front of train'),
      platform: a.platformName && a.platformName !== 'null' ? a.platformName : undefined,
      seconds: Math.max(0, a.timeToStation!),
    }))
    .sort((a, b) => a.seconds - b.seconds)
}

/** Arrivals by line and destination, soonest first, with the next few times in minutes. */
export function groupArrivals(arrivals: Arrival[], perGroup = 3): ArrivalGroup[] {
  const groups = new Map<string, ArrivalGroup>()
  for (const a of arrivals) {
    const key = `${a.lineId}|${a.destination}`
    let g = groups.get(key)
    if (!g) {
      g = { key, lineId: a.lineId, line: a.line, mode: a.mode, destination: a.destination, platform: a.platform, minutes: [] }
      groups.set(key, g)
    }
    if (g.minutes.length < perGroup) g.minutes.push(Math.floor(a.seconds / 60))
  }
  return [...groups.values()].sort((a, b) => a.minutes[0] - b.minutes[0])
}

/** Bus route numbers look like 25, N25, W7, SL6, C10, 607, X26. */
export function isBusRoute(s: string): boolean {
  return /^(?:[A-Z]{1,2})?\d{1,3}[A-Z]?$/i.test(s.trim())
}

/* ---------- Fetching ---------- */

async function tfl<T>(path: string, signal?: AbortSignal): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new TflError(t('You’re offline.'))
  let res: Response
  try {
    res = await fetch(`${API}${path}`, { signal })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new TflError(t('Couldn’t reach TfL. Try again in a moment.'))
  }
  if (res.status === 429) throw new TflError(t('TfL is busy right now. Try again in a minute.'), 429)
  if (res.status === 404) throw new TflError(t('TfL doesn’t know that one.'), 404)
  if (!res.ok) throw new TflError(t('TfL didn’t answer ({status}).', { status: res.status }), res.status)
  try {
    return (await res.json()) as T
  } catch (e) {
    // A sign-in page or a cut-off answer: say it in the app's words, not the browser's.
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new TflError(t('Couldn’t reach TfL. Try again in a moment.'))
  }
}

/** Every tube, Elizabeth line, Overground and DLR line with its status. */
export async function fetchRailLines(signal?: AbortSignal): Promise<LineStatus[]> {
  return parseLineStatuses(await tfl<unknown>(`/Line/Mode/${RAIL_MODES.join(',')}/Status`, signal))
}

/** The status of the given lines (tube line ids and bus numbers can be mixed). */
export async function fetchLineStatuses(ids: string[], signal?: AbortSignal): Promise<LineStatus[]> {
  if (!ids.length) return []
  const list = parseLineStatuses(await tfl<unknown>(`/Line/${ids.map((i) => encodeURIComponent(i.toLowerCase())).join(',')}/Status`, signal))
  const order = new Map(ids.map((id, i) => [id.toLowerCase(), i]))
  return list.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99))
}

export async function searchStops(query: string, signal?: AbortSignal): Promise<StopMatch[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const modes = [...RAIL_MODES, 'bus'].join(',')
  return parseStopSearch(await tfl<unknown>(`/StopPoint/Search/${encodeURIComponent(q)}?modes=${modes}&maxResults=12`, signal))
}

export async function fetchStopChoices(id: string, signal?: AbortSignal): Promise<StopChoice[]> {
  return choicesFromStop(await tfl<unknown>(`/StopPoint/${encodeURIComponent(id)}`, signal))
}

export async function fetchArrivals(id: string, signal?: AbortSignal): Promise<Arrival[]> {
  return parseArrivals(await tfl<unknown>(`/StopPoint/${encodeURIComponent(id)}/Arrivals`, signal))
}
