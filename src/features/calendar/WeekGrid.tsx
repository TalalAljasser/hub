import { Check } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { cx } from '../../components/ui'
import { isRtl, LOCALE, t } from '../../i18n'
import { asColor } from '../../lib/colors'
import { formatTime, fromKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { prayerTimesFor, type PrayerSettings } from '../../lib/prayer'
import type { CalEvent, Task } from '../../types'
import { BLOCK, SOLID } from './colors'
import { colAt, dropEnd, dropStart, held, tapSlot, type Geom } from './drag'
import { occurrences, segmentsOn, type Segment } from './expand'
import { layoutColumns, layoutRows } from './layout'
import { DAY_MIN, daysBetween, durationMin, hhmm, moveOccurrence, occurrenceOn, shiftAllDay, shiftKey, spanDays, timeLabel, timingFromAbs, toMin, type Timing } from './time'

/**
 * The week (or 3-day, or 1-day) grid: hours down the side, a column per day. Drag an
 * event or a timed task to move it (mouse: just drag; touch: press and hold, then drag),
 * drag an event's bottom edge to change when it ends, tap an empty slot to add one.
 * Columns run along the line: left to right in English, right to left in Arabic (blocks
 * are placed with inset-inline-start, and drag.ts reads columns the same way).
 */

const HOUR = 48
const PX = HOUR / 60
const LONG_PRESS = 380
const TASK_LEN = 30
const BAR = 22

const weekdayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short' })
const hourFmt = new Intl.DateTimeFormat(LOCALE, { hour: 'numeric' })
const dayNumFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric' })
const longFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })

export type MoveKind = 'move' | 'resize'

export interface WeekGridProps {
  days: string[]
  events: CalEvent[]
  tasks: Task[]
  today: string
  /** Minutes since midnight now (for the red line). */
  nowMin: number
  /** Prayer times as thin markers (when Faith is on and a location is set). */
  prayer: PrayerSettings | null
  /** Events being saved in Google right now. */
  pending: Set<string>
  canMove: (ev: CalEvent) => boolean
  onOpenEvent: (ev: CalEvent, occDate: string) => void
  onOpenTask: (t: Task) => void
  onCompleteTask: (t: Task) => void
  /** A tap on an empty slot (`start` missing: the all-day row). */
  onNew: (date: string, start?: string) => void
  /** `to` is what to save; `dropped` is where the dragged occurrence itself landed. */
  onMoveEvent: (ev: CalEvent, to: Timing, kind: MoveKind, dropped: Timing) => void
  onMoveTask: (t: Task, due: string, dueTime: string | undefined) => void
  onPickDay?: (day: string) => void
  /** Told when a drag starts and ends, so a swipe doesn't also change the week. */
  onDragChange?: (dragging: boolean) => void
}

interface Drag {
  mode: 'move' | 'resize' | 'shift'
  key: string
  ev?: CalEvent
  occDate?: string
  task?: Task
  color: string
  title: string
  el: HTMLElement
  pointerId: number
  touch: boolean
  x0: number
  y0: number
  /** How far the grid was scrolled when pressed */
  scroll0: number
  active: boolean
  timer?: number
  /** Range minutes (from midnight of the first column) */
  startAbs: number
  endAbs: number
  /** Pointer minus start, when grabbed */
  grab: number
  grabCol: number
}

interface Preview {
  key: string
  mode: Drag['mode']
  start: number
  end: number
  shift: number
  color: string
  title: string
  /** Moving along the all-day row: the column it was picked up in */
  grabCol: number
}

interface TimedItem {
  key: string
  day: string
  start: number
  end: number
  seg?: Segment
  task?: Task
}

