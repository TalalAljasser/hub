import { describe, expect, it } from 'vitest'
import {
  choicesFromStop,
  cleanStation,
  groupArrivals,
  isBusRoute,
  lineColour,
  minutesWords,
  parseArrivals,
  parseLineStatuses,
  parseStopSearch,
  summariseLines,
  toneOf,
  type LineStatus,
} from './tfl'

describe('toneOf', () => {
  it('sorts TfL severities into good, minor, severe and closed', () => {
    expect(toneOf(10)).toBe('good')
    expect(toneOf(9)).toBe('minor')
    expect(toneOf(6)).toBe('severe')
    expect(toneOf(2)).toBe('severe')
    expect(toneOf(20)).toBe('closed')
  })
})

describe('parseLineStatuses', () => {
  it('keeps the worst status and every reason', () => {
    const [l] = parseLineStatuses([
      {
        id: 'district',
        name: 'District',
        modeName: 'tube',
        lineStatuses: [
          { statusSeverity: 9, statusSeverityDescription: 'Minor Delays', reason: 'Signal failure at Earl’s Court.' },
          { statusSeverity: 5, statusSeverityDescription: 'Part Closure', reason: 'No service to Wimbledon.' },
        ],
      },
    ])
    expect(l.severity).toBe(5)
    expect(l.tone).toBe('severe')
    expect(l.status).toBe('Part Closure, Minor Delays')
    expect(l.reason).toContain('Wimbledon')
    expect(l.reason).toContain('Signal failure')
  })

  it('treats a line with no statuses as good service and skips junk', () => {
    const list = parseLineStatuses([{ id: '25', name: '25', modeName: 'bus', lineStatuses: [] }, null, { name: 'no id' }])
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: '25', tone: 'good', status: 'Good Service' })
    expect(parseLineStatuses({ message: 'error' })).toEqual([])
  })
})

describe('summariseLines', () => {
  const line = (id: string, tone: LineStatus['tone'], status: string, mode = 'tube'): LineStatus => ({ id, name: id[0].toUpperCase() + id.slice(1), mode, severity: 0, status, tone })

  it('says all good when it is', () => {
    expect(summariseLines([line('victoria', 'good', 'Good Service'), line('central', 'good', 'Good Service')])).toBe('Good service on all 2 lines')
    expect(summariseLines([line('25', 'good', 'Good Service', 'bus')])).toBe('Good service on the Bus 25')
  })

  it('puts the worst problems first', () => {
    const s = summariseLines([line('central', 'minor', 'Minor Delays'), line('district', 'severe', 'Severe Delays'), line('victoria', 'good', 'Good Service')])
    expect(s).toBe('District: severe delays · Central: minor delays')
  })

  it('says closed at night', () => {
    expect(summariseLines([line('victoria', 'closed', 'Service Closed')])).toBe('Closed for now')
  })
})

