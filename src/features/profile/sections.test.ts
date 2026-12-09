import { describe, expect, it } from 'vitest'
import { DEFAULT_PROFILE, readProfile } from '../../lib/profile'
import { enabledFeatures, enabledSections, isSectionOn, sectionPatch } from './sections'

describe('enabledSections', () => {
  it('has the optional sections off by default, for someone new', () => {
    const s = enabledSections(DEFAULT_PROFILE)
    expect(s.has('prayer')).toBe(false)
    expect(s.has('school')).toBe(false)
    expect(s.has('tasks')).toBe(true)
    expect(s.size).toBe(8)
  })

  it('keeps everything on for a profile from before they could be turned off', () => {
    const s = enabledSections(readProfile({ onboarded: true, whoop: true, music: 'youtube' }))
    expect(s.has('prayer')).toBe(true)
    expect(s.has('school')).toBe(true)
    expect(s.size).toBe(10)
  })

  it('hides Faith and School when turned off', () => {
    const s = enabledSections({ faith: 'none', student: false })
    expect(s.has('prayer')).toBe(false)
    expect(s.has('school')).toBe(false)
    expect(s.has('tasks')).toBe(true)
    expect(s.has('settings')).toBe(true)
  })

  it('never hides home or the core sections', () => {
    const off = { faith: 'none', student: false } as const
    for (const r of ['home', 'tasks', 'calendar', 'money', 'health', 'life', 'ideas', 'mail', 'settings'] as const) expect(isSectionOn(off, r)).toBe(true)
  })
})

describe('sectionPatch', () => {
  it('maps switches to profile fields', () => {
    expect(sectionPatch('prayer', false)).toEqual({ faith: 'none' })
    expect(sectionPatch('prayer', true)).toEqual({ faith: 'islam' })
    expect(sectionPatch('school', false)).toEqual({ student: false })
  })
})

describe('enabledFeatures', () => {
  it('reads the smaller switches', () => {
    const f = enabledFeatures({ ...DEFAULT_PROFILE, music: 'none', whoop: false, country: 'GB', city: 'London' })
    expect(f.music).toBeNull()
    expect(f.whoop).toBe(false)
    expect(f.london).toBe(true)
    expect(enabledFeatures({ ...DEFAULT_PROFILE, music: 'spotify', country: 'FR', city: 'Paris' })).toMatchObject({ music: 'spotify', london: false })
  })
})
