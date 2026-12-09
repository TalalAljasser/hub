import { describe, expect, it } from 'vitest'
import { sameItems, viewType } from './vault'

describe('viewType', () => {
  it('opens photos, PDFs and plain text as themselves', () => {
    expect(viewType('image/jpeg')).toBe('image/jpeg')
    expect(viewType('image/PNG')).toBe('image/png')
    expect(viewType('application/pdf')).toBe('application/pdf')
    expect(viewType('text/plain;charset=utf-8')).toBe('text/plain')
  })

  it('never opens a file that could run code as Hub', () => {
    for (const m of ['text/html', 'application/xhtml+xml', 'image/svg+xml', 'text/xml', 'application/javascript', '', undefined]) {
      expect(viewType(m)).toBe('application/octet-stream')
    }
  })
})

describe('sameItems', () => {
  const items = [
    { id: 'a', updatedAt: 1 },
    { id: 'b', updatedAt: 2 },
  ]

  it('is true only when nothing was added, removed or changed', () => {
    expect(sameItems(items, new Map([['a', 1], ['b', 2]]))).toBe(true)
    expect(sameItems(items, new Map([['a', 1], ['b', 3]]))).toBe(false)
    expect(sameItems(items, new Map([['a', 1]]))).toBe(false)
    expect(sameItems(items, new Map([['a', 1], ['b', 2], ['c', 5]]))).toBe(false)
    expect(sameItems([], new Map())).toBe(true)
  })
})
