import { differenceInCalendarDays, format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock, Check, ListPlus, Loader2, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db } from '../../db'
import { toast } from '../../components/Toast'
import { Button } from '../../components/ui'
import { formatDateFns, t } from '../../i18n'
import { tx } from '../../i18n/react'
import { AI_CONFIGURED, aiJson, nowForAi } from '../../lib/ai'
import { formatTime, fromKey, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { displayName, type MailItem, type MailMessage } from '../../lib/mail'
import { addTask } from '../../store'
import { useAiPrefs, useAiState } from '../ai/status'
import { INSIGHT_KEY, isLong, mailKey, mentionsDeadline, parseInsight, plainText, pruneCache, sameTask, type Insight } from './triage'

type Store = Record<string, Insight>

/** "today", "tomorrow", "Fri 12 Dec" */
function dueWords(key: string): string {
  const days = differenceInCalendarDays(fromKey(key), new Date())
  return days === 0 ? t('today') : days === 1 ? t('tomorrow') : formatDateFns(fromKey(key), days < 300 ? 'EEE d MMM' : 'EEE d MMM yyyy')
}

async function readInsight(key: string): Promise<Insight | undefined> {
  return ((await db.kv.get(INSIGHT_KEY))?.value as Store | undefined)?.[key]
}

async function keepInsight(key: string, v: Insight): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const cur = ((await db.kv.get(INSIGHT_KEY))?.value as Store | undefined) ?? {}
    await db.kv.put({ key: INSIGHT_KEY, value: pruneCache({ ...cur, [key]: v }, new Set([key]), 200) })
  })
}

/**
 * On an open email: a one-line summary when it's long, and "found a deadline — add a
 * task?" when it mentions a due date. Only this one email is sent to Claude, and only then.
 */
export function EmailInsight({ item, msg }: { item: MailItem; msg: MailMessage | null }) {
  const [prefs] = useAiPrefs()
  const on = AI_CONFIGURED && prefs.mail
  const state = useAiState(on)
  const [insight, setInsight] = useState<Insight | null>(null)
  const [busy, setBusy] = useState(false)
  const key = mailKey(item)
  const text = msg ? plainText(msg) : ''
  const long = isLong(text)
  const worth = !!msg && (long || mentionsDeadline(item.subject, text))

  useEffect(() => {
    if (!msg || !on || !worth) return
    let alive = true
    void (async () => {
      const saved = await readInsight(key)
      if (saved) {
        if (alive) setInsight(saved)
        return
      }
      if (state !== 'ready') return
      setBusy(true)
      try {
        const sent = new Date(item.date)
        const email = [
          `From: ${displayName(item.from).slice(0, 100)} <${item.from.email.slice(0, 200)}>`,
          `Sent: ${Number.isNaN(sent.getTime()) ? 'unknown' : format(sent, 'EEE d MMM yyyy, HH:mm')}`,
          `Subject: ${(item.subject || '(none)').slice(0, 500)}`,
          '',
          text.slice(0, 12000),
        ].join('\n')
        const raw = await aiJson<unknown>({ feature: 'insight', data: { now: nowForAi(), summary: long, email } })
        const found = parseInsight(raw, todayKey(), Date.now())
        if (!long) found.summary = ''
        await keepInsight(key, found)
        if (alive) setInsight(found)
      } catch (e) {
        // A summary is a nice extra: say nothing if it can't be had, the email is still there.
        console.warn('Email summary:', e)
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [msg, on, worth, long, state, key, item, text])

  const d = insight?.deadline ?? null
  const added = useLiveQuery(async () => (d ? sameTask(d, await db.tasks.where('due').equals(d.date).toArray()) : false), [d?.date, d?.title])

  if (!on || !worth) return null
  if (busy && !insight)
    return (
      <p className="mb-3 flex items-center gap-2 text-xs text-slate-400" role="status">
        <Loader2 size={13} className="animate-spin" /> {t('Reading it for you…')}
      </p>
    )
  if (!insight || (!insight.summary && !d)) return null

  async function add() {
    if (!d) return
    const from = displayName(item.from)
    const task = await addTask({
      title: d.title,
      due: d.date,
      dueTime: d.time || undefined,
      priority: 0,
      notes: t('From an email from {name}: “{subject}”', { name: from, subject: item.subject || t('(no subject)') }),
    })
    haptic('success')
    toast(t('Added to Tasks.'), { tone: 'success', undo: () => db.tasks.delete(task.id) })
  }

  return (
    <div className="mb-3 space-y-2 rounded-xl bg-violet-50 px-3 py-2.5 text-sm text-violet-950 dark:bg-violet-500/10 dark:text-violet-100">
      {insight.summary && (
        <p className="flex gap-2">
          <Sparkles size={15} className="mt-0.5 shrink-0 text-violet-500" />
          <span>{insight.summary}</span>
        </p>
      )}
      {d && (
        <div className="flex flex-wrap items-center gap-2">
          <CalendarClock size={15} className="shrink-0 text-violet-500" />
          <span className="min-w-0 flex-1">
            {d.time
              ? tx('Found a deadline: {title}, {when} at {time}.', { title: <span className="font-medium">{d.title}</span> }, { when: dueWords(d.date), time: formatTime(d.time) })
              : tx('Found a deadline: {title}, {when}.', { title: <span className="font-medium">{d.title}</span> }, { when: dueWords(d.date) })}
          </span>
          {added ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <Check size={14} /> {t('In your tasks')}
            </span>
          ) : (
            <Button size="sm" variant="primary" onClick={() => void add()}>
              <ListPlus size={14} /> {t('Add a task')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
