import { CalendarClock, RefreshCw, Sparkles, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { db, setSetting } from '../../db'
import { TaskEditor } from '../../components/tasks'
import { toast } from '../../components/Toast'
import { Button, IconButton, cx } from '../../components/ui'
import { t } from '../../i18n'
import { AI_CONFIGURED, aiContext, aiJson, clip } from '../../lib/ai'
import { toKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useNow, useSetting, type Go } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { serverApi } from '../../lib/push'
import type { Task } from '../../types'
import { BRIEF_KEY, briefFor, inMorning, nextBriefAt, parseBrief, type BriefAction, type BriefUpload, type StoredBrief } from './brief'
import { gatherBrief } from './gather'
import { allowedLinks, linksForAi, openLink, type LinkId } from './links'
import { PlanDaySheet } from './PlanDay'
import { aiErrorText, useAiPrefs, useAiState } from './status'

const EMPTY: StoredBrief = { date: '', lines: [], actions: [], createdAt: 0 }

// One brief at a time, and after a failure don't try again on every render (wait a while).
let writing: Promise<void> | null = null
let lastTry = { date: '', at: 0 }

/** What a brief is written from: the day's snapshot and the sections its buttons may open. */
function briefData(text: string, allowed: LinkId[]) {
  return { today: clip(text, 20_000), links: linksForAi(allowed) }
}

async function writeBrief(now: Date, allowed: LinkId[], fromServer: boolean): Promise<void> {
  writing ??= (async () => {
    try {
      const today = toKey(now)
      lastTry = { date: today, at: Date.now() }
      // Already written and sent as a notification this morning: show that one, at no extra cost.
      const sent = fromServer ? await serverBrief(today, allowed) : null
      if (sent) {
        await setSetting(BRIEF_KEY, { date: today, ...sent, createdAt: Date.now() } satisfies StoredBrief)
        return
      }
      const data = await gatherBrief(now)
      if (!data.worth) return
      const raw = await aiJson<unknown>({ feature: 'brief', data: briefData(data.text, allowed) })
      const { lines, actions } = parseBrief(raw, data.refs.ids, allowed)
      if (!lines.length) return
      await setSetting(BRIEF_KEY, { date: today, lines, actions, createdAt: Date.now() } satisfies StoredBrief)
    } finally {
      writing = null
    }
  })()
  return writing
}

/* ---------- The brief as a notification ---------- */

const UPLOAD_KEY = 'hub-brief-upload'

function readUpload(): BriefUpload | null {
  try {
    return JSON.parse(localStorage.getItem(UPLOAD_KEY) ?? 'null') as BriefUpload | null
  } catch {
    return null
  }
}

function writeUpload(u: BriefUpload | null) {
  try {
    if (u) localStorage.setItem(UPLOAD_KEY, JSON.stringify(u))
    else localStorage.removeItem(UPLOAD_KEY)
  } catch {
    /* private mode */
  }
}

/** The brief the server wrote for today's notification, as lines and buttons, or null. */
async function serverBrief(today: string, allowed: LinkId[]): Promise<Pick<StoredBrief, 'lines' | 'actions'> | null> {
  try {
    const res = await serverApi<{ brief: { at: number; lines: unknown; actions: unknown } | null }>('/brief')
    const b = res.brief
    if (!b || toKey(new Date(b.at)) !== today) return null
    const u = readUpload()
    const brief = parseBrief(b, u && u.at === b.at ? u.refs : {}, allowed)
    return brief.lines.length ? brief : null
  } catch {
    return null
  }
}

/** A fresh snapshot is sent at most this often while the app is open. */
const RESEND = 30 * 60_000

/** Uploads go one after another, so turning it off mid-upload isn't lost. */
let pushing: Promise<void> = Promise.resolve()

function syncBriefPush(on: boolean, time: string, haveToday: boolean, allowed: LinkId[]): Promise<void> {
  pushing = pushing.then(() => sendBriefPush(on, time, haveToday, allowed))
  return pushing
}

/**
 * Sends the server a snapshot of the next brief's day and the chosen time, so the brief can
 * be written and sent as a notification then. Refreshed while the app is open; when it's
 * turned off, the server is told to send nothing.
 */
async function sendBriefPush(on: boolean, time: string, haveToday: boolean, allowed: LinkId[]): Promise<void> {
  if (!AI_CONFIGURED || !navigator.onLine) return
  try {
    const last = readUpload()
    if (!on) {
      if (last) {
        await serverApi('/brief', 'DELETE')
        writeUpload(null)
      }
      return
    }
    const at = nextBriefAt(new Date(), time, haveToday).getTime()
    if (last && last.at === at && Date.now() - last.sentAt < RESEND) return
    const data = await gatherBrief(new Date(at))
    if (!data.worth) await serverApi('/brief', 'DELETE')
    else await serverApi('/brief', 'PUT', { ...aiContext(), at, data: briefData(data.text, allowed) })
    writeUpload({ at, refs: data.worth ? data.refs.ids : {}, sentAt: Date.now() })
  } catch (e) {
    console.warn('Morning brief notification:', e)
  }
}

/** `on` is null until the settings have loaded. */
function useBriefPush(on: boolean | null, time: string, haveToday: boolean, allowed: LinkId[]) {
  const key = allowed.join()
  useEffect(() => {
    if (on === null) return
    const links = key ? (key.split(',') as LinkId[]) : []
    const run = () => void syncBriefPush(on, time, haveToday, links)
    run()
    // Also when off, so a turn-off made offline still reaches the server.
    const timer = setInterval(run, 5 * 60_000)
    addEventListener('online', run)
    return () => {
      clearInterval(timer)
      removeEventListener('online', run)
    }
  }, [on, time, haveToday, key])
}

/** Keeps the server's copy of the notification up to date. Runs all day, not only while the card shows. */
export function useBriefPushSync() {
  const today = toKey(useNow(60_000))
  const [prefs, , prefsLoaded] = useAiPrefs()
  const [{ faith, student, whoop }] = useProfile()
  const [stored, , loaded] = useSetting<StoredBrief>(BRIEF_KEY, EMPTY)
  useBriefPush(prefsLoaded && loaded ? AI_CONFIGURED && prefs.brief && !!prefs.briefPush : null, prefs.briefTime ?? '07:30', stored.date === today, allowedLinks({ faith, student, whoop }))
}

/**
 * The AI morning brief card on the hub: written by Claude from today's data once a day
 * (kept on this device), shown until noon. Renders nothing when there's no brief to show.
 * With the notification on, the server writes it at the chosen time instead, and the card
 * shows that one.
 */
export function MorningBriefCard({ go }: { go: Go }) {
  const now = useNow(60_000)
  const today = toKey(now)
  const [prefs] = useAiPrefs()
  const [profile] = useProfile()
  const on = AI_CONFIGURED && prefs.brief && inMorning(now)
  const state = useAiState(on)
  const [stored, , loaded] = useSetting<StoredBrief>(BRIEF_KEY, EMPTY)
  const brief = briefFor(stored, today)
  const [busy, setBusy] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const [task, setTask] = useState<Task | null>(null)
  const { faith, student, whoop } = profile

  const write = useCallback(
    async (manual: boolean) => {
      setBusy(true)
      try {
        // "Write it again" asks Claude; the server's copy is what's already showing.
        await writeBrief(new Date(), allowedLinks({ faith, student, whoop }), !manual && !!prefs.briefPush)
      } catch (e) {
        if (manual) toast(aiErrorText(e), { tone: 'error' })
        else console.warn('Morning brief:', e)
      } finally {
        setBusy(false)
      }
    },
    [faith, student, whoop, prefs.briefPush],
  )

  // Once a day: write it when the morning starts and there isn't one yet.
  const due = on && loaded && state === 'ready' && !brief && stored.date !== today && !(lastTry.date === today && now.getTime() - lastTry.at < 30 * 60_000)
  useEffect(() => {
    if (due && !writing) void write(false)
  }, [due, write])

  async function act(a: BriefAction) {
    haptic()
    if (a.kind === 'plan') setPlanOpen(true)
    else if (a.kind === 'link') openLink(go, a.link)
    else {
      const found = await db.tasks.get(a.taskId)
      if (found && !found.done) setTask(found)
      else toast(t('That task is already done or gone.'))
    }
  }

  const sheets = (
    <>
      <PlanDaySheet open={planOpen} onClose={() => setPlanOpen(false)} />
      <TaskEditor task={task} onClose={() => setTask(null)} />
    </>
  )

  if (!on || (stored.hidden && brief)) return sheets
  if (!brief) {
    // Only a "writing" state while Claude is on it; otherwise nothing takes up space.
    if (!busy || state !== 'ready') return sheets
    return (
      <section className="card flex items-center gap-2 p-4 text-sm text-slate-500 dark:text-slate-400" aria-label={t('Morning brief')} aria-busy="true">
        <Sparkles size={16} className="animate-pulse text-violet-500" /> {t('Writing your morning brief…')}
      </section>
    )
  }

  return (
    <>
      <section className="card p-4" aria-label={t('Morning brief')}>
        <header className="-mt-1 -me-2 mb-2 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <Sparkles size={16} className="text-violet-500" /> {t('Your morning')}
          </h2>
          <div className="flex items-center">
            {state === 'ready' && (
              <IconButton label={t('Write it again')} disabled={busy} onClick={() => void write(true)}>
                <RefreshCw size={16} className={cx(busy && 'animate-spin')} />
              </IconButton>
            )}
            <IconButton
              label={t('Hide until tomorrow')}
              onClick={() => {
                haptic()
                void setSetting(BRIEF_KEY, { ...brief, hidden: true })
              }}
            >
              <X size={17} />
            </IconButton>
          </div>
        </header>
        <ul className={cx('space-y-1.5 text-[15px] leading-snug transition', busy && 'opacity-50')}>
          {brief.lines.map((l, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" aria-hidden="true" />
              <span className="min-w-0">{l}</span>
            </li>
          ))}
        </ul>
        {brief.actions.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {brief.actions.map((a, i) => (
              <Button key={i} size="sm" variant={i === 0 ? 'primary' : 'subtle'} onClick={() => void act(a)}>
                {a.kind === 'plan' && <CalendarClock size={14} />}
                {a.label}
              </Button>
            ))}
          </div>
        )}
      </section>
      {sheets}
    </>
  )
}
