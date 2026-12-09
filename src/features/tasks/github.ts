import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db } from '../../db'
import { parseGitHubRepo } from './logic'

/**
 * Latest activity for a project's GitHub link, from GitHub's public API (no sign-in, so
 * public repositories only). Kept on the device for an hour; any failure is quiet and the
 * last good numbers (if any) stay.
 */

export interface RepoActivity {
  fullName: string
  url: string
  /** ISO time of the last push */
  pushedAt: string
  /** Open issues and pull requests */
  openIssues: number
  stars: number
  archived: boolean
}

interface Cached {
  at: number
  /** null: not found (private or gone) */
  data: RepoActivity | null
}

const HOUR = 3_600_000
/** After a failed try, wait this long before the next one. */
const RETRY = 10 * 60_000

const keyFor = (owner: string, repo: string) => `gh:${owner.toLowerCase()}/${repo.toLowerCase()}`

async function fetchRepo(owner: string, repo: string): Promise<RepoActivity | null> {
  const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
    headers: { Accept: 'application/vnd.github+json' },
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`GitHub ${res.status}`)
  const j = (await res.json()) as { full_name?: string; html_url?: string; pushed_at?: string; open_issues_count?: number; stargazers_count?: number; archived?: boolean }
  return {
    fullName: j.full_name ?? `${owner}/${repo}`,
    url: j.html_url ?? `https://github.com/${owner}/${repo}`,
    pushedAt: j.pushed_at ?? '',
    openIssues: Number(j.open_issues_count) || 0,
    stars: Number(j.stargazers_count) || 0,
    archived: !!j.archived,
  }
}

const inFlight = new Set<string>()

/** Activity for a link if it's a GitHub repository; null otherwise, while loading, or when it can't be had. */
export function useRepoActivity(url: string): RepoActivity | null {
  const repo = parseGitHubRepo(url)
  const owner = repo?.owner ?? ''
  const name = repo?.repo ?? ''
  const key = repo ? keyFor(owner, name) : ''
  const cached = useLiveQuery(async () => (key ? (((await db.kv.get(key))?.value as Cached | undefined) ?? null) : null), [key])

  useEffect(() => {
    // undefined: still reading the cache
    if (!key || cached === undefined || inFlight.has(key) || !navigator.onLine) return
    if (cached && Date.now() - cached.at < HOUR) return
    inFlight.add(key)
    fetchRepo(owner, name)
      .then((data) => db.kv.put({ key, value: { at: Date.now(), data } satisfies Cached }))
      .catch(() => db.kv.put({ key, value: { at: Date.now() - HOUR + RETRY, data: cached?.data ?? null } satisfies Cached }))
      .catch(() => {})
      .finally(() => inFlight.delete(key))
  }, [key, owner, name, cached])

  return cached?.data ?? null
}
