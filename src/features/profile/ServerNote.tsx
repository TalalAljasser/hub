import { CloudCog, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card, cx } from '../../components/ui'
import { PUSH_URL } from '../../lib/push'
import { useServerAccess } from './serverAccess'
import { OWNER_ONLY_DETAIL, OWNER_ONLY_MESSAGE, SERVER_FEATURES } from './serverAccessLogic'

/**
 * The one calm explanation shown when this account can't use the Hub server yet,
 * instead of raw errors from each feature.
 */

/** A one-line note for inside a feature (renders nothing when the server is fine). */
export function ServerNote({ className }: { className?: string }) {
  const access = useServerAccess()
  if (access !== 'owner-only') return null
  return (
    <p className={cx('flex items-start gap-2 rounded-xl bg-slate-100 px-3 py-2.5 text-sm text-slate-600 dark:bg-slate-800/70 dark:text-slate-300', className)}>
      <Info size={16} className="mt-0.5 shrink-0 text-accent-500" />
      <span>{OWNER_ONLY_MESSAGE} Everything else works as normal.</span>
    </p>
  )
}

/** Settings: what the Hub server does and why it isn't available here. */
export function ServerUnavailableCard() {
  return (
    <Card title="Hub server" icon={<CloudCog size={16} className="text-slate-500" />}>
      <div className="space-y-3 text-sm">
        <p className="font-medium text-slate-700 dark:text-slate-200">{OWNER_ONLY_MESSAGE}</p>
        <p className="text-slate-500 dark:text-slate-400">{OWNER_ONLY_DETAIL}</p>
        <ul className="grid gap-x-4 gap-y-1 text-slate-500 sm:grid-cols-2 dark:text-slate-400">
          {SERVER_FEATURES.map((f) => (
            <li key={f} className="flex items-start gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-slate-400" />
              {f}
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-400">Nothing to do on your side: they’ll appear here once your account is added.</p>
      </div>
    </Card>
  )
}

/**
 * Shows its children only when this copy of Hub has a server and this account may use
 * it. Wrap one settings card per line: <ServerGated><SiriCard /></ServerGated>.
 */
export function ServerGated({ children }: { children: ReactNode }) {
  const access = useServerAccess()
  if (!PUSH_URL || access === 'owner-only' || access === 'not-configured') return null
  return <>{children}</>
}
