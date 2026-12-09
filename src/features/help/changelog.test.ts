import { describe, expect, it } from 'vitest'
import { CHANGELOG, compareVersions, releasesToShow, type Release } from './changelog'

const LOG: Release[] = [
  { version: '1.2.0', highlights: ['Twelve'] },
  { version: '1.1.0', highlights: ['Eleven'] },
  { version: '1.0.0', highlights: ['Ten'] },
]

describe('compareVersions', () => {
  it('compares each number, not the text', () => {
    expect(compareVersions('0.10.0', '0.9.1')).toBe(1)
    expect(compareVersions('0.9.1', '0.9.1')).toBe(0)
    expect(compareVersions('1.0', '1.0.0')).toBe(0)
    expect(compareVersions('1.0.0', '1.0.1')).toBe(-1)
  })
})

describe('releasesToShow', () => {
  it('shows nothing on a brand-new install', () => {
    expect(releasesToShow(null, '1.2.0', false, LOG)).toEqual([])
  })

  it('shows the latest release once to someone who used Hub before it noted versions', () => {
    expect(releasesToShow(null, '1.2.0', true, LOG).map((r) => r.version)).toEqual(['1.2.0'])
    expect(releasesToShow(null, '1.1.5', true, LOG).map((r) => r.version)).toEqual(['1.1.0'])
  })

  it('shows what came after the version this device last ran, newest first', () => {
    expect(releasesToShow('1.0.0', '1.2.0', true, LOG).map((r) => r.version)).toEqual(['1.2.0', '1.1.0'])
    expect(releasesToShow('1.1.0', '1.2.0', false, LOG).map((r) => r.version)).toEqual(['1.2.0'])
  })

  it('shows nothing when nothing changed, or after going back a version', () => {
    expect(releasesToShow('1.2.0', '1.2.0', true, LOG)).toEqual([])
    expect(releasesToShow('1.2.0', '1.1.0', true, LOG)).toEqual([])
  })

  it('never shows a release newer than the running version', () => {
    expect(releasesToShow('1.0.0', '1.1.0', true, LOG).map((r) => r.version)).toEqual(['1.1.0'])
  })

  it('has whole-sentence highlights in the real changelog', () => {
    for (const r of CHANGELOG) {
      expect(r.highlights.length).toBeGreaterThan(0)
      for (const h of r.highlights) expect(h).toMatch(/^[A-Z].*\.$/)
    }
  })
})
