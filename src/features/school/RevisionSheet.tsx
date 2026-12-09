import { format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarCheck, Loader2, Minus, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Field, IconButton, Segmented, Sheet } from '../../components/ui'
import { db } from '../../db'
import { formatDateFns, formatNumber, msg, t, tn } from '../../i18n'
import { AI_CONFIGURED } from '../../lib/ai'
import { fromKey, timeToMinutes, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useNow, useOnline } from '../../lib/hooks'
import type { Course, Exam } from '../../types'
import { useSchoolPrefs } from './prefs'
import {
  PER_DAY,
  busyOn,
  daysUntil,
  minutesToTime,
  parseTopics,
  planRevision,
  revisionDays,
  revisionPrefix,
  sessionTitle,
  suggestedSessions,
  topicsText,
  type PlannedSession,
} from './revision'
import { breakDownTopics } from './revisionAi'
import { removeRevisionPlan, saveRevisionPlan } from './revisionStore'

const LENGTHS = [
  { value: '30', label: msg('30m') },
  { value: '45', label: msg('45m') },
  { value: '60', label: msg('1h') },
  { value: '90', label: msg('1½h') },
]

/** Plan revision sessions for an exam, adjust them, and save them as tasks. */
export function RevisionSheet({ exam, course, onClose }: { exam: Exam; course?: Course; onClose: () => void }) {
  const now = useNow(60_000)
  const today = todayKey(now)
  const online = useOnline()
  const [prefs, setPrefs] = useSchoolPrefs()
  const data = useLiveQuery(() => Promise.all([db.events.toArray(), db.exams.toArray(), db.tasks.where('done').equals(0).toArray()]), [])
  const existing = useLiveQuery(() => db.tasks.where('id').startsWith(revisionPrefix(exam.id)).toArray(), [exam.id])

  const days = revisionDays(today, exam.date)
  const [count, setCount] = useState<number | null>(null)
  const [topics, setTopics] = useState('')
  const [edited, setEdited] = useState<PlannedSession[] | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiNote, setAiNote] = useState('')
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  const topicList = useMemo(() => parseTopics(topics), [topics])
  const fallbackCount = topicList.length ? Math.min(days.length * PER_DAY, topicList.length + (topicList.length >= 3 ? 1 : 0)) : suggestedSessions(days.length)
  const sessions = count ?? fallbackCount
  const length = prefs.sessionMinutes
  const windowOk = timeToMinutes(prefs.studyUntil) - timeToMinutes(prefs.studyFrom) >= length

  // Re-planned every quarter of an hour at most, so the list doesn't jump about.
  const nowSlot = Math.floor((now.getHours() * 60 + now.getMinutes()) / 15) * 15
  const plan = useMemo(() => {
    if (!data) return null
    const [events, exams, tasks] = data
    return planRevision({
      today,
      nowMinutes: nowSlot,
      examDate: exam.date,
      sessions,
      length,
      from: prefs.studyFrom,
      until: prefs.studyUntil,
      busy: (day) => busyOn(day, { events, exams, tasks, skipPrefix: revisionPrefix(exam.id) }),
      topics: topicList,
    })
  }, [data, today, nowSlot, exam.date, exam.id, sessions, length, prefs.studyFrom, prefs.studyUntil, topicList])

  const list = edited ?? plan?.sessions ?? []
  const openOld = (existing ?? []).filter((t) => !t.done)
  const doneOld = (existing ?? []).filter((t) => t.done).length
  const replan = () => setEdited(null)
  const editAt = (i: number, patch: Partial<PlannedSession>) => {
    const next = list.map((s, j) => (j === i ? { ...s, ...patch } : s))
    setEdited(next)
  }

  async function askClaude() {
    if (!topics.trim() || aiBusy) return
    haptic()
    setAiBusy(true)
    setErr('')
    setAiNote('')
    try {
      const res = await breakDownTopics({
        notes: topics,
        exam: exam.title,
        course: course?.name,
        date: format(fromKey(exam.date), 'EEEE d MMMM yyyy'),
        daysLeft: daysUntil(exam.date, today),
        sessionMinutes: length,
        sessions: Math.max(sessions, suggestedSessions(days.length)),
      })
      setTopics(topicsText(res.topics))
      setCount(Math.min(days.length * PER_DAY, res.topics.reduce((n, t) => n + t.sessions, 0) + 1))
      setEdited(null)
      setAiNote(res.tip ? t('Claude’s suggestion, so check it over. Tip: {tip}', { tip: res.tip }) : t('Claude’s suggestion, so check it over before saving.'))
    } catch (e) {
      setErr(e instanceof Error ? e.message : t('Couldn’t ask Claude.'))
    } finally {
      setAiBusy(false)
    }
  }

  async function save() {
    if (!list.length || saving) return
    setSaving(true)
    try {
      const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
      await saveRevisionPlan(exam, course, sorted)
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : t('Couldn’t save the plan.'))
    } finally {
      setSaving(false)
    }
  }

  function addSession() {
    const last = list[list.length - 1]
    const date = last?.date ?? days[days.length - 1] ?? today
    const start = last ? minutesToTime(Math.min(timeToMinutes(last.end) + 15, 23 * 60 - length)) : prefs.studyFrom
    setEdited([...list, { date, start, end: minutesToTime(Math.min(timeToMinutes(start) + length, 23 * 60 + 59)), topic: '' }])
  }

  const header = `${exam.title}${course ? ` · ${course.name}` : ''} · ${formatDateFns(fromKey(exam.date), 'EEE d MMM')}`

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Plan revision')}
      footer={
        days.length ? (
          <>
            {openOld.length ? (
              <Button
                variant="danger"
                onClick={async () => {
                  await removeRevisionPlan(exam.id)
                  onClose()
                }}
              >
                <Trash2 size={16} /> {t('Remove plan')}
              </Button>
            ) : (
              <span />
            )}
            <Button variant="primary" onClick={() => void save()} disabled={!list.length || saving}>
              <CalendarCheck size={16} /> {tn(list.length, 'Save {n} session', 'Save {n} sessions')}
            </Button>
          </>
        ) : undefined
      }
    >
      <p className="text-sm text-slate-500 dark:text-slate-400">{header}</p>

      {!days.length ? (
        <p className="mt-4 rounded-xl bg-slate-50 px-3 py-3 text-sm dark:bg-slate-800/50">
          {exam.date === today ? t('It’s today, so there’s no time left to plan. Good luck!') : t('This exam has passed.')}
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {openOld.length > 0 && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
              {doneOld
                ? tn(openOld.length, 'You already have {n} session planned (and {done} done). Saving replaces the ones not done yet.', 'You already have {n} sessions planned (and {done} done). Saving replaces the ones not done yet.', { done: doneOld })
                : tn(openOld.length, 'You already have {n} session planned. Saving replaces the ones not done yet.', 'You already have {n} sessions planned. Saving replaces the ones not done yet.')}
            </p>
          )}

          <Field label={t('Topics (optional)')} hint={t('One per line. “Derivatives ×2” gives it two sessions. Or paste your syllabus and ask Claude to split it up.')}>
            <textarea
              className="field min-h-24"
              value={topics}
              onChange={(e) => {
                setTopics(e.target.value)
                setEdited(null)
                setAiNote('')
              }}
              placeholder={[t('Limits'), t('Derivatives ×2'), t('Integrals')].join('\n')}
            />
          </Field>
          {AI_CONFIGURED && (
            <div className="-mt-2 flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => void askClaude()} disabled={!topics.trim() || aiBusy || !online}>
                {aiBusy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {t('Plan with Claude')}
              </Button>
              {!online && <span className="text-xs text-slate-400 dark:text-slate-500">{t('You’re offline.')}</span>}
            </div>
          )}
          {aiNote && <p className="text-xs text-violet-700 dark:text-violet-300">{aiNote}</p>}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Sessions')}</span>
              <div className="flex items-center gap-2">
                <IconButton
                  label={t('Fewer sessions')}
                  className="border border-slate-200 dark:border-slate-700"
                  disabled={sessions <= 1}
                  onClick={() => {
                    haptic()
                    setCount(Math.max(1, sessions - 1))
                    replan()
                  }}
                >
                  <Minus size={16} />
                </IconButton>
                <span className="w-8 text-center text-lg font-semibold tabular-nums">{formatNumber(sessions)}</span>
                <IconButton
                  label={t('More sessions')}
                  className="border border-slate-200 dark:border-slate-700"
                  disabled={sessions >= days.length * PER_DAY}
                  onClick={() => {
                    haptic()
                    setCount(Math.min(days.length * PER_DAY, sessions + 1))
                    replan()
                  }}
                >
                  <Plus size={16} />
                </IconButton>
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  {tn(days.length, 'over {n} day', 'over {n} days')}
                </span>
              </div>
            </div>
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Each')}</span>
              <Segmented
                value={String(length)}
                onChange={(v) => {
                  void setPrefs({ sessionMinutes: Number(v) })
                  replan()
                }}
                options={(LENGTHS.some((l) => l.value === String(length)) ? LENGTHS : [...LENGTHS, { value: String(length), label: '' }]).map((l) => ({
                  value: l.value,
                  label: l.label ? t(l.label) : t('{m}m', { m: length }),
                }))}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t('Study from')}>
              <input
                type="time"
                className="field w-36"
                value={prefs.studyFrom}
                onChange={(e) => {
                  if (!e.target.value) return
                  void setPrefs({ studyFrom: e.target.value })
                  replan()
                }}
              />
            </Field>
            <Field label={t('Until')}>
              <input
                type="time"
                className="field w-36"
                value={prefs.studyUntil}
                onChange={(e) => {
                  if (!e.target.value) return
                  void setPrefs({ studyUntil: e.target.value })
                  replan()
                }}
              />
            </Field>
          </div>
          {!windowOk && <p className="text-sm text-rose-600 dark:text-rose-400">{t('Leave at least one session’s length between those times.')}</p>}

          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">{t('The plan')}</h3>
              {edited && (
                <button type="button" onClick={replan} className="text-xs font-medium text-accent-600 hover:underline dark:text-accent-400">
                  {t('Start again')}
                </button>
              )}
            </div>
            {!plan ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">{t('Looking at your calendar…')}</p>
            ) : (
              <>
                {plan.unplaced > 0 && !edited && (
                  <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
                    {tn(plan.unplaced, '{n} session didn’t fit around your calendar. Widen the hours or plan fewer.', '{n} sessions didn’t fit around your calendar. Widen the hours or plan fewer.')}
                  </p>
                )}
                {list.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{t('Nothing fits yet. Try other study hours.')}</p>
                ) : (
                  <ol className="space-y-2">
                    {list.map((s, i) => (
                      <li key={i} className="rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                          <input
                            type="date"
                            aria-label={t('Session {n} day', { n: i + 1 })}
                            className="field min-w-0 flex-1 px-2 py-1.5"
                            value={s.date}
                            min={today}
                            max={exam.date}
                            onChange={(e) => e.target.value && editAt(i, { date: e.target.value })}
                          />
                          <input
                            type="time"
                            aria-label={t('Session {n} start', { n: i + 1 })}
                            className="field w-32 shrink-0 px-2 py-1.5"
                            value={s.start}
                            onChange={(e) => {
                              const v = e.target.value
                              if (!v) return
                              const mins = timeToMinutes(s.end) - timeToMinutes(s.start)
                              editAt(i, { start: v, end: minutesToTime(Math.min(timeToMinutes(v) + mins, 23 * 60 + 59)) })
                            }}
                          />
                          <IconButton label={t('Remove session {n}', { n: i + 1 })} className="h-8 w-8 shrink-0" onClick={() => setEdited(list.filter((_, j) => j !== i))}>
                            <X size={15} />
                          </IconButton>
                        </div>
                        <input
                          className="field mt-2 px-2 py-1.5 text-sm"
                          aria-label={t('Session {n} topic', { n: i + 1 })}
                          value={s.topic}
                          onChange={(e) => editAt(i, { topic: e.target.value })}
                          placeholder={sessionTitle(exam, course, '')}
                        />
                      </li>
                    ))}
                  </ol>
                )}
                <Button size="sm" variant="ghost" className="mt-2 -ms-1" onClick={addSession}>
                  <Plus size={14} /> {t('Add a session')}
                </Button>
                <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                  {t('Saved as tasks in your “Revision” list, with a reminder at each start time. More of them land near the exam.')}
                </p>
              </>
            )}
          </section>
          {err && <p className="text-sm text-rose-600 dark:text-rose-400">{err}</p>}
        </div>
      )}
    </Sheet>
  )
}
