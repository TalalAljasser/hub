import { Skeleton, cx } from '../../components/ui'
import { t } from '../../i18n'

/**
 * Grey placeholders shaped like a tab (its summary line and button, then a few rows) while
 * its data loads, instead of a blank page that then jumps into place.
 */
export function TabSkeleton({ rows = 3, header = true, grid = false, className }: { rows?: number; header?: boolean; grid?: boolean; className?: string }) {
  return (
    <div className={className} role="status" aria-busy="true" aria-label={t('Loading')}>
      {header && (
        <div className="mb-4 flex min-h-9 items-center justify-between gap-3">
          <Skeleton className="h-3.5 w-40 max-w-[50%]" />
          <Skeleton className="h-8 w-24 rounded-lg" />
        </div>
      )}
      <div className={cx('grid gap-3', grid && 'md:grid-cols-2')}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="card flex items-center gap-3 p-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className={i % 2 ? 'w-1/2' : 'w-2/3'} />
              <Skeleton className="h-2.5 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
