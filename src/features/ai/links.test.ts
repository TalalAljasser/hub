import { describe, expect, it, vi } from 'vitest'
import { allowedLinks, cleanLinks, isLinkId, linksForAi, openLink } from './links'

describe('links', () => {
  it('only offers sections this person uses', () => {
    const basic = allowedLinks({ faith: 'none', student: false, whoop: false })
    expect(basic).toContain('tasks')
    expect(basic).not.toContain('prayer')
    expect(basic).not.toContain('exams')
    expect(basic).not.toContain('whoop')
    const all = allowedLinks({ faith: 'islam', student: true, whoop: true })
    expect(all).toEqual(expect.arrayContaining(['prayer', 'quran', 'exams', 'whoop']))
  })

  it('checks ids safely', () => {
    expect(isLinkId('budget')).toBe(true)
    expect(isLinkId('toString')).toBe(false)
    expect(isLinkId(3)).toBe(false)
  })

  it('cleans Claude’s links', () => {
    const allowed = allowedLinks({ faith: 'none', student: false, whoop: false })
    expect(cleanLinks(['budget', 'budget', 'exams', 'nope', 'tasks', 'calendar', 'mail'], allowed)).toEqual(['budget', 'tasks', 'calendar'])
    expect(cleanLinks('budget', allowed)).toEqual([])
  })

  it('opens the right page and tab', () => {
    const go = vi.fn()
    openLink(go, 'budget')
    expect(go).toHaveBeenCalledWith('money', { tab: 'budget' })
    openLink(go, 'tasks')
    expect(go).toHaveBeenLastCalledWith('tasks', undefined)
  })

  it('describes them for Claude', () => {
    expect(linksForAi(['tasks', 'budget'])).toEqual([
      { id: 'tasks', what: 'the to-do list' },
      { id: 'budget', what: 'monthly budgets' },
    ])
  })
})
