import { normalizeDigits } from './digits'

/**
 * Text as it should be compared in a search: no capitals, no accents, plain digits, and the
 * ways the same Arabic word gets typed (with or without vowel marks, tatweel and hamza, ى or
 * ي, ة or ه) all alike. Fold both sides: `fold(title).includes(fold(query))`. Never save it.
 */
export function fold(s: string): string {
  return normalizeDigits(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
}
