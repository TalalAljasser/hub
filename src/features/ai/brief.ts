import { cleanLinks, isLinkId, LINK_IDS, type LinkId } from './links'

/**
 * The morning brief: when it shows, how Claude's answer becomes lines and buttons, and
 * the copy kept on this device (one per day).
 */

/** Shown from 4am until noon. */
export function inMorning(now: Date): boolean {
  const h = now.getHours()
  return h >= 4 && h < 12
}

export type BriefAction = { label: string; kind: 'link'; link: LinkId } | { label: string; kind: 'plan' } | { label: string; kind: 'task'; taskId: string }

export interface StoredBrief {
  /** yyyy-MM-dd it was written for */
  date: string
  lines: string[]
  actions: BriefAction[]
  createdAt: number
  /** Closed for today */
  hidden?: boolean
}

export const BRIEF_KEY = 'ai-brief'

/** Action ids Claude can use: app sections plus "plan my day" and "open this task". */
export const BRIEF_ACTION_IDS = [...LINK_IDS, 'plan_day', 'open_task'] as const

export const BRIEF_SCHEMA = {
  type: 'object',
  properties: {
    lines: { type: 'array', items: { type: 'string' }, description: '3 to 5 short lines' },
    actions: {
      type: 'array',
      description: '1 to 3 suggested actions',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Button text, 2 to 4 words' },
          action: { type: 'string', enum: BRIEF_ACTION_IDS },
          task: { type: ['string', 'null'], description: 'The task ref (like t2) for open_task, else null' },
        },
        required: ['label', 'action', 'task'],
        additionalProperties: false,
      },
    },
  },
  required: ['lines', 'actions'],
  additionalProperties: false,
} as const

/** Claude's brief as clean lines (at most 5) and buttons (at most 3) the app can act on. */
export function parseBrief(raw: unknown, refs: Record<string, string>, allowed: readonly LinkId[]): { lines: string[]; actions: BriefAction[] } {
  const o = (raw ?? {}) as { lines?: unknown; actions?: unknown }
  const lines = (Array.isArray(o.lines) ? o.lines : [])
    .filter((l): l is string => typeof l === 'string')
    .map((l) => l.replace(/^[\s•\-*]+/, '').replace(/\s+/g, ' ').trim().slice(0, 240))
    .filter(Boolean)
    .slice(0, 5)
  const actions: BriefAction[] = []
  const seen = new Set<string>()
  for (const a of Array.isArray(o.actions) ? o.actions : []) {
    const { label, action, task } = (a ?? {}) as { label?: unknown; action?: unknown; task?: unknown }
    const text = typeof label === 'string' ? label.replace(/\s+/g, ' ').trim().slice(0, 32) : ''
    if (!text) continue
    let next: BriefAction | null = null
    if (action === 'plan_day') next = { label: text, kind: 'plan' }
    else if (action === 'open_task' && typeof task === 'string' && refs[task.trim()]) next = { label: text, kind: 'task', taskId: refs[task.trim()] }
    else if (isLinkId(action) && cleanLinks([action], allowed).length) next = { label: text, kind: 'link', link: action }
    if (!next) continue
    const id = next.kind === 'link' ? next.link : next.kind === 'task' ? next.taskId : 'plan'
    if (seen.has(id)) continue
    seen.add(id)
    actions.push(next)
    if (actions.length >= 3) break
  }
  return { lines, actions }
}

/** The saved brief, if it was written for today (it may have been hidden). */
export function briefFor(stored: StoredBrief | undefined | null, today: string): StoredBrief | null {
  return stored && stored.date === today && stored.lines.length > 0 ? stored : null
}
