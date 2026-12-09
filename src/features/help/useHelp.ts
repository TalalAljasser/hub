import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback } from 'react'
import { db, getOwnMany } from '../../db'
import { AI_CONFIGURED } from '../../lib/ai'
import { setPref, usePref } from '../../lib/prefs'
import { PUSH_URL } from '../../lib/push'
import { useServerAccess } from '../profile/serverAccess'
import { HINTS_PREF, exploreItems, hubHints, type ExploreItem, type ExploreScope, type HelpFacts, type HintPrefs, type HubHint } from './hints'

const NO_PREFS: HintPrefs = {}

/** Closes a tip for good (on every device). */
export function closeHint(id: string): Promise<void> {
  return setPref<HintPrefs>(HINTS_PREF, { [id]: true })
}

/** Brings a closed tip back (Undo). */
export function reopenHint(id: string): Promise<void> {
  return setPref<HintPrefs>(HINTS_PREF, { [id]: false })
}

/** One tip: whether to show it (false until loaded, so it never flashes) and how to close it. */
export function useHint(id: string): [open: boolean, close: () => void] {
  const [prefs, , loaded] = usePref<HintPrefs>(HINTS_PREF, NO_PREFS)
  const close = useCallback(() => void closeHint(id), [id])
  return [loaded && !prefs[id], close]
}

/** Everything the checklist and the hub tips look at, in one query; undefined while loading. */
export function useHelpFacts(): { facts: HelpFacts; prefs: HintPrefs } | undefined {
  return useLiveQuery(async () => {
    const [tasks, events, habits, goals, countdowns, journal, people, rows] = await Promise.all([
      db.tasks.count(),
      db.events.count(),
      db.habits.count(),
      db.goals.count(),
      db.countdowns.count(),
      db.journal.count(),
      db.people.count(),
      getOwnMany(db.prefs, [HINTS_PREF, 'money', 'feeds', 'gcal']),
    ])
    const [hints, money, feeds, gcal] = rows.map((r) => (r?.value ?? {}) as Record<string, unknown>)
    const budgets = (money.budgets ?? {}) as Record<string, number>
    const facts: HelpFacts = {
      tasks,
      events,
      habits,
      goals,
      countdowns,
      journal,
      people,
      budget: (budgets[''] ?? 0) > 0,
      calendar: (Array.isArray(feeds.list) && feeds.list.length > 0) || gcal.on === true,
    }
    return { facts, prefs: hints as HintPrefs }
  }, [])
}

/** Ask and calendar links need the Hub server, open to this account. */
export function useExploreScope(): ExploreScope {
  const access = useServerAccess()
  const server = !!PUSH_URL && access !== 'not-configured' && access !== 'owner-only' && access !== 'signed-out'
  return { ask: server && AI_CONFIGURED, calendar: server }
}

export interface HubHelp {
  /** The tips showing on the hub now, in order (at most two). */
  shown: HubHint[]
  items: ExploreItem[]
  prefs: HintPrefs
}

/** The hub's tips and the Explore checklist; undefined while loading. */
export function useHubHelp(): HubHelp | undefined {
  const data = useHelpFacts()
  const scope = useExploreScope()
  if (!data) return undefined
  const items = exploreItems(data.facts, data.prefs, scope)
  return { shown: hubHints(data.facts, data.prefs, items), items, prefs: data.prefs }
}
