import { toast } from '../../components/Toast'
import { finishClaim, takeClaim, type ClaimAnswer } from '../../lib/claim'
import { PUSH_URL, serverApi } from '../../lib/push'

/** Drops a sign-in this Hub can't claim (no device sign-in needed). */
async function drop(code: string): Promise<void> {
  if (!PUSH_URL) return
  await fetch(`${PUSH_URL}/oauth/drop`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
}

/**
 * At startup, before anything else talks to the Hub server: claims a sign-in the address brings
 * back (lib/claim.ts), then runs `start` on the page that says how it went. `waiting` shows something
 * meanwhile.
 */
export function startAfterSignIn(start: () => void, waiting: () => void): void {
  const found = takeClaim(location.hash)
  if (!found) return start()
  // Out of the address first, so a reload or Back never tries it again.
  history.replaceState(history.state, '', found.rest)
  waiting()
  void finishClaim(found.code, { claim: (code) => serverApi<ClaimAnswer>('/oauth/claim', 'POST', { code }), drop }).then(({ hash, message }) => {
    if (hash) history.replaceState(history.state, '', hash)
    start()
    if (message) toast(message, { tone: 'error', ms: 9000 })
  })
}
