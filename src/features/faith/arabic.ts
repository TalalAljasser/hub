import type { TextSize } from './quran'

/**
 * Fonts for Quranic Arabic: a proper Uthmani font when the device has one, then good
 * Naskh fonts (Geeza Pro on iPhone and Mac, Noto Naskh on Android and Windows).
 */
export const ARABIC_FONT =
  "'KFGQPC Uthmanic Script HAFS', 'Uthmanic Hafs', 'Amiri Quran', 'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', 'Geeza Pro', 'Al Bayan', 'Traditional Arabic', 'Segoe UI', serif"

export const ARABIC_SIZE: Record<TextSize, string> = {
  s: 'text-2xl leading-[2.1]',
  m: 'text-[28px] leading-[2.15]',
  l: 'text-[34px] leading-[2.2]',
  xl: 'text-[40px] leading-[2.25]',
}

export const TRANSLATION_SIZE: Record<TextSize, string> = {
  s: 'text-sm leading-relaxed',
  m: 'text-base leading-relaxed',
  l: 'text-lg leading-relaxed',
  xl: 'text-xl leading-relaxed',
}
