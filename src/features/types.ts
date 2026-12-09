import type { Go } from '../lib/hooks'

/** Props every section page gets. `params` holds the route's query, e.g. tab=exams. */
export interface PageProps {
  go: Go
  params: URLSearchParams
}

/** How much of the hub grid a square covers: 1×1, 2×1 or 2×2 (chosen in Edit hub). */
export type SquareSize = 'small' | 'wide' | 'large'

/** Props every hub square gets. Render a <Square size={size}> (components/Square); show more when bigger. */
export interface SquareProps {
  go: Go
  now: Date
  size?: SquareSize
}
