import { afterEach, describe, expect, it, vi } from 'vitest'
import { SURAHS, arabicDigits, arabicName, fetchSurah, pageOf, pageStart, readAyahs, searchSurahs, splitBasmala, surahMeta } from './quranApi'

const BASMALA = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'

describe('surahs and pages', () => {
  it('has all 114 surahs', () => {
    expect(SURAHS).toHaveLength(114)
    expect(surahMeta(2)).toMatchObject({ number: 2, name: 'Al-Baqara', meaning: 'The Cow', ayahs: 286, revelation: 'Medinan' })
    expect(SURAHS.reduce((n, s) => n + s.ayahs, 0)).toBe(6236)
  })

  it('knows where pages start and which page an ayah is on', () => {
    expect(pageStart(1)).toEqual({ surah: 1, ayah: 1 })
    expect(pageStart(2)).toEqual({ surah: 2, ayah: 1 })
    expect(pageStart(604)).toEqual({ surah: 112, ayah: 1 })
    expect(pageStart(9999)).toEqual({ surah: 112, ayah: 1 })
    expect(pageOf(1, 7)).toBe(1)
    expect(pageOf(2, 5)).toBe(2)
    expect(pageOf(2, 6)).toBe(3)
    expect(pageOf(2, 255)).toBe(42)
    expect(pageOf(3, 1)).toBe(50)
    expect(pageOf(114, 6)).toBe(604)
  })

  it('gives each surah its plain Arabic name', () => {
    const name = (n: number) => arabicName(surahMeta(n)!)
    expect(name(1)).toBe('الفاتحة')
    expect(name(2)).toBe('البقرة')
    expect(name(3)).toBe('آل عمران')
    expect(name(34)).toBe('سبأ')
    expect(name(78)).toBe('النبأ')
    expect(SURAHS.every((s) => /^[\u0621-\u064A ]+$/.test(arabicName(s)))).toBe(true)
  })
})

describe('splitBasmala', () => {
  it('takes the basmala off the first ayah of a surah', () => {
    expect(splitBasmala(`${BASMALA} الٓمٓ`, 2, 1)).toEqual({ text: 'الٓمٓ', basmala: true })
    // Some surahs spell it with a shadda on the ba.
    expect(splitBasmala('بِّسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ وَٱلتِّينِ وَٱلزَّيْتُونِ', 95, 1)).toEqual({ text: 'وَٱلتِّينِ وَٱلزَّيْتُونِ', basmala: true })
  })

  it('leaves Al-Fatiha, At-Tawbah and other ayahs alone', () => {
    expect(splitBasmala(`﻿${BASMALA}`, 1, 1)).toEqual({ text: BASMALA, basmala: false })
    expect(splitBasmala('بَرَآءَةٌۭ مِّنَ ٱللَّهِ', 9, 1).basmala).toBe(false)
    expect(splitBasmala(`${BASMALA} x`, 2, 2).basmala).toBe(false)
    expect(splitBasmala('قُلْ هُوَ ٱللَّهُ أَحَدٌ', 112, 1).basmala).toBe(false)
  })
})

describe('readAyahs', () => {
  it('keeps what the reader needs', () => {
    const list = readAyahs([{ number: 1, numberInSurah: 1, text: '﻿abc', page: 1, juz: 1, sajda: false }, { number: 2, numberInSurah: 2, text: 'x', page: 1, juz: 1, sajda: { id: 1 } }])
    expect(list).toEqual([
      { number: 1, numberInSurah: 1, text: 'abc', page: 1, juz: 1, sajda: false },
      { number: 2, numberInSurah: 2, text: 'x', page: 1, juz: 1, sajda: true },
    ])
  })
})

describe('arabicDigits', () => {
  it('writes numbers in Arabic-Indic digits', () => {
    expect(arabicDigits(255)).toBe('٢٥٥')
    expect(arabicDigits(10)).toBe('١٠')
  })
})

describe('searchSurahs', () => {
  const found = (q: string) => searchSurahs(q).map((s) => s.number)

  it('finds every surah by the Arabic name shown', () => {
    for (const s of SURAHS) expect(found(arabicName(s))).toContain(s.number)
  })

  it('takes Arabic typed without hamza, and Arabic digits', () => {
    expect(found('الانعام')).toContain(6)
    expect(found('الاعراف')).toContain(7)
    expect(found('ابراهيم')).toContain(14)
    expect(found('الانسان')).toContain(76)
    expect(found('١٨')).toEqual([18])
    expect(found('18')).toEqual([18])
    expect(found('baqara')).toEqual([2])
  })
})

describe('a reply that isn’t JSON', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('gives the app’s message, not the parser’s', async () => {
    vi.stubGlobal('fetch', async () => new Response('<!DOCTYPE html>', { status: 200 }))
    await expect(fetchSurah(1)).rejects.toThrow('didn’t answer properly')
  })
})
