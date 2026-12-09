import { Fragment, type ReactNode } from 'react'
import { t, type Vars } from '.'

/**
 * Translated text with React parts in it (a link, bold words, an icon):
 * tx('Tap {button} to install', { button: <b>{t('Add to Home Screen')}</b> }).
 * The parts can move around in the translation; anything not a part is filled in as text.
 */
export function tx(text: string, parts: Record<string, ReactNode>, vars?: Vars): ReactNode {
  const marked: Vars = { ...vars }
  for (const k of Object.keys(parts)) marked[k] = `\u0000${k}\u0000`
  const pieces = t(text, marked).split('\u0000')
  return pieces.map((piece, i) => <Fragment key={i}>{i % 2 === 1 ? (parts[piece] ?? piece) : piece}</Fragment>)
}
