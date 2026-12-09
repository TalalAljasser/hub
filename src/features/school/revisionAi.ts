import { t } from '../../i18n'
import { aiJson, clip, nowForAi } from '../../lib/ai'

/** Claude's topic breakdown for an exam, from a syllabus or notes the user pasted. */
export interface TopicBreakdown {
  topics: { title: string; sessions: number; why: string | null }[]
  tip: string | null
}

/** Asks Claude to split the notes into topics. Throws an Error with a message fit to show. */
export async function breakDownTopics(input: {
  notes: string
  exam: string
  course?: string
  date: string
  daysLeft: number
  sessionMinutes: number
  sessions: number
}): Promise<TopicBreakdown> {
  const res = await aiJson<TopicBreakdown>({
    feature: 'revision',
    data: {
      now: nowForAi(),
      exam: {
        exam: clip(input.exam, 300),
        course: input.course ? clip(input.course, 300) : null,
        date: input.date,
        daysLeft: input.daysLeft,
        sessionMinutes: input.sessionMinutes,
        suggestedSessions: input.sessions,
      },
      notes: clip(input.notes, 20_000),
    },
  })
  const topics = (res.topics ?? [])
    .map((x) => ({ title: String(x.title ?? '').trim().slice(0, 80), sessions: Math.max(1, Math.min(4, Math.round(Number(x.sessions) || 1))), why: x.why?.trim() || null }))
    .filter((x) => x.title)
    .slice(0, 30)
  if (!topics.length) throw new Error(t('Claude couldn’t find topics in that. Try pasting the syllabus or a list of lectures.'))
  return { topics, tip: res.tip?.trim() || null }
}
