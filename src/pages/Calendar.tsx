import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarPlus, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { db, newId } from '../db'
import { EventEditor } from '../components/events'
import { TaskEditor, useLists } from '../components/tasks'
import { toast } from '../components/Toast'
import { Button, IconButton, PageHeader, Segmented } from '../components/ui'
import { APP_NAME } from '../config'
import { isRtl, LOCALE, msg, t } from '../i18n'
import { removeFeed } from '../lib/connect'
import { dayKeyOf, formatTime, fromKey, hijriDate, todayKey, weekStart } from '../lib/dates'
import { DEFAULT_FEEDS, type FeedPrefs } from '../lib/feeds'
import { haptic } from '../lib/haptics'
import { useNow, useOnline, useSetting } from '../lib/hooks'
import { setPref, usePref } from '../lib/prefs'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from '../lib/prayer'
import { useProfile } from '../lib/profile'
import { completeTask, reopenTask } from '../store'
import type { CalEvent, Task } from '../types'
import { canEdit, moveEvent, moveTask } from '../features/calendar/actions'
import { DayAgenda } from '../features/calendar/DayAgenda'
import {
  allowCalendarAccess,
  ensureGoogleRange,
  errorText,
  fetchGoogleStatus,
  syncGoogleIfDue,
  turnOnGoogle,
  useGooglePrefs,
  useGoogleStatus,
  type GooglePrefs,
} from '../features/calendar/gcal'
import { duplicateFeeds, hideDuplicates, isGoogleEvent } from '../features/calendar/gcalMap'
import { useMedia, useSwipe } from '../features/calendar/hooks'
import { MonthGrid } from '../features/calendar/MonthGrid'
import { daysFor, stepAnchor, type View } from '../features/calendar/nav'
import { durationMin, keepsDays, shortDay, spanDays, timingFromAbs, toMin, withTiming, type Timing } from '../features/calendar/time'
import { WeekGrid, type MoveKind } from '../features/calendar/WeekGrid'

const NO_EVENTS: CalEvent[] = []
const NO_TASKS: Task[] = []
const VIEWS: View[] = ['month', 'week', 'day']

const monthFmt = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' })
const longFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })
const mediumFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' })
const rangeFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' })
const rangeYearFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })

/** What came back from Google's "Allow calendar access" screen (`#/calendar?gcal=…`). In English (msg): shown with t(). */
const GCAL_RESULT: Record<string, string> = {
  denied: msg('Calendar access wasn’t allowed, so nothing changed.'),
  scopes: msg('{app} didn’t get calendar access. Try again and tick the calendar boxes on Google’s screen.'),
  account: msg('That’s a different Google account from your Gmail. Use the same account, or disconnect Gmail in Settings first.'),
  expired: msg('That took a while, so it timed out. Try Allow calendar access again.'),
  error: msg('Google sign-in didn’t work. Try again in a moment.'),
}

/** Previous and Next, for each view (a phone's week view shows three days). */
const STEP_LABEL: Record<View | '3 days', [string, string]> = {
  month: [msg('Previous month'), msg('Next month')],
  week: [msg('Previous week'), msg('Next week')],
  '3 days': [msg('Previous 3 days'), msg('Next 3 days')],
  day: [msg('Previous day'), msg('Next day')],
}
let handledResult = false

