import { ExternalLink, Loader2, MapPin, Plus, Repeat as RepeatIcon, Trash2, WifiOff } from 'lucide-react'
import { useMemo, useState } from 'react'
import { APP_NAME } from '../config'
import { newId } from '../db'
import { t } from '../i18n'
import { asColor } from '../lib/colors'
import { formatTime, relativeDay } from '../lib/dates'
import { useOnline } from '../lib/hooks'
import { eventFields, parseEvent } from '../lib/parse'
import { setPref } from '../lib/prefs'
import { addEventFromText } from '../store'
import { REPEAT_LABELS, type CalEvent, type Repeat } from '../types'
import { canEdit, deleteAnyEvent, lockedReason, saveAnyEvent } from '../features/calendar/actions'
import { BLOCK } from '../features/calendar/colors'
import type { Segment } from '../features/calendar/expand'
import { OFFLINE_MSG, createGoogleEvent, errorText, useGooglePrefs, useGoogleStatus, type GooglePrefs } from '../features/calendar/gcal'
import { calendarIdOf, isGoogleEvent } from '../features/calendar/gcalMap'
import { daysBetween, durationMin, hhmm, occurrenceOn, shiftKey, timeLabel, timingFromAbs, toMin } from '../features/calendar/time'
import { toast } from './Toast'
import { Button, ColorPicker, Field, Sheet, Toggle, cx } from './ui'

export function eventTimeLabel(ev: CalEvent): string {
  return timeLabel(ev)
}

/** One event in a day's list. `seg` is its piece on that day, for events over several days. */
export function EventRow({ ev, onOpen, now, seg }: { ev: CalEvent; onOpen: (e: CalEvent) => void; now?: { key: string; time: string }; seg?: Segment }) {
  const c = asColor(ev.color)
  const nowMin = now ? toMin(now.time) : -1
  const start = seg ? seg.start : ev.start ? toMin(ev.start) : -1
  const end = seg ? seg.end : ev.start ? start + durationMin(ev) : -1
  const timed = !!ev.start
  const past = now && timed && end <= nowMin
  const live = now && timed && start <= nowMin && nowMin < end
  const label = seg?.fromPrev && timed ? (seg.toNext ? t('All day') : t('Until {time}', { time: formatTime(hhmm(seg.end)) })) : timeLabel(seg ? occurrenceOn(ev, seg.occ.date) : ev)
  return (
    <li>
      <button
        onClick={() => onOpen(ev)}
        className={cx('flex w-full items-start gap-3 rounded-lg border-s-4 px-3 py-2 text-start transition hover:brightness-[0.97]', BLOCK[c], past && 'opacity-50')}
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{ev.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs opacity-80">
            {label}
            {live && <span className="rounded bg-white/70 px-1 font-semibold dark:bg-black/20">{t('Now')}</span>}
            {(ev.repeat || ev.seriesId) && <RepeatIcon size={11} />}
            {ev.location && (
              <span className="inline-flex items-center gap-0.5 truncate">
                <MapPin size={11} /> {ev.location}
              </span>
            )}
          </p>
        </div>
      </button>
    </li>
  )
}

/** Where new events go: a Google calendar you chose (when it can be written to), else Hub. */
function googleTarget(g: GooglePrefs, access: string): string {
  if (access !== 'full' || !g.on) return ''
  return g.calendars.some((c) => c.id === g.saveTo && c.on && c.canEdit) ? g.saveTo : ''
}

export function QuickAddEvent({ date }: { date: string }) {
  const [text, setText] = useState('')
  const [flash, setFlash] = useState('')
  const [g] = useGooglePrefs()
  const { status } = useGoogleStatus()
  const preview = useMemo(() => (text.trim() ? parseEvent(text) : null), [text])
  const target = googleTarget(g, status.access)

  function done(msg: string) {
    setFlash(msg)
    setTimeout(() => setFlash(''), 1800)
  }

  async function submit() {
    // Text without a day of its own goes on the selected day.
    const value = text
    if (!value.trim()) return
    setText('')
    if (target && navigator.onLine) {
      const ev: CalEvent = { id: newId(), ...eventFields(parseEvent(value), date), color: 'teal', createdAt: 0, updatedAt: 0 }
      try {
        await createGoogleEvent(target, ev)
        done(t('Added to Google Calendar for {day}', { day: relativeDay(ev.date) }))
      } catch (e) {
        setText(value)
        toast(errorText(e), { tone: 'error' })
      }
      return
    }
    const ev = await addEventFromText(value, date)
    if (ev) done(target ? t('You’re offline, so it’s saved in {app} for {day}', { app: APP_NAME, day: relativeDay(ev.date) }) : t('Added for {day}', { day: relativeDay(ev.date) }))
  }

  // Just past midnight reads "next day"; any other last day ("dec 28-30") is shown as its date.
  const overnight = preview?.start && preview.end && preview.end <= preview.start && preview.endDate === shiftKey(preview.date, 1)
  const lastDay = !overnight && preview?.endDate
  const range = preview?.start ? `${formatTime(preview.start)}–${formatTime(preview.end ?? preview.start)}` : ''
  return (
    <div>
      <form
        className="relative"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Plus size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          className="field ps-9"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('Add event, e.g. “Team meeting every mon 10-11:30am”')}
          enterKeyHint="done"
          aria-label={t('New event')}
        />
      </form>
      {preview && (
        <p className="mt-1 px-1 text-xs text-slate-500 dark:text-slate-400">
          {preview.title} ·{' '}
          {relativeDay(preview.hasDate ? preview.date : date)}
          {lastDay && ` – ${relativeDay(lastDay)}`}
          {range ? ` · ${overnight ? t('{range} next day', { range }) : range}` : ` · ${t('all day')}`}
          {preview.repeat && ` · ${t(REPEAT_LABELS[preview.repeat]).toLowerCase()}`}
          {preview.repeatUntil && ` · ${t('Until {day}', { day: relativeDay(preview.repeatUntil) })}`}
          {target && ' · Google Calendar'}
        </p>
      )}
      {!preview && flash && <p className="mt-1 px-1 text-xs text-accent-700 dark:text-accent-400">✓ {flash}</p>}
    </div>
  )
}

