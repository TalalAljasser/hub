import { describe, expect, it } from 'vitest'
import {
  applicationReminders,
  applicationsSummary,
  cleanDraft,
  cleanLink,
  deadlineInfo,
  decisionText,
  groupByStatus,
  linkLabel,
  nextDeadline,
  type Application,
} from './applications'

let n = 0
const app = (patch: Partial<Application> = {}): Application => ({
  id: `a${++n}`,
  name: 'Example University',
  kind: 'university',
  status: 'planning',
  links: [],
  createdAt: 1,
  updatedAt: 1,
  ...patch,
})

const TODAY = '2027-01-10'

describe('cleanLink', () => {
  it('adds https:// to a bare address', () => {
    expect(cleanLink('ucas.com')).toBe('https://ucas.com/')
    expect(cleanLink('  www.commonapp.org/apply ')).toBe('https://www.commonapp.org/apply')
    expect(cleanLink('http://example.org/jobs')).toBe('http://example.org/jobs')
    expect(cleanLink('example.org:8080/apply')).toBe('https://example.org:8080/apply')
  })

  it('refuses anything that is not a web page', () => {
    expect(cleanLink('javascript:alert(1)')).toBeNull()
    expect(cleanLink('file:///etc/passwd')).toBeNull()
    expect(cleanLink('mailto:someone@example.org')).toBeNull()
    expect(cleanLink('not a link')).toBeNull()
    expect(cleanLink('word')).toBeNull()
    expect(cleanLink('')).toBeNull()
  })

  it('makes a short label', () => {
    expect(linkLabel('https://www.ucas.com/')).toBe('ucas.com')
    expect(linkLabel('https://jobs.example.org/roles/123/')).toBe('jobs.example.org/roles/123')
  })
})

describe('cleanDraft', () => {
  it('trims, drops empty fields, bad dates and bad links, and keeps each link once', () => {
    const d = cleanDraft({
      name: '  Example College ',
      kind: 'university',
      status: 'applied',
      programme: '  ',
      via: ' UCAS ',
      deadline: '2027-01-31',
      decisionDate: 'soon',
      notes: '',
      links: ['ucas.com', 'https://ucas.com/', 'javascript:void(0)'],
    })
    expect(d).toEqual({ name: 'Example College', kind: 'university', status: 'applied', via: 'UCAS', deadline: '2027-01-31', links: ['https://ucas.com/'] })
  })
})

describe('deadlineInfo', () => {
  it('counts down to the deadline while still planning', () => {
    expect(deadlineInfo(app({ deadline: TODAY }), TODAY)).toEqual({ text: 'Due today', urgency: 'now' })
    expect(deadlineInfo(app({ deadline: '2027-01-11' }), TODAY)).toEqual({ text: 'Due tomorrow', urgency: 'now' })
    expect(deadlineInfo(app({ deadline: '2027-01-13' }), TODAY)).toEqual({ text: 'Due in 3 days', urgency: 'soon' })
    expect(deadlineInfo(app({ deadline: '2027-01-16' }), TODAY)).toEqual({ text: 'Due in 6 days', urgency: 'week' })
    expect(deadlineInfo(app({ deadline: '2027-02-07' }), TODAY)).toEqual({ text: 'Due in 4 weeks', urgency: 'later' })
    expect(deadlineInfo(app({ deadline: '2027-01-09' }), TODAY)).toEqual({ text: 'Deadline passed', urgency: 'past' })
  })

  it('has nothing to say once it is sent, or without a deadline', () => {
    expect(deadlineInfo(app({ deadline: '2027-01-13', status: 'applied' }), TODAY)).toBeNull()
    expect(deadlineInfo(app(), TODAY)).toBeNull()
  })
})

describe('decisionText', () => {
  it('says when to expect a decision, or when it came', () => {
    expect(decisionText(app({ status: 'applied', decisionDate: '2027-03-12' }), TODAY)).toBe('Decision expected 12 Mar')
    expect(decisionText(app({ status: 'offer', decisionDate: '2027-01-02' }), TODAY)).toBe('Decision on 2 Jan')
    expect(decisionText(app({ status: 'interview', decisionDate: '2028-01-02' }), TODAY)).toBe('Decision expected 2 Jan 2028')
    expect(decisionText(app({ status: 'planning', decisionDate: '2027-03-12' }), TODAY)).toBeNull()
  })
})

describe('groupByStatus', () => {
  it('groups in pipeline order, soonest deadline or decision first, leaving out empty groups', () => {
    const later = app({ name: 'B', deadline: '2027-03-01' })
    const sooner = app({ name: 'A', deadline: '2027-02-01' })
    const undated = app({ name: 'C' })
    const offer = app({ name: 'D', status: 'offer' })
    const applied = app({ name: 'E', status: 'applied', decisionDate: '2027-04-01' })
    const groups = groupByStatus([offer, later, undated, applied, sooner])
    expect(groups.map((g) => g.status)).toEqual(['planning', 'applied', 'offer'])
    expect(groups[0].items.map((a) => a.name)).toEqual(['A', 'B', 'C'])
  })
})

describe('summary and next deadline', () => {
  it('names the next deadline still to meet', () => {
    const apps = [app({ name: 'Past', deadline: '2027-01-01' }), app({ name: 'Soon', deadline: '2027-01-12' }), app({ name: 'Sent', status: 'applied', deadline: '2027-01-11' })]
    expect(nextDeadline(apps, TODAY)?.name).toBe('Soon')
    expect(applicationsSummary(apps, TODAY)).toBe('Next deadline: Soon. Due in 2 days')
  })

  it('counts offers, then what is in progress', () => {
    expect(applicationsSummary([], TODAY)).toBe('Universities, jobs and scholarships in one place')
    expect(applicationsSummary([app({ status: 'offer' }), app({ status: 'applied' })], TODAY)).toBe('1 offer so far')
    expect(applicationsSummary([app({ status: 'applied' }), app({ status: 'interview' }), app({ status: 'rejected' })], TODAY)).toBe('2 applications in progress')
  })
})

describe('applicationReminders', () => {
  const now = new Date(2027, 0, 10, 7, 0)

  it('reminds a week before, the day before and on the day, at the morning time', () => {
    const r = applicationReminders([app({ id: 'x', name: 'Example University', programme: 'Physics', deadline: '2027-01-17' })], now, 14, '08:00')
    expect(r.map((x) => x.tag)).toEqual(['app7-x', 'app1-x', 'app0-x'])
    expect(r[0].at).toBe(new Date(2027, 0, 10, 8, 0).getTime())
    expect(r[0].title).toBe('Deadline in a week: Example University')
    expect(r[0].body).toBe('Physics · Sunday 17 Jan')
    expect(r[2].at).toBe(new Date(2027, 0, 17, 8, 0).getTime())
    expect(r.every((x) => x.url === '#/school?tab=applications')).toBe(true)
  })

  it('skips sent applications, times already gone and those beyond the window', () => {
    const sent = app({ status: 'applied', deadline: '2027-01-12' })
    const far = app({ deadline: '2027-03-01' })
    const today = app({ id: 't', deadline: '2027-01-10' })
    const r = applicationReminders([sent, far, today], new Date(2027, 0, 10, 9, 0), 14, '08:00')
    expect(r).toEqual([])
  })
})
