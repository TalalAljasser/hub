import { msg } from '../i18n'

export type PaletteId = 'ios' | 'warm' | 'forest' | 'bold'

/** Colour themes. The real colours live in index.css; these are for the picker and the status bar. Names are msg() text. */
export const PALETTES: {
  id: PaletteId
  name: string
  blurb: string
  /** [background, card, accent] used for the swatch preview. */
  light: [string, string, string]
  dark: [string, string, string]
}[] = [
  { id: 'ios', name: msg('Clean'), blurb: msg('iPhone-style greys and blue'), light: ['#F2F2F7', '#FFFFFF', '#007AFF'], dark: ['#000000', '#1C1C1E', '#0A84FF'] },
  { id: 'warm', name: msg('Warm'), blurb: msg('Cream paper and terracotta'), light: ['#F6F1E9', '#FFFFFF', '#B4552F'], dark: ['#1A1714', '#24201C', '#C8643B'] },
  { id: 'forest', name: msg('Forest'), blurb: msg('Deep green and gold'), light: ['#F4F1E8', '#FFFFFF', '#9C7A2B'], dark: ['#0E1A16', '#15241F', '#C9A24A'] },
  { id: 'bold', name: msg('Bold'), blurb: msg('Near-black with bright colour'), light: ['#FAFAFA', '#FFFFFF', '#6845F0'], dark: ['#0B0B0F', '#16161D', '#7C5CFF'] },
]

export const DEFAULT_PALETTE: PaletteId = 'ios'

export function readPalette(): PaletteId {
  const p = localStorage.getItem('hub-palette') as PaletteId | null
  return p && PALETTES.some((x) => x.id === p) ? p : DEFAULT_PALETTE
}