export function CalendarPage({ initialDay }: { initialDay?: string | null }) {
  const now = useNow()
  const today = todayKey(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  // A bad ?d= (e.g. 2026-02-30) would break the grid; fall back to today.
  const start = initialDay && dayKeyOf(initialDay) === initialDay ? initialDay : today
  const wide = useMedia('(min-width: 768px)')
  // Week until you pick another view; the choice is saved on this device.
  const [viewSetting, setViewSetting] = useSetting<{ view: View }>('calendar-view', { view: 'week' })
  const view = VIEWS.includes(viewSetting.view) ? viewSetting.view : 'week'
  const [anchor, setAnchor] = useState(start)
  const [editingEvent, setEditingEvent] = useState<CalEvent | null>(null)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [profile] = useProfile()
  const [prayerSettings] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const [g] = useGooglePrefs()
  const { status } = useGoogleStatus()
  const [feeds] = usePref<FeedPrefs>('feeds', DEFAULT_FEEDS)
  const online = useOnline()
  const raw = useLiveQuery(() => db.events.toArray(), []) ?? NO_EVENTS
  const tasks = useLiveQuery(() => db.tasks.where('done').equals(0).toArray(), []) ?? NO_TASKS
  const lists = useLists()
  const [optimistic, setOptimistic] = useState<Map<string, CalEvent>>(() => new Map())
  const dragging = useRef(false)
  const bodyRef = useRef<HTMLDivElement>(null)

  const islam = profile.faith === 'islam'
  const prayer = islam && hasLocation(prayerSettings) ? prayerSettings : null
  const weekStartsOn = useMemo(() => weekStart(), [])
  const days = useMemo(() => daysFor(view, anchor, wide, weekStartsOn), [view, anchor, wide, weekStartsOn])
  const first = days[0]
  const last = days[days.length - 1]

  // Google calendars that are also calendar links: show them once.
  const dups = useMemo(() => (g.on ? duplicateFeeds(feeds.list, g.calendars) : []), [g.on, g.calendars, feeds.list])
  const events = useMemo(() => {
    const shown = optimistic.size ? raw.map((e) => optimistic.get(e.id) ?? e) : raw
    return hideDuplicates(shown, new Set(dups.map((f) => f.id)))
  }, [raw, optimistic, dups])
  const pending = useMemo(() => new Set(optimistic.keys()), [optimistic])
  const ctx = useMemo(() => ({ access: status.access, prefs: g }), [status.access, g])
  const canMove = useCallback((ev: CalEvent) => canEdit(ev, ctx), [ctx])

  // Keep Google Calendar up to date, including any days outside the usual window.
  useEffect(() => {
    syncGoogleIfDue().catch(() => {})
  }, [])
  useEffect(() => {
    void ensureGoogleRange(first, last)
  }, [first, last])

  // Back from Google's "Allow calendar access" screen.
  useEffect(() => {
    const m = /[?&]gcal=([a-z]+)/.exec(location.hash)
    if (!m || handledResult) return
    handledResult = true
    history.replaceState(history.state, '', '#/calendar')
    const result = m[1]
    if (result === 'connected' || result === 'readonly') {
      void (async () => {
        try {
          await fetchGoogleStatus()
          await turnOnGoogle()
          haptic('success')
          toast(result === 'connected' ? t('Google Calendar is connected') : t('Google Calendar is connected (view only)'))
        } catch (e) {
          toast(errorText(e), { tone: 'error' })
        }
      })()
    } else toast(t(GCAL_RESULT[result] ?? GCAL_RESULT.error, { app: APP_NAME }), { tone: 'error', ms: 8000 })
  }, [])

  // The new days slide in from where the line goes on: the right in English, the left in Arabic.
  const slide = useCallback((dir: number) => {
    const el = bodyRef.current
    if (!el || !el.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.animate([{ transform: `translateX(${dir * (isRtl ? -28 : 28)}px)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' })
  }, [])

  const step = useCallback(
    (dir: 1 | -1) => {
      setAnchor((a) => stepAnchor(view, a, wide, dir))
      slide(dir)
    },
    [view, wide, slide],
  )

  const goToday = useCallback(() => {
    if (anchor !== today) slide(anchor < today ? 1 : -1)
    setAnchor(today)
  }, [anchor, today, slide])

  const pickView = useCallback(
    (v: View) => {
      haptic()
      void setViewSetting({ view: v })
    },
    [setViewSetting],
  )

  // Keyboard: ← → to move (mirrored right to left, where the days run that way), T for today, M / W / D for the view.
  const sheetOpen = !!editingEvent || !!editingTask
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (sheetOpen || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return
      const k = e.key.toLowerCase()
      if (k === 'arrowleft') step(isRtl ? 1 : -1)
      else if (k === 'arrowright') step(isRtl ? -1 : 1)
      else if (k === 't') goToday()
      else if (k === 'm') pickView('month')
      else if (k === 'w') pickView('week')
      else if (k === 'd') pickView('day')
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheetOpen, step, goToday, pickView])

  const swipe = useSwipe(step, () => dragging.current || sheetOpen)

  function newEvent(date: string, at?: string) {
    const ev: CalEvent = { id: newId(), title: '', date, color: 'teal', createdAt: 0, updatedAt: 0 }
    if (at) Object.assign(ev, timingFromAbs(date, toMin(at), toMin(at) + 60))
    haptic()
    setEditingEvent(ev)
  }

  async function onMoveEvent(ev: CalEvent, to: Timing, kind: MoveKind, dropped: Timing) {
    const after = withTiming(ev, to)
    // Dragged to another day but nothing else: say why it stayed.
    if (keepsDays(ev) && after.start === ev.start && durationMin(after) === durationMin(ev) && spanDays(after) === spanDays(ev)) {
      toast(ev.repeat === 'daily' ? t('This repeats every day, so it can’t move to another day.') : t('This repeats every weekday, so it can’t move to another day.'))
      return
    }
    const google = isGoogleEvent(ev)
    if (google && navigator.onLine) setOptimistic((m) => new Map(m).set(ev.id, after))
    await moveEvent(ev, after, moveMessage(dropped, kind, keepsDays(ev)))
    if (google)
      setOptimistic((m) => {
        const next = new Map(m)
        next.delete(ev.id)
        return next
      })
  }

  async function onMoveTask(task: Task, due: string, dueTime: string | undefined) {
    await moveTask(task, due, dueTime, dueTime ? t('{day}, {time}', { day: shortDay(due), time: formatTime(dueTime) }) : shortDay(due))
  }

  async function tickTask(task: Task) {
    if (task.done) return reopenTask(task)
    const { next, undo } = await completeTask(task)
    haptic('success')
    toast(next ? t('Done. Next one {day}', { day: shortDay(next) }) : t('Completed “{title}”', { title: task.title }), {
      undo,
    })
  }

  function openDay(day: string) {
    haptic()
    setAnchor(day)
    void setViewSetting({ view: 'day' })
  }

  let title: string
  if (view === 'month') title = monthFmt.format(fromKey(anchor))
  else if (view === 'day') title = (wide ? longFmt : mediumFmt).format(fromKey(anchor))
  else {
    const a = fromKey(first)
    const b = fromKey(last)
    const fmt = a.getFullYear() === now.getFullYear() && b.getFullYear() === now.getFullYear() ? rangeFmt : rangeYearFmt
    title = fmt.formatRange(a, b)
  }
  const showsToday = view === 'month' ? anchor === today : days.includes(today)
  const stepLabel = STEP_LABEL[view === 'week' && !wide ? '3 days' : view]
  const nowInfo = { key: today, time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` }
  const hint = status.configured && status.gmail && status.access === 'none' && !g.hideHint && online

  const grid = (cols: string[]) => (
    <WeekGrid
      days={cols}
      events={events}
      tasks={tasks}
      today={today}
      nowMin={nowMin}
      prayer={prayer}
      pending={pending}
      canMove={canMove}
      onOpenEvent={(ev) => setEditingEvent(ev)}
      onOpenTask={setEditingTask}
      onCompleteTask={(t) => void tickTask(t)}
      onNew={newEvent}
      onMoveEvent={(ev, to, kind, dropped) => void onMoveEvent(ev, to, kind, dropped)}
      onMoveTask={(t, due, time) => void onMoveTask(t, due, time)}
      onPickDay={view === 'week' ? openDay : undefined}
      onDragChange={(on) => (dragging.current = on)}
    />
  )

  const agenda = (showEvents: boolean) => (
    <DayAgenda
      day={anchor}
      events={events}
      tasks={tasks}
      lists={lists}
      now={anchor === today ? nowInfo : undefined}
      isToday={anchor === today}
      prayer={islam ? prayerSettings : null}
      hijri={islam}
      showEvents={showEvents}
      onOpenEvent={setEditingEvent}
      onOpenTask={setEditingTask}
    />
  )

  return (
    <div>
      <PageHeader
        subtitle={islam ? hijriDate(now) : longFmt.format(now)}
        action={
          <Button variant="primary" size="sm" onClick={() => newEvent(anchor, '09:00')}>
            <CalendarPlus size={15} /> {t('New event')}
          </Button>
        }
      />

      {hint && (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-blue-50 px-3 py-2 text-sm dark:bg-blue-500/10">
          <p className="min-w-0 flex-1 text-blue-900 dark:text-blue-100">{t('See your Google Calendar here too? It uses the Google account your Gmail is on.')}</p>
          <div className="flex gap-1">
            <Button size="sm" variant="primary" onClick={() => allowCalendarAccess().catch((e) => toast(errorText(e), { tone: 'error' }))}>
              {t('Allow calendar access')}
            </Button>
            <IconButton label={t('Not now')} onClick={() => void setPref<GooglePrefs>('gcal', { hideHint: true })}>
              <X size={16} />
            </IconButton>
          </div>
        </div>
      )}
      {dups.map((f) => (
        <div key={f.id} className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-amber-50 px-3 py-2 text-sm dark:bg-amber-500/10">
          <p className="min-w-0 flex-1 text-amber-900 dark:text-amber-100">
            {t('“{name}” is also in Google Calendar, so {app} shows it once. You can remove the calendar link.', { name: f.name, app: APP_NAME })}
          </p>
          <Button size="sm" variant="ghost" onClick={() => void removeFeed(f.id).then(() => toast(t('Calendar link removed')))}>
            {t('Remove link')}
          </Button>
        </div>
      ))}
      {g.on && g.lastError && (
        <p className="mb-3 flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400">
          <span className="min-w-0 flex-1">{t('Google Calendar: {error}', { error: g.lastError })}</span>
          {online && (
            <button type="button" className="font-medium underline" onClick={() => syncGoogleIfDue(true).catch(() => {})}>
              {t('Try again')}
            </button>
          )}
        </p>
      )}

      {/* Toolbar */}
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-2">
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold" aria-live="polite">
          {title}
        </h2>
        <div className="flex items-center gap-1">
          <Button size="sm" variant={showsToday ? 'ghost' : 'subtle'} onClick={goToday}>
            {t('Today')}
          </Button>
          <IconButton label={t(stepLabel[0])} onClick={() => step(-1)}>
            <ChevronLeft size={18} className="rtl:-scale-x-100" />
          </IconButton>
          <IconButton label={t(stepLabel[1])} onClick={() => step(1)}>
            <ChevronRight size={18} className="rtl:-scale-x-100" />
          </IconButton>
        </div>
        <div className="w-full md:w-auto [&>div]:flex [&>div]:w-full md:[&>div]:inline-flex [&>div>button]:flex-1">
          <Segmented
            value={view}
            onChange={pickView}
            // Week shows three days at a time on a phone, but it's still the week view.
            options={[
              { value: 'month', label: t('Month') },
              { value: 'week', label: t('Week') },
              { value: 'day', label: t('Day') },
            ]}
          />
        </div>
      </div>

      <div ref={bodyRef} {...swipe}>
        {view === 'month' && (
          <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
            <div className="card p-2 md:p-4">
              <MonthGrid
                days={days}
                month={anchor.slice(0, 7)}
                events={events}
                tasks={tasks}
                selected={anchor}
                today={today}
                onSelect={(d) => {
                  if (d.slice(0, 7) !== anchor.slice(0, 7)) slide(d < anchor ? -1 : 1)
                  setAnchor(d)
                }}
                onOpenDay={openDay}
              />
            </div>
            {agenda(true)}
          </div>
        )}
        {view === 'week' && grid(days)}
        {view === 'day' && (
          <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
            {grid(days)}
            {agenda(false)}
          </div>
        )}
      </div>
      {view !== 'month' && (
        <p className="mt-2 hidden text-center text-xs text-slate-400 md:block">{t('Drag to move, drag the bottom edge to change the end, click an empty slot to add.')}</p>
      )}
      {view !== 'month' && <p className="mt-2 text-center text-xs text-slate-400 md:hidden">{t('Press and hold to move. Tap an empty slot to add. Swipe for more days.')}</p>}

      <EventEditor event={editingEvent} onClose={() => setEditingEvent(null)} />
      <TaskEditor task={editingTask} onClose={() => setEditingTask(null)} />
    </div>
  )
}

/** "Moved to Tue 3 Mar, 10:00", "Now ends at 11:30", "Moved to Sat 20 Dec"; only the time when the days stay. */
function moveMessage(ev: Timing, kind: MoveKind, sameDays: boolean): string {
  if (!ev.start) return t('Moved to {day}', { day: shortDay(ev.date) })
  if (kind === 'resize') {
    const time = formatTime(ev.end ?? ev.start)
    return ev.endDate && ev.endDate > ev.date ? t('Now ends at {time} on {day}', { time, day: shortDay(ev.endDate) }) : t('Now ends at {time}', { time })
  }
  if (sameDays) return t('Moved to {time}', { time: formatTime(ev.start) })
  return t('Moved to {day}, {time}', { day: shortDay(ev.date), time: formatTime(ev.start) })
}