describe('stops', () => {
  it('reads search results', () => {
    expect(parseStopSearch({ matches: [{ id: '940GZZLUOXC', name: 'Oxford Circus Underground Station', modes: ['tube'] }, { name: 'x' }] })).toEqual([
      { id: '940GZZLUOXC', name: 'Oxford Circus Underground Station', modes: ['tube'] },
    ])
    expect(parseStopSearch(null)).toEqual([])
  })

  it('cleans station names', () => {
    expect(cleanStation('Oxford Circus Underground Station')).toBe('Oxford Circus')
    expect(cleanStation('Stratford (London) Rail Station')).toBe('Stratford')
    expect(cleanStation('Oxford Circus Station  / Margaret Street')).toBe('Oxford Circus Station / Margaret Street')
    expect(cleanStation('Check Front of Train')).toBe('Check the front of the train')
  })

  it('a station is its own choice', () => {
    const c = choicesFromStop({ naptanId: '940GZZLUOXC', stopType: 'NaptanMetroStation', commonName: 'Oxford Circus Underground Station', modes: ['tube'], lines: [{ name: 'Victoria' }] })
    expect(c).toEqual([{ id: '940GZZLUOXC', name: 'Oxford Circus', modes: ['tube'], lines: ['Victoria'], letter: undefined, towards: undefined }])
  })

  it('opens a bus stop pair into its lettered stops', () => {
    const c = choicesFromStop({
      naptanId: '490G00001034',
      stopType: 'NaptanOnstreetBusCoachStopPair',
      commonName: 'Oxford Circus / Cavendish Place',
      modes: ['bus'],
      children: [
        {
          naptanId: '490001034ZG',
          stopType: 'NaptanPublicBusCoachTram',
          commonName: 'Oxford Circus / Cavendish Place',
          stopLetter: 'CA',
          modes: ['bus'],
          additionalProperties: [{ key: 'Towards', value: 'Piccadilly Circus' }],
          lines: [{ name: '139' }, { name: '98' }],
        },
      ],
    })
    expect(c).toEqual([{ id: '490001034ZG', name: 'Oxford Circus / Cavendish Place', letter: 'CA', towards: 'Piccadilly Circus', modes: ['bus'], lines: ['139', '98'] }])
  })

  it('opens an interchange into stations and bus stops, leaving out entrances and national rail only', () => {
    const c = choicesFromStop({
      naptanId: 'HUBSRA',
      stopType: 'TransportInterchange',
      commonName: 'Stratford',
      children: [
        { naptanId: '940GZZLUSTD', stopType: 'NaptanMetroStation', commonName: 'Stratford Underground Station', modes: ['tube'] },
        { naptanId: '910GSTFD', stopType: 'NaptanRailStation', commonName: 'Stratford (London) Rail Station', modes: ['national-rail', 'elizabeth-line'] },
        { naptanId: '910GXXX', stopType: 'NaptanRailStation', commonName: 'Somewhere Rail Station', modes: ['national-rail'] },
        { naptanId: '4900STFD1', stopType: 'NaptanRailEntrance', commonName: 'Stratford Station', modes: ['overground'] },
        {
          naptanId: '490G000773',
          stopType: 'NaptanBusCoachStation',
          commonName: 'Stratford Bus Station',
          modes: ['bus'],
          children: [{ naptanId: '490012904A', stopType: 'NaptanPublicBusCoachTram', commonName: 'Stratford Bus Station', stopLetter: 'A', modes: ['bus'] }],
        },
      ],
    })
    expect(c.map((x) => x.id)).toEqual(['940GZZLUSTD', '910GSTFD', '490012904A'])
    expect(c[1].modes).toEqual(['elizabeth-line'])
    expect(c[2].letter).toBe('A')
  })

  it('knows a bus route number', () => {
    expect(isBusRoute('25')).toBe(true)
    expect(isBusRoute('N25')).toBe(true)
    expect(isBusRoute('SL6')).toBe(true)
    expect(isBusRoute('victoria')).toBe(false)
    expect(isBusRoute('')).toBe(false)
  })
})

describe('arrivals', () => {
  const raw = [
    { id: 'a', lineId: 'victoria', lineName: 'Victoria', modeName: 'tube', destinationName: 'Brixton Underground Station', platformName: 'Southbound - Platform 4', timeToStation: 400 },
    { id: 'b', lineId: 'victoria', lineName: 'Victoria', modeName: 'tube', destinationName: 'Brixton Underground Station', platformName: 'Southbound - Platform 4', timeToStation: 40 },
    { id: 'c', lineId: 'victoria', lineName: 'Victoria', modeName: 'tube', destinationName: 'Walthamstow Central Underground Station', timeToStation: 130 },
    { id: 'd', lineId: 'victoria', lineName: 'Victoria', modeName: 'tube', destinationName: 'Brixton Underground Station', timeToStation: 700 },
    { id: 'e', lineId: 'victoria', lineName: 'Victoria', modeName: 'tube', destinationName: 'Brixton Underground Station', timeToStation: 900 },
    { id: 'f', lineName: 'broken' },
  ]

  it('sorts arrivals soonest first and tidies names', () => {
    const list = parseArrivals(raw)
    expect(list.map((a) => a.id)).toEqual(['b', 'c', 'a', 'd', 'e'])
    expect(list[0].destination).toBe('Brixton')
  })

  it('groups by line and destination with the next three', () => {
    const groups = groupArrivals(parseArrivals(raw))
    expect(groups.map((g) => g.destination)).toEqual(['Brixton', 'Walthamstow Central'])
    expect(groups[0].minutes).toEqual([0, 6, 11])
    expect(groups[1].minutes).toEqual([2])
  })

  it('says due under a minute', () => {
    expect(minutesWords(0)).toBe('due')
    expect(minutesWords(4)).toBe('4 min')
  })

  it('has colours for lines and buses', () => {
    expect(lineColour('victoria')).toBe('#0098D4')
    expect(lineColour('25', 'bus')).toBe('#DC241F')
  })
})
