import { describe, expect, it } from 'vitest'
import { AR } from './ar'

/** The app's source files (not tests, not this folder), as text. */
const files = import.meta.glob(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!./**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** Every t('…'), tx('…'), msg('…') and tn(n, '…', '…') with plain text in the code. */
function keysInCode(): Set<string> {
  const out = new Set<string>()
  const lit = String.raw`'((?:[^'\\\n]|\\.)*)'`
  for (const src of Object.values(files)) {
    for (const m of src.matchAll(new RegExp(String.raw`\b(?:t|tx|msg)\(\s*` + lit, 'g'))) out.add(m[1].replace(/\\'/g, "'"))
    for (const m of src.matchAll(new RegExp(String.raw`\btn\(\s*[^,]+,\s*` + lit + String.raw`\s*,\s*` + lit, 'g'))) out.add(m[2].replace(/\\'/g, "'"))
  }
  return out
}

describe('Arabic catalogue', () => {
  it('reads the source files', () => {
    expect(Object.keys(files).length).toBeGreaterThan(100)
  })

  it('has every piece of text the app shows', () => {
    const missing = [...keysInCode()].filter((k) => !(k in AR))
    expect(missing).toEqual([])
  })

  it('keeps every {placeholder} of the English', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join()
    const wrong = Object.entries(AR).filter(([en, ar]) => {
      if (typeof ar === 'string') return names(ar) !== names(en)
      // Plural forms may drop {n} ("مهمتان" = two tasks) but mustn't add or lose anything else.
      const others = names(en.replace(/\{n\}/g, ''))
      return Object.values(ar).some((f) => names(f.replace(/\{n\}/g, '')) !== others)
    })
    expect(wrong.map(([en]) => en)).toEqual([])
  })
})