export function EventEditor({
  event,
  onClose,
}: {
  event: CalEvent | null
  onClose: () => void
}) {
  return event ? <EventEditorInner key={event.id} event={event} onClose={onClose} /> : null
}

function EventEditorInner({ event, onClose }: { event: CalEvent; onClose: () => void }) {
  const [d, setD] = useState<CalEvent>(event)
  const [g] = useGooglePrefs()
  const { status } = useGoogleStatus()
  const online = useOnline()
  const [target, setTarget] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const isNew = !event.createdAt
  const google = isGoogleEvent(event)
  const ctx = { access: status.access, prefs: g }
  const writable = isNew || canEdit(event, ctx)
  const offline = google && !online
  const locked = !writable || offline
  const calendars = status.access === 'full' && g.on ? g.calendars.filter((c) => c.on && c.canEdit) : []
  const dest = isNew ? (target ?? googleTarget(g, status.access)) : google ? calendarIdOf(event)! : ''
  const toGoogle = !!dest
  const calName = google ? g.calendars.find((c) => c.id === dest)?.name : undefined
  const allDay = !d.start
  const endDay = d.endDate && d.endDate > d.date ? d.endDate : d.date
  const ends = allDay ? endDay < d.date : !!d.end && `${endDay}T${d.end}` <= `${d.date}T${d.start}`
  const set = <K extends keyof CalEvent>(k: K, v: CalEvent[K]) => setD((x) => ({ ...x, [k]: v }))

  /* Moving the start keeps the length; an end time "before" the start runs past midnight. */
  const setStartDate = (date: string) =>
    setD((x) => {
      const span = x.endDate && x.endDate > x.date ? daysBetween(x.date, x.endDate) : 0
      return { ...x, date, endDate: date && span ? shiftKey(date, span) : undefined }
    })
  const setStartTime = (t: string) =>
    setD((x) => {
      if (!t) return x
      const s = toMin(t)
      return { ...x, ...timingFromAbs(x.date, s, s + (x.start && x.end ? Math.max(durationMin(x), 15) : 60)) }
    })
  const setEndTime = (t: string) =>
    setD((x) => {
      if (!t || !x.start) return { ...x, end: t }
      // Within a day of the start, the end time decides the day: before the start means after midnight.
      const span = x.endDate && x.endDate > x.date ? daysBetween(x.date, x.endDate) : 0
      if (span <= 1) return { ...x, end: t, endDate: t <= x.start ? shiftKey(x.date, 1) : undefined }
      return { ...x, end: t }
    })

  async function save() {
    if (locked || busy || !d.title.trim() || !d.date || ends) return
    const clean: CalEvent = { ...d, title: d.title.trim(), createdAt: d.createdAt || Date.now() }
    if (!clean.start) delete clean.end
    if (!clean.endDate || clean.endDate <= clean.date) delete clean.endDate
    for (const k of ['start', 'end', 'location', 'notes', 'repeat', 'repeatUntil'] as const) {
      if (!clean[k]) delete clean[k]
    }
    if (!clean.repeat || (clean.repeatUntil && clean.repeatUntil < clean.date)) delete clean.repeatUntil
    setBusy(true)
    setErr('')
    try {
      if (isNew) {
        // Only a calendar picked here: '' can also mean Google just isn't ready on this device.
        if (target !== null && dest !== g.saveTo) await setPref<GooglePrefs>('gcal', { saveTo: dest })
        await saveAnyEvent(null, clean, dest || undefined)
      } else await saveAnyEvent(event, clean)
      onClose()
    } catch (e) {
      setErr(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (google && event.seriesId && !confirm(t('Delete “{title}” on this day from Google Calendar? The other repeats stay.', { title: event.title }))) return
    setBusy(true)
    setErr('')
    try {
      await deleteAnyEvent(event)
      onClose()
    } catch (e) {
      setErr(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const openInGoogle = event.externalUrl ? (
    <a href={event.externalUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-accent-700 hover:underline dark:text-accent-400">
      {t('Open in Google Calendar')} <ExternalLink size={12} className="rtl:-scale-x-100" />
    </a>
  ) : null
  const reason = !isNew ? lockedReason(event, ctx) : ''

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? t('New event') : locked ? t('Event') : t('Edit event')}
      footer={
        locked ? (
          <>
            <span className="min-w-0 text-xs text-slate-500 dark:text-slate-400">{google ? openInGoogle : t('Read only')}</span>
            <Button variant="ghost" onClick={onClose}>
              {t('Close')}
            </Button>
          </>
        ) : (
          <>
            {!isNew ? (
              <Button variant="danger" onClick={() => void remove()} disabled={busy}>
                <Trash2 size={16} /> {event.seriesId ? t('Delete this one') : t('Delete')}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={onClose}>
                {t('Cancel')}
              </Button>
              <Button variant="primary" onClick={() => void save()} disabled={busy || !d.title.trim() || ends}>
                {busy && <Loader2 size={14} className="animate-spin" />} {t('Save')}
              </Button>
            </div>
          </>
        )
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {(offline || reason || (google && !locked)) && (
          <div className="mb-4 space-y-1 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
            {offline && (
              <p className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
                <WifiOff size={13} /> {t(OFFLINE_MSG)}
              </p>
            )}
            {reason && <p>{reason}</p>}
            {google && !reason && <p>{calName ? t('In Google Calendar · {calendar}', { calendar: calName }) : t('In Google Calendar')}</p>}
            {google && event.seriesId && !locked && <p>{t('One of a repeating series: changes here are for this day only. To change them all, open it in Google Calendar.')}</p>}
            {google && !locked && openInGoogle && <p>{openInGoogle}</p>}
          </div>
        )}
        <fieldset disabled={locked || busy} className="min-w-0 space-y-4">
          <input
            className="field text-base font-medium"
            value={d.title}
            autoFocus={isNew}
            placeholder={t('Title')}
            onChange={(e) => set('title', e.target.value)}
            aria-label={t('Title')}
          />
          {isNew && calendars.length > 0 && (
            <Field label={t('Calendar')}>
              <select className="field" value={dest} onChange={(e) => setTarget(e.target.value)}>
                <option value="">{APP_NAME}</option>
                {calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    Google · {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{t('All day')}</span>
            <Toggle
              label={t('All day')}
              checked={allDay}
              onChange={(v) => setD((x) => (v ? { ...x, start: undefined, end: undefined, endDate: undefined } : { ...x, start: '09:00', end: '10:00', endDate: undefined }))}
            />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-2">
            <Field label={d.repeat ? t('Starts (first time)') : t('Starts')}>
              <input type="date" className="field" value={d.date} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
            {!allDay ? (
              <Field label={t('At')}>
                <input type="time" className="field" value={d.start ?? ''} onChange={(e) => setStartTime(e.target.value)} />
              </Field>
            ) : (
              <span />
            )}
            <Field label={t('Ends')}>
              <input type="date" className="field" value={endDay} min={d.date} onChange={(e) => set('endDate', e.target.value && e.target.value > d.date ? e.target.value : undefined)} />
            </Field>
            {!allDay && (
              <Field label={t('At')}>
                <input type="time" className="field" value={d.end ?? ''} onChange={(e) => setEndTime(e.target.value)} />
              </Field>
            )}
          </div>
          {ends && <p className="-mt-2 text-xs text-rose-600 dark:text-rose-400">{t('It ends before it starts.')}</p>}
          {(!google || isNew) && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('Repeat')}>
                <select className="field" value={d.repeat ?? ''} onChange={(e) => set('repeat', (e.target.value || undefined) as Repeat | undefined)}>
                  <option value="">{t('Never')}</option>
                  {(Object.keys(REPEAT_LABELS) as Repeat[]).map((r) => (
                    <option key={r} value={r}>
                      {t(REPEAT_LABELS[r])}
                    </option>
                  ))}
                </select>
              </Field>
              {d.repeat && (
                <Field label={t('Until (optional)')}>
                  <input type="date" className="field" value={d.repeatUntil ?? ''} min={d.date} onChange={(e) => set('repeatUntil', e.target.value || undefined)} />
                </Field>
              )}
            </div>
          )}
          <Field label={t('Location')}>
            <input className="field" value={d.location ?? ''} onChange={(e) => set('location', e.target.value)} placeholder={t('Room, building, address…')} />
          </Field>
          <Field label={t('Notes')}>
            <textarea className="field min-h-16" value={d.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
          </Field>
          {!toGoogle && !event.feedId && (
            <Field label={t('Colour')}>
              <ColorPicker value={asColor(d.color)} onChange={(c) => set('color', c)} />
            </Field>
          )}
          {err && <p className="text-sm text-rose-600 dark:text-rose-400">{err}</p>}
          <button type="submit" hidden />
        </fieldset>
      </form>
    </Sheet>
  )
}
