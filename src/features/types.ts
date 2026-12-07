import type { Go } from '../lib/hooks'

/** Props every section page gets. `params` holds the route's query, e.g. tab=exams. */
export interface PageProps {
  go: Go
  params: URLSearchParams
}

/** Props every hub tile gets. Render a <Tile> (components/Tile), or null to hide. */
export interface TileProps {
  go: Go
  now: Date
  className?: string
}
