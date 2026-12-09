import type { ReactNode } from 'react'
import { PUSH_URL } from '../../lib/push'
import { useServerAccess } from './serverAccess'

/**
 * The Hub server is open to everyone signed in to sync, so there's no "not available on
 * this account" note any more. ServerNote and ServerUnavailableCard render nothing; they
 * stay until the places that show them are tidied up.
 */

export function ServerNote(props: { className?: string }) {
  void props
  return null
}

export function ServerUnavailableCard() {
  return null
}

/**
 * Shows its children only when this copy of Hub has a server. Wrap one settings card per
 * line: <ServerGated><SiriCard /></ServerGated>.
 */
export function ServerGated({ children }: { children: ReactNode }) {
  const access = useServerAccess()
  if (!PUSH_URL || access === 'not-configured') return null
  return <>{children}</>
}
