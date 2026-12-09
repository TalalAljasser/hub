import { APP_NAME } from '../config'
import { msg, t } from '../i18n'

/**
 * Back from a sign-in page (Whoop, Gmail, Outlook, Google Calendar, the bank). The Hub server
 * doesn't save what came back straight away: whoever approved on the provider's page needn't be
 * whoever started, since a sign-in link can be passed on. It sends the browser back here with a
 * one-time claim code instead, and this app claims it with its own device sign-in; the server
 * finishes the sign-in only when this device's user is the one who started it (server/src/users.ts).
 */

/** The server's answer to a claim: how it went, and the page that says so (a hash route). */
export interface ClaimAnswer {
  result: string
  hash?: string
}

/** What to say when there's no page to show the result on (msg() text: shown with t()). */
export const CLAIM_MESSAGES: Record<string, string> = {
  other: msg('That sign-in was started from another Hub account, so nothing was saved. To connect your own, start again from here.'),
  expired: msg('That sign-in took too long, so nothing was saved. Try connecting again.'),
  failed: msg('Couldn’t finish connecting. Try again.'),
}

/** The claim code in a hash route (#/mail?claim=…), and the route without it. */
export function takeClaim(hash: string): { code: string; rest: string } | null {
  const [path, query = ''] = hash.split('?')
  const params = new URLSearchParams(query)
  const code = params.get('claim')
  if (!code) return null
  params.delete('claim')
  const q = params.toString()
  return { code, rest: `${path || '#/'}${q ? `?${q}` : ''}` }
}

class TooSlow extends Error {}

/**
 * Claims the sign-in: the page to go to (a hash route), or what to say. A claim this Hub can't
 * make (not signed in here, offline, too slow) is dropped, so it can't be claimed anywhere else.
 */
export async function finishClaim(
  code: string,
  deps: { claim: (code: string) => Promise<ClaimAnswer>; drop: (code: string) => Promise<unknown> },
  ms = 20_000,
): Promise<{ hash?: string; message?: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const slow = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new TooSlow(t('The {app} server took too long.', { app: APP_NAME }))), ms)
    })
    const answer = await Promise.race([deps.claim(code), slow])
    if (typeof answer?.hash === 'string' && answer.hash.startsWith('#/')) return { hash: answer.hash }
    const result = typeof answer?.result === 'string' && Object.hasOwn(CLAIM_MESSAGES, answer.result) ? answer.result : 'failed'
    return { message: t(CLAIM_MESSAGES[result]) }
  } catch (e) {
    await deps.drop(code).catch(() => {})
    return { message: e instanceof Error && e.message ? t('Couldn’t finish connecting. {error}', { error: e.message }) : t(CLAIM_MESSAGES.failed) }
  } finally {
    clearTimeout(timer)
  }
}
