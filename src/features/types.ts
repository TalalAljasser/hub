import type { Go } from '../lib/hooks'

/** Props every section page gets. `params` holds the route's query, e.g. tab=exams. */
export interface PageProps {
  go: Go
  params: URLSearchParams
}

/** Props every hub square gets. Render a <Square> (components/Square). */
export interface SquareProps {
  go: Go
  now: Date
}