export function WeekGrid(props: WeekGridProps) {
  const { days, events, tasks, today, nowMin, prayer, pending, canMove } = props
  const n = days.length
  const first = days[0]
  const last = days[n - 1]
  const scrollRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const allDayRef = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const lastPt = useRef({ x: 0, y: 0 })
  const justDragged = useRef(false)
  const [preview, setPreview] = useState<Preview | null>(null)

  const occs = useMemo(() => occurrences(events, first, last), [events, first, last])
  const segsByDay = useMemo(() => new Map(days.map((d) => [d, segmentsOn(occs, d)])), [occs, days])

  // Timed events and tasks, placed side by side where they overlap.
  const timed = useMemo(() => {
    const out: { item: TimedItem; col: number; cols: number; c: number }[] = []
    days.forEach((day, c) => {
      const items: TimedItem[] = []
      for (const seg of segsByDay.get(day) ?? []) if (!seg.allDay) items.push({ key: `${seg.occ.key}|${day}`, day, start: seg.start, end: seg.end, seg })
      for (const t of tasks) {
        if (t.due !== day || !t.dueTime) continue
        const s = toMin(t.dueTime)
        items.push({ key: `task|${t.id}`, day, start: s, end: Math.min(s + TASK_LEN, DAY_MIN), task: t })
      }
      const placed = layoutColumns(items.map((i) => ({ id: i.key, start: i.start, end: i.end })), 20 / PX)
      for (const item of items) {
        const p = placed.get(item.key) ?? { col: 0, cols: 1 }
        out.push({ item, col: p.col, cols: p.cols, c })
      }
    })
    return out
  }, [days, segsByDay, tasks])

  // All-day events as bars across the days they cover.
  const bars = useMemo(() => {
    const list = occs
      .filter((o) => !o.ev.start)
      .map((o) => {
        const lastCol = daysBetween(first, shiftKey(o.date, spanDays(o.ev)))
        const from = Math.max(0, daysBetween(first, o.date))
        const to = Math.min(n - 1, lastCol)
        return { id: o.key, from, to, occ: o, clipLeft: daysBetween(first, o.date) < 0, clipRight: lastCol > n - 1 }
      })
      .filter((b) => b.from <= b.to)
    const rows = layoutRows(list)
    return list.map((b) => ({ ...b, row: rows.get(b.id) ?? 0 }))
  }, [occs, first, n])
  const barRows = bars.reduce((m, b) => Math.max(m, b.row + 1), 0)
  const untimed = useMemo(() => days.map((d) => tasks.filter((t) => t.due === d && !t.dueTime)), [days, tasks])

  const prayers = useMemo(() => {
    if (!prayer) return null
    return days.map((d) =>
      (prayerTimesFor(prayer, fromKey(d)) ?? [])
        .filter((p) => p.isPrayer)
        .map((p) => ({ key: p.key, name: p.name, min: p.time.getHours() * 60 + p.time.getMinutes(), label: formatTime(hhmm(p.time.getHours() * 60 + p.time.getMinutes())) })),
    )
  }, [prayer, days])

  // Start scrolled to around now (today) or the morning.
  const todayCol = days.indexOf(today)
  const nowRef = useRef(nowMin)
  useLayoutEffect(() => {
    nowRef.current = nowMin
  })
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const target = todayCol >= 0 ? nowRef.current - 90 : 7 * 60 + 30
    el.scrollTop = Math.max(0, target * PX)
  }, [first, n, todayCol])

  // While dragging on a touch screen, the page mustn't scroll under your finger.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const stop = (e: TouchEvent) => {
      if (drag.current?.active) e.preventDefault()
    }
    el.addEventListener('touchmove', stop, { passive: false })
    return () => el.removeEventListener('touchmove', stop)
  }, [])

  // Stop the edge scrolling if the grid goes away mid-drag.
  const raf = useRef(0)
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  function geom(): Geom {
    const r = bodyRef.current!.getBoundingClientRect()
    return { left: r.left, top: r.top, colWidth: r.width / n, cols: n, pxPerMin: PX, rtl: isRtl }
  }

  function allDayGeom(): Geom {
    const r = allDayRef.current!.getBoundingClientRect()
    return { left: r.left, top: r.top, colWidth: r.width / n, cols: n, pxPerMin: PX, rtl: isRtl }
  }

  function compute(d: Drag, x: number, y: number): Preview {
    const base = { key: d.key, mode: d.mode, color: d.color, title: d.title, start: d.startAbs, end: d.endAbs, shift: 0, grabCol: d.grabCol }
    // Pressed and not moved: nothing snaps, so letting go changes nothing.
    if (held(d, x, y, scrollRef.current?.scrollTop ?? 0)) return base
    if (d.mode === 'shift') return { ...base, shift: colAt(allDayGeom(), x) - d.grabCol }
    const g = geom()
    if (d.mode === 'resize') return { ...base, end: dropEnd(g, x, y, d.startAbs) }
    const start = dropStart(g, x, y, d.grab)
    return { ...base, start, end: start + (d.endAbs - d.startAbs) }
  }

  function begin(e: PointerEvent<HTMLElement>, d: Omit<Drag, 'el' | 'pointerId' | 'touch' | 'x0' | 'y0' | 'scroll0' | 'active' | 'grab' | 'grabCol'>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.stopPropagation()
    cancel()
    const el = e.currentTarget
    const touch = e.pointerType !== 'mouse'
    const grab = d.mode === 'shift' ? 0 : (() => {
      const g = geom()
      const col = colAt(g, e.clientX)
      return col * DAY_MIN + Math.min(Math.max((e.clientY - g.top) / PX, 0), DAY_MIN) - d.startAbs
    })()
    const next: Drag = { ...d, el, pointerId: e.pointerId, touch, x0: e.clientX, y0: e.clientY, scroll0: scrollRef.current?.scrollTop ?? 0, active: false, grab, grabCol: d.mode === 'shift' ? colAt(allDayGeom(), e.clientX) : 0 }
    drag.current = next
    lastPt.current = { x: e.clientX, y: e.clientY }
    if (!touch) el.setPointerCapture?.(e.pointerId)
    else next.timer = window.setTimeout(() => activate(next), LONG_PRESS)
  }

  function activate(d: Drag) {
    if (drag.current !== d) return
    d.active = true
    props.onDragChange?.(true)
    try {
      d.el.setPointerCapture?.(d.pointerId)
    } catch {
      /* the pointer already went */
    }
    haptic()
    setPreview(compute(d, lastPt.current.x, lastPt.current.y))
    raf.current = requestAnimationFrame(edgeScroll)
  }

  /** Scrolls the grid while a drag is held near its top or bottom edge. */
  function edgeScroll() {
    const d = drag.current
    const el = scrollRef.current
    if (!d?.active || !el) return
    if (d.mode !== 'shift') {
      const r = el.getBoundingClientRect()
      const { x, y } = lastPt.current
      // Not until the pointer has moved: holding a block near an edge mustn't carry it off.
      const dy = held(d, x, y, el.scrollTop) ? 0 : y < r.top + 70 ? -8 : y > r.bottom - 36 ? 8 : 0
      const before = el.scrollTop
      if (dy) el.scrollTop += dy
      if (el.scrollTop !== before) setPreview(compute(d, x, y))
    }
    raf.current = requestAnimationFrame(edgeScroll)
  }

  function move(e: PointerEvent<HTMLElement>) {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    lastPt.current = { x: e.clientX, y: e.clientY }
    const dist = Math.hypot(e.clientX - d.x0, e.clientY - d.y0)
    if (!d.active) {
      // Touch: moving before the long press is a scroll. Mouse: a few pixels starts the drag.
      if (d.touch) {
        if (dist > 10) cancel()
        return
      }
      if (dist < 5) return
      activate(d)
      return
    }
    setPreview(compute(d, e.clientX, e.clientY))
  }

  function cancel(stillDragging = false) {
    const d = drag.current
    if (d?.timer) clearTimeout(d.timer)
    cancelAnimationFrame(raf.current)
    drag.current = null
    if (d?.active && !stillDragging) props.onDragChange?.(false)
    setPreview(null)
  }

  function up(e: PointerEvent<HTMLElement>) {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    const p = d.active ? compute(d, e.clientX, e.clientY) : null
    cancel(!!p)
    if (!p) return
    // The click that follows a drag isn't a tap, and its touchend (still to come) isn't a swipe.
    justDragged.current = true
    setTimeout(() => {
      justDragged.current = false
      if (!drag.current?.active) props.onDragChange?.(false)
    }, 120)
    commit(d, p)
  }

  function commit(d: Drag, p: Preview) {
    if (d.mode === 'shift') {
      if (!p.shift) return
      if (d.task?.due) props.onMoveTask(d.task, shiftKey(d.task.due, p.shift), undefined)
      else if (d.ev && d.occDate) {
        props.onMoveEvent(d.ev, shiftAllDay(d.ev, p.shift, d.occDate), 'move', { date: shiftKey(d.occDate, p.shift) })
      }
      return
    }
    if (p.start === d.startAbs && p.end === d.endAbs) return
    const t = timingFromAbs(first, p.start, p.end)
    if (d.task) props.onMoveTask(d.task, t.date, t.start)
    else if (d.ev && d.occDate) props.onMoveEvent(d.ev, moveOccurrence(d.ev, d.occDate, t), d.mode === 'resize' ? 'resize' : 'move', t)
  }

  const handlers = { onPointerMove: move, onPointerUp: up, onPointerCancel: () => cancel(), onContextMenu: (e: { preventDefault(): void }) => e.preventDefault() }

  function tapBody(e: MouseEvent<HTMLDivElement>) {
    if (justDragged.current || e.target !== e.currentTarget) return
    const s = tapSlot(geom(), e.clientX, e.clientY)
    props.onNew(days[s.col], hhmm(s.min))
  }

  function tapAllDay(e: MouseEvent<HTMLDivElement>) {
    if (justDragged.current || e.target !== e.currentTarget) return
    props.onNew(days[colAt(allDayGeom(), e.clientX)])
  }

  const colPct = 100 / n
  const ghost = preview && preview.mode !== 'shift' ? ghostPieces(preview, n) : []

  return (
    <div className="card overflow-hidden">
      <div ref={scrollRef} className="relative h-[calc(100dvh-17rem)] min-h-[22rem] overflow-y-auto overscroll-contain md:h-[36rem]">
        {/* Day names and the all-day row stay at the top. */}
        <div className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex">
            <div className="w-11 shrink-0" />
            <div className="grid flex-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
              {days.map((d) => {
                const date = fromKey(d)
                const isToday = d === today
                // In the day view there's no day to open, so it isn't a button.
                const Head = props.onPickDay ? 'button' : 'div'
                return (
                  <Head
                    key={d}
                    {...(props.onPickDay && { type: 'button' as const, onClick: () => props.onPickDay?.(d), 'aria-label': longFmt.format(date) })}
                    className={cx('flex flex-col items-center py-1.5 text-xs', props.onPickDay && 'transition hover:bg-slate-50 dark:hover:bg-slate-800/60')}
                  >
                    <span className={cx('font-medium', isToday ? 'text-accent-600 dark:text-accent-400' : 'text-slate-500 dark:text-slate-400')}>{weekdayFmt.format(date)}</span>
                    <span
                      className={cx(
                        'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
                        isToday ? 'bg-accent-600 text-white' : 'text-slate-800 dark:text-slate-100',
                      )}
                    >
                      {dayNumFmt.format(date)}
                    </span>
                  </Head>
                )
              })}
            </div>
          </div>
          <div className="flex border-t border-slate-100 dark:border-slate-800">
            <div className="flex w-11 shrink-0 items-start justify-end pt-1 pe-1.5 text-end text-xs leading-tight text-slate-400">{t('All day')}</div>
            <div className="min-w-0 flex-1">
              <div
                ref={allDayRef}
                onClick={tapAllDay}
                className="relative cursor-pointer"
                style={{ height: Math.max(barRows, 1) * BAR + 4 }}
                aria-label={t('All-day events')}
              >
                {bars.map((b) => {
                  const ev = b.occ.ev
                  const c = asColor(ev.color)
                  const movable = canMove(ev)
                  const key = `${b.occ.key}|bar`
                  const dragged = preview?.key === key
                  return (
                    <div
                      key={key}
                      role="button"
                      tabIndex={0}
                      title={ev.title}
                      onPointerDown={movable ? (e) => begin(e, { mode: 'shift', key, ev, occDate: b.occ.date, color: c, title: ev.title, startAbs: 0, endAbs: 0 }) : undefined}
                      {...handlers}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (!justDragged.current) props.onOpenEvent(ev, b.occ.date)
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && props.onOpenEvent(ev, b.occ.date)}
                      className={cx(
                        'absolute truncate rounded-md px-1.5 text-xs leading-5 font-medium shadow-sm select-none [-webkit-touch-callout:none]',
                        SOLID[c],
                        b.clipLeft && 'rounded-s-none',
                        b.clipRight && 'rounded-e-none',
                        pending.has(ev.id) && 'animate-pulse',
                        dragged && 'opacity-40',
                        movable ? 'cursor-grab' : 'cursor-pointer',
                      )}
                      style={{ insetInlineStart: `calc(${b.from * colPct}% + 2px)`, width: `calc(${(b.to - b.from + 1) * colPct}% - 4px)`, top: b.row * BAR + 2, height: BAR - 2 }}
                    >
                      {ev.title}
                    </div>
                  )
                })}
                {preview?.mode === 'shift' && preview.key.endsWith('|bar') && (() => {
                  const bar = bars.find((b) => `${b.occ.key}|bar` === preview.key)
                  if (!bar) return null
                  const from = Math.max(0, bar.from + preview.shift)
                  const to = Math.min(n - 1, bar.to + preview.shift)
                  if (from > to) return null
                  return (
                    <div
                      className={cx('pointer-events-none absolute truncate rounded-md px-1.5 text-xs leading-5 font-medium shadow-lg ring-2 ring-white dark:ring-slate-900', SOLID[asColor(preview.color)])}
                      style={{ insetInlineStart: `calc(${from * colPct}% + 2px)`, width: `calc(${(to - from + 1) * colPct}% - 4px)`, top: bar.row * BAR + 2, height: BAR - 2 }}
                    >
                      {preview.title}
                    </div>
                  )
                })()}
                {preview?.mode === 'shift' && preview.key.endsWith('|chip') && preview.grabCol + preview.shift >= 0 && preview.grabCol + preview.shift < n && (
                  <div
                    className="pointer-events-none absolute inset-y-0 rounded-md bg-accent-500/15 ring-2 ring-accent-500/60"
                    style={{ insetInlineStart: `${(preview.grabCol + preview.shift) * colPct}%`, width: `${colPct}%` }}
                  />
                )}
              </div>
              {/* The day view shows them all, scrolling if there are many. */}
              {untimed.some((l) => l.length > 0) && (
                <div className={cx('grid gap-px pb-1', !props.onPickDay && 'max-h-28 overflow-y-auto')} style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
                  {untimed.map((list, c) => (
                    <div key={days[c]} className="flex min-w-0 flex-col gap-0.5 px-0.5">
                      {(props.onPickDay ? list.slice(0, 2) : list).map((t) => {
                        const key = `task|${t.id}|chip`
                        return (
                          <div
                            key={t.id}
                            role="button"
                            tabIndex={0}
                            aria-label={t.title}
                            onPointerDown={(e) => begin(e, { mode: 'shift', key, task: t, color: 'slate', title: t.title, startAbs: 0, endAbs: 0 })}
                            {...handlers}
                            onClick={() => !justDragged.current && props.onOpenTask(t)}
                            // Enter on the tick inside is the tick's own.
                            onKeyDown={(e) => e.target === e.currentTarget && e.key === 'Enter' && props.onOpenTask(t)}
                            className={cx(
                              'flex min-w-0 cursor-grab items-center gap-1 rounded-md border border-dashed border-slate-300 bg-white px-1 text-xs leading-5 select-none [-webkit-touch-callout:none] dark:border-slate-600 dark:bg-slate-900',
                              preview?.key === key && 'opacity-40',
                            )}
                          >
                            <TaskTick task={t} onDone={props.onCompleteTask} />
                            <span className="truncate">{t.title}</span>
                          </div>
                        )
                      })}
                      {props.onPickDay && list.length > 2 && (
                        <button type="button" onClick={() => props.onPickDay?.(days[c])} className="text-start text-xs text-slate-500 hover:underline dark:text-slate-400">
                          {t('+{count} more', { count: list.length - 2 })}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex">
          {/* Hours */}
          <div className="relative w-11 shrink-0" style={{ height: 24 * HOUR }} aria-hidden="true">
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <span key={h} className="absolute end-1.5 -translate-y-1/2 text-xs text-slate-400 tabular-nums" style={{ top: h * HOUR }}>
                {hourFmt.format(new Date(2000, 0, 1, h))}
              </span>
            ))}
          </div>

          <div ref={bodyRef} className="relative flex-1 cursor-pointer" style={{ height: 24 * HOUR }} onClick={tapBody}>
            {/* Hour lines, day columns, today */}
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-slate-100 dark:border-slate-800/80" style={{ top: h * HOUR }} />
            ))}
            {days.map((d, c) => (
              <div
                key={d}
                className={cx('pointer-events-none absolute inset-y-0 border-s border-slate-100 dark:border-slate-800/80', d === today && 'bg-accent-500/[0.04] dark:bg-accent-400/[0.05]')}
                style={{ insetInlineStart: `${c * colPct}%`, width: `${colPct}%` }}
              />
            ))}

            {/* Prayer times */}
            {prayers?.map((list, c) =>
              list.map((p) => (
                <div
                  key={`${days[c]}-${p.key}`}
                  className="pointer-events-none absolute z-[5] border-t border-dashed border-emerald-500/70 dark:border-emerald-400/60"
                  style={{ top: p.min * PX, insetInlineStart: `${c * colPct}%`, width: `${colPct}%` }}
                  title={`${p.name} ${p.label}`}
                >
                  <span className="absolute end-1 -top-3 text-xs leading-3 font-medium text-emerald-700 dark:text-emerald-300">{p.name}</span>
                </div>
              )),
            )}

            {/* Now */}
            {todayCol >= 0 && (
              <div className="pointer-events-none absolute z-20 border-t-2 border-rose-500" style={{ top: nowMin * PX, insetInlineStart: `${todayCol * colPct}%`, width: `${colPct}%` }}>
                <span className="absolute -start-[5px] -top-[5px] h-2 w-2 rounded-full bg-rose-500" />
              </div>
            )}

            {/* Events and timed tasks */}
            {timed.map(({ item, col, cols, c }) => {
              const start = `calc(${(c + col / cols) * colPct}% + 2px)`
              const width = `calc(${colPct / cols}% - 4px)`
              const top = item.start * PX
              const height = Math.max((item.end - item.start) * PX - 2, 18)
              const dragged = preview?.key === item.key
              if (item.task) {
                const task = item.task
                const s = toMin(task.dueTime!)
                const startAbs = daysBetween(first, item.day) * DAY_MIN + s
                return (
                  <div
                    key={item.key}
                    role="button"
                    tabIndex={0}
                    title={task.title}
                    onPointerDown={(e) => begin(e, { mode: 'move', key: item.key, task, color: 'slate', title: task.title, startAbs, endAbs: startAbs + TASK_LEN })}
                    {...handlers}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (!justDragged.current) props.onOpenTask(task)
                    }}
                    onKeyDown={(e) => e.target === e.currentTarget && e.key === 'Enter' && props.onOpenTask(task)}
                    className={cx(
                      'absolute z-10 flex cursor-grab items-start gap-1 overflow-hidden rounded-md border border-dashed border-slate-400 bg-white/95 px-1 py-0.5 text-xs leading-tight text-slate-700 shadow-sm select-none [-webkit-touch-callout:none] dark:border-slate-500 dark:bg-slate-900/95 dark:text-slate-200',
                      dragged && 'opacity-40',
                    )}
                    style={{ insetInlineStart: start, width, top, height }}
                  >
                    <TaskTick task={task} onDone={props.onCompleteTask} />
                    <span className="min-w-0 truncate font-medium">{task.title}</span>
                  </div>
                )
              }
              const seg = item.seg!
              const ev = seg.occ.ev
              const color = asColor(ev.color)
              const movable = canMove(ev)
              const startAbs = daysBetween(first, seg.occ.date) * DAY_MIN + toMin(ev.start!)
              const endAbs = startAbs + durationMin(ev)
              const d = { key: item.key, ev, occDate: seg.occ.date, color, title: ev.title, startAbs, endAbs }
              const past = item.day < today || (item.day === today && seg.end <= nowMin)
              return (
                <div
                  key={item.key}
                  role="button"
                  tabIndex={0}
                  title={`${ev.title} · ${timeLabel(occurrenceOn(ev, seg.occ.date))}`}
                  onPointerDown={movable ? (e) => begin(e, { ...d, mode: 'move' }) : undefined}
                  {...handlers}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (!justDragged.current) props.onOpenEvent(ev, seg.occ.date)
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && props.onOpenEvent(ev, seg.occ.date)}
                  className={cx(
                    'absolute z-10 overflow-hidden rounded-md border-s-[3px] px-1.5 py-0.5 text-start text-xs leading-tight shadow-sm select-none [-webkit-touch-callout:none]',
                    BLOCK[color],
                    seg.fromPrev && 'rounded-t-none',
                    seg.toNext && 'rounded-b-none',
                    past && !dragged && 'opacity-60',
                    dragged && 'opacity-30',
                    pending.has(ev.id) && 'animate-pulse',
                    movable ? 'cursor-grab' : 'cursor-pointer',
                  )}
                  style={{ insetInlineStart: start, width, top, height }}
                >
                  <span className="block truncate font-semibold">{ev.title}</span>
                  {height >= 30 && <span className="block truncate opacity-80">{seg.fromPrev ? t('until {time}', { time: formatTime(hhmm(seg.end)) }) : formatTime(ev.start!)}</span>}
                  {height >= 56 && ev.location && <span className="block truncate opacity-70">{ev.location}</span>}
                  {movable && !seg.toNext && (
                    <span
                      aria-hidden="true"
                      onPointerDown={(e) => begin(e, { ...d, mode: 'resize' })}
                      className="absolute inset-x-0 bottom-0 h-2.5 cursor-ns-resize touch-none"
                    />
                  )}
                </div>
              )
            })}

            {/* Where a dragged block will land */}
            {ghost.map((g) => (
              <div
                key={g.c}
                className={cx(
                  'pointer-events-none absolute z-30 overflow-hidden rounded-md border-s-[3px] px-1.5 py-0.5 text-xs leading-tight shadow-lg ring-2 ring-accent-500/70',
                  BLOCK[asColor(preview!.color)],
                )}
                style={{ insetInlineStart: `calc(${g.c * colPct}% + 2px)`, width: `calc(${colPct}% - 4px)`, top: g.top * PX, height: Math.max((g.bottom - g.top) * PX - 2, 18) }}
              >
                {g.head && (
                  <>
                    <span className="block truncate font-semibold">{preview!.title}</span>
                    <span className="block truncate tabular-nums">
                      {formatTime(hhmm(preview!.start))}
                      {preview!.key.startsWith('task|') ? '' : ` – ${formatTime(hhmm(preview!.end))}`}
                    </span>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** The pieces of a dragged block, one per column it crosses. */
function ghostPieces(p: Preview, cols: number): { c: number; top: number; bottom: number; head: boolean }[] {
  const out: { c: number; top: number; bottom: number; head: boolean }[] = []
  const end = p.key.startsWith('task|') ? p.start + TASK_LEN : p.end
  for (let c = 0; c < cols; c++) {
    const s = Math.max(p.start, c * DAY_MIN)
    const e = Math.min(end, (c + 1) * DAY_MIN)
    if (e > s) out.push({ c, top: s - c * DAY_MIN, bottom: e - c * DAY_MIN, head: out.length === 0 })
  }
  return out
}

function TaskTick({ task, onDone }: { task: Task; onDone: (t: Task) => void }) {
  return (
    <button
      type="button"
      aria-label={t('Complete {title}', { title: task.title })}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        onDone(task)
      }}
      // A slightly bigger target than the circle; any more would take over dragging the block.
      className="group relative mt-[1px] flex h-3.5 w-3.5 shrink-0 before:absolute before:-inset-1 items-center justify-center rounded-full border-[1.5px] border-slate-400 transition hover:border-accent-600 dark:border-slate-500"
    >
      <Check size={9} strokeWidth={3} className="opacity-0 transition group-hover:opacity-60" />
    </button>
  )
}
