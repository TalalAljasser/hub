import { MapPin, Plus, Repeat as RepeatIcon, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BAR, SOFT, asColor } from '../lib/colors'
import { addMinutesToTime, formatTime, relativeDay } from '../lib/dates'
import { parseEvent } from '../lib/parse'
import { addEventFromText, deleteEvent, saveEvent } from '../store'
import { REPEAT_LABELS, type CalEvent, type Repeat } from '../types'
import { Button, ColorPicker, Field, Sheet, Toggle, cx } from './ui'

export function eventTimeLabel(ev: CalEvent): string {
  if (!ev.start) return 'All day'
  return ev.end ? `${formatTime(ev.start)} – ${formatTime(ev.end)}` : formatTime(ev.start)
}

export function EventRow({ ev, onOpen, now }: { ev: CalEvent; onOpen: (e: CalEvent) => void; now?: { key: string; time: string } }) {
  const c = asColor(ev.color)
  const past = now && ev.end && ev.end <= now.time
  const live = now && ev.start && ev.end && ev.start <= now.time && now.time < ev.end
  return (
    <li>
      <button
        onClick={() => onOpen(ev)}
        className={cx(
          'flex w-full items-start gap-3 rounded-lg border-l-4 px-3 py-2 text-left transition hover:brightness-[0.97]',
          SOFT[c],
          BAR[c],
          past && 'opacity-50',
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{ev.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs opacity-80">
            {eventTimeLabel(ev)}
            {live && <span className="rounded bg-white/70 px-1 font-semibold dark:bg-black/20">Now</span>}
            {ev.repeat && <RepeatIcon size={11} />}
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

export function QuickAddEvent({ date }: { date: string }) {
  const [text, setText] = useState('')
  const [flash, setFlash] = useState('')
  const preview = useMemo(() => (text.trim() ? parseEvent(text) : null), [text])

  async function submit() {
    // Text without a day of its own goes on the selected day.
    const value = text
    if (!value.trim()) return
    setText('')
    const ev = await addEventFromText(value, date)
    if (ev) {
      setFlash(`Added for ${relativeDay(ev.date)}`)
      setTimeout(() => setFlash(''), 1600)
    }
  }

  return (
    <div>
      <form
        className="relative"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Plus size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
        <input
          className="field pl-9"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add event, e.g. “Physics every mon 10-11:30am”"
          enterKeyHint="done"
          aria-label="New event"
        />
      </form>
      {preview && (
        <p className="mt-1 px-1 text-xs text-slate-500 dark:text-slate-400">
          {preview.title} ·{' '}
          {relativeDay(preview.hasDate ? preview.date : date)}
          {preview.start ? ` · ${formatTime(preview.start)}–${formatTime(preview.end ?? preview.start)}` : ' · all day'}
          {preview.repeat && ` · ${REPEAT_LABELS[preview.repeat].toLowerCase()}`}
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
  const isNew = !event.createdAt
  // Events from a calendar link are replaced on its next sync, so changes here would be lost.
  const fromLink = !!event.feedId
  const allDay = !d.start
  const set = <K extends keyof CalEvent>(k: K, v: CalEvent[K]) => setD((x) => ({ ...x, [k]: v }))

  async function save() {
    if (fromLink || !d.title.trim() || !d.date) return
    const clean: CalEvent = { ...d, title: d.title.trim(), createdAt: d.createdAt || Date.now() }
    for (const k of ['start', 'end', 'location', 'notes', 'repeat', 'repeatUntil'] as const) {
      if (!clean[k]) delete clean[k]
    }
    if (clean.start && clean.end && clean.end <= clean.start) clean.end = addMinutesToTime(clean.start, 60)
    if (!clean.repeat) delete clean.repeatUntil
    await saveEvent(clean)
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? 'New event' : fromLink ? 'Event' : 'Edit event'}
      footer={
        fromLink ? (
          <>
            <span className="text-xs text-slate-500 dark:text-slate-400">From a calendar link: change or delete it in that calendar.</span>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          </>
        ) : (
          <>
            {!isNew ? (
              <Button
                variant="danger"
                onClick={async () => {
                  const msg = event.repeat ? `Delete “${event.title}” and all its repeats?` : `Delete “${event.title}”?`
                  if (confirm(msg)) {
                    await deleteEvent(event.id)
                    onClose()
                  }
                }}
              >
                <Trash2 size={16} /> Delete
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="primary" onClick={save} disabled={!d.title.trim()}>
                Save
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
        <fieldset disabled={fromLink} className="min-w-0 space-y-4">
          <input
            className="field text-base font-medium"
            value={d.title}
            autoFocus={isNew}
            placeholder="Title"
            onChange={(e) => set('title', e.target.value)}
            aria-label="Title"
          />
          <Field label={d.repeat ? 'Starts on' : 'Date'}>
            <input type="date" className="field" value={d.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">All day</span>
            <Toggle
              label="All day"
              checked={allDay}
              onChange={(v) => setD((x) => (v ? { ...x, start: undefined, end: undefined } : { ...x, start: '09:00', end: '10:00' }))}
            />
          </div>
          {!allDay && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Starts">
                <input
                  type="time"
                  className="field"
                  value={d.start ?? ''}
                  onChange={(e) => {
                    const start = e.target.value
                    setD((x) => ({ ...x, start, end: x.end && x.end > start ? x.end : addMinutesToTime(start, 60) }))
                  }}
                />
              </Field>
              <Field label="Ends">
                <input type="time" className="field" value={d.end ?? ''} onChange={(e) => set('end', e.target.value)} />
              </Field>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Repeat">
              <select className="field" value={d.repeat ?? ''} onChange={(e) => set('repeat', (e.target.value || undefined) as Repeat | undefined)}>
                <option value="">Never</option>
                {(Object.keys(REPEAT_LABELS) as Repeat[]).map((r) => (
                  <option key={r} value={r}>
                    {REPEAT_LABELS[r]}
                  </option>
                ))}
              </select>
            </Field>
            {d.repeat && (
              <Field label="Until (optional)">
                <input type="date" className="field" value={d.repeatUntil ?? ''} min={d.date} onChange={(e) => set('repeatUntil', e.target.value || undefined)} />
              </Field>
            )}
          </div>
          <Field label="Location">
            <input className="field" value={d.location ?? ''} onChange={(e) => set('location', e.target.value)} placeholder="Room, building, address…" />
          </Field>
          <Field label="Notes">
            <textarea className="field min-h-16" value={d.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
          </Field>
          <Field label="Color">
            <ColorPicker value={asColor(d.color)} onChange={(c) => set('color', c)} />
          </Field>
          <button type="submit" hidden />
        </fieldset>
      </form>
    </Sheet>
  )
}
