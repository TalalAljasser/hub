import { LANG, formatNumber, t, tn } from '../../i18n'

/**
 * Units and lists in the app's language. Units come from the catalogue rather than
 * Intl's unit style, so English reads as it always has ("62.5 kg", "750 ml") and Arabic
 * uses the app's own abbreviations (كغ، غ، مل).
 */

/** 62.5 -> "62.5 kg"; `digits` is the most decimals shown. */
export function formatKg(n: number, digits = 2): string {
  return t('{n} kg', { n: formatNumber(n, { maximumFractionDigits: digits }) })
}

/** 612 -> "612 kcal" (with the right plural in Arabic). */
export function formatKcal(n: number): string {
  return tn(Math.round(n), '{n} kcal', '{n} kcal')
}

/** 0.45 -> "45%" */
export function formatPercent(v: number): string {
  return formatNumber(v, { style: 'percent', maximumFractionDigits: 0 })
}

/** Names one after another: "a, b, c" (with an Arabic comma in Arabic). */
export function joinList(items: string[]): string {
  return items.join(LANG === 'ar' ? '، ' : ', ')
}
