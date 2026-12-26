import { Archive, ArchiveRestore, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { newId } from '../../db'
import { Button, ColorPicker, Field, IconButton, Sheet } from '../../components/ui'
import { LANG, formatNumber, t } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { addMinutesToTime, todayKey } from '../../lib/dates'
import { COLORS, type CalEvent, type ColorName, type Course } from '../../types'
import { useSchoolPrefs } from './prefs'
import { dayName, sessionsFromEvents, type SessionDraft } from './schedule'
import { removeCourse, saveCourse, setArchived } from './store'

/**
 * Add or edit a course and its weekly class times. `course` is null for a new one;
 * `events` are the course's class events (its saved class times).
 */
export function CourseSheet({
  course,
  events,
  usedColors,
  onClose,
}: {
  course: Course | null
  events: CalEvent[]
  usedColors: ColorName[]
  onClose: () => void
}) {
  const isNew = !course
  const [name, setName] = useState(course?.name ?? '')
  const [code, setCode] = useState(course?.code ?? '')
  const [color, setColor] = useState<ColorName>(course?.color ?? COLORS.find((c) => !usedColors.includes(c)) ?? 'teal')
  const [credits, setCredits] = useState(course?.credits !== undefined ? String(course.credits) : '')
  const [room, setRoom] = useState(course?.room ?? '')
  const [teacher, setTeacher] = useState(course?.teacher ?? '')
  const [travel, setTravel] = useState(course?.travelMinutes !== undefined ? String(course.travelMinutes) : '')
  const [schoolPrefs] = useSchoolPrefs()
  const [sessions, setSessions] = useState<SessionDraft[]>(() => (course ? sessionsFromEvents(events, course) : []))
  const [until, setUntil] = useState(() => events.find((e) => e.repeatUntil)?.repeatUntil ?? '')
  const archived = !!course?.archived

  const setSession = (i: number, patch: Partial<SessionDraft>) =>
    setSessions((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)))

  function addSession() {
    setSessions((list) => {
      const last = list[list.length - 1]
      const s: SessionDraft = last
        ? { day: (last.day + 2) % 7, start: last.start, end: last.end, room: last.room }
        : { day: new Date().getDay(), start: '09:00', end: '10:00', room: '' }
      return [...list, s]
    })
  }

  async function save() {
    if (!name.trim()) return
    const n = Number(normalizeDigits(credits).replace(',', '.'))
    const mins = Number(travel)
    const saved: Course = {
      ...(course ?? { id: newId(), archived: 0, createdAt: 0, updatedAt: 0 }),
      name: name.trim(),
      code: code.trim() || undefined,
      color,
      credits: credits.trim() && Number.isFinite(n) && n > 0 ? n : undefined,
      room: room.trim() || undefined,
      teacher: teacher.trim() || undefined,
      travelMinutes: travel.trim() && Number.isFinite(mins) && mins >= 0 && mins <= 600 ? Math.round(mins) : undefined,
    }
    await saveCourse(saved, sessions, until || undefined)
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? t('New course') : t('Edit course')}
      footer={
        <>
          {course ? (
            <div className="flex gap-1">
              <Button
                variant="danger"
                onClick={async () => {
                  await removeCourse(course.id, course.name)
                  onClose()
                }}
              >
                <Trash2 size={16} /> {t('Delete')}
              </Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  if (archived) {
                    await setArchived(course, false)
                  } else if (confirm(t('Archive “{name}”? Its classes come off your timetable and calendar. Grades stay.', { name: course.name }))) {
                    await setArchived(course, true)
                    onClose()
                  }
                }}
              >
                {archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                {archived ? t('Unarchive') : t('Archive')}
              </Button>
            </div>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} disabled={!name.trim()}>
            {isNew ? t('Add course') : t('Save')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="grid grid-cols-[1fr_7.5rem] gap-3">
          <Field label={t('Name')}>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus={isNew} placeholder={t('e.g. Calculus I')} />
          </Field>
          <Field label={t('Code')}>
            <input className="field" value={code} onChange={(e) => setCode(e.target.value)} placeholder="MATH 101" />
          </Field>
        </div>
        <Field label={t('Colour')}>
          <ColorPicker value={color} onChange={setColor} />
        </Field>
        <div className="grid grid-cols-[6rem_1fr] gap-3">
          <Field label={LANG === 'ar' ? t('Credits (course)') : t('Credits')}>
            <input
              className="field"
              inputMode="decimal"
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
              placeholder={formatNumber(3)}
            />
          </Field>
          <Field label={t('Room')}>
            <input className="field" value={room} onChange={(e) => setRoom(e.target.value)} placeholder={t('Building / room')} />
          </Field>
        </div>
        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <Field label={t('Teacher')}>
            <input className="field" value={teacher} onChange={(e) => setTeacher(e.target.value)} placeholder={t('Dr. …')} />
          </Field>
          <Field label={t('Travel (min)')}>
            <input
              className="field"
              inputMode="numeric"
              value={travel}
              onChange={(e) => setTravel(normalizeDigits(e.target.value).replace(/[^\d]/g, ''))}
              placeholder={formatNumber(schoolPrefs.travelMinutes)}
              aria-describedby="travel-hint"
            />
          </Field>
        </div>
        <p id="travel-hint" className="-mt-2 text-xs text-slate-400 dark:text-slate-500">
          {t('Travel time is how long it takes to get to its classes and exams, for “time to leave” alerts. Blank uses your usual {min} min.', { min: schoolPrefs.travelMinutes })}
        </p>

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <h3 className="mb-1 text-sm font-semibold">{t('Class times')}</h3>
          {archived ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('This course is archived, so it has no classes on your calendar. Unarchive it to add class times again.')}
            </p>
          ) : (
            <>
              <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                {t('Each class repeats every week and shows in your calendar and reminders.')}
              </p>
              <ul className="space-y-2">
                {sessions.map((s, i) => (
                  <li key={s.eventId ?? `new-${i}`} className="space-y-2 rounded-xl border border-slate-200 p-2.5 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <select
                        className="field flex-1"
                        value={s.day}
                        onChange={(e) => setSession(i, { day: Number(e.target.value) })}
                        aria-label={t('Day')}
                      >
                        {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            {dayName(n)}
                          </option>
                        ))}
                      </select>
                      <IconButton label={t('Remove class time')} onClick={() => setSessions((list) => list.filter((_, j) => j !== i))}>
                        <X size={18} />
                      </IconButton>
                    </div>
                    {/* On a phone the times get their own row so "10:00 AM" isn't cut off. */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <input
                        type="time"
                        className="field px-2"
                        value={s.start}
                        aria-label={t('Starts')}
                        onChange={(e) => {
                          const start = e.target.value
                          if (start) setSession(i, { start, end: s.end > start ? s.end : addMinutesToTime(start, 60) })
                        }}
                      />
                      <input
                        type="time"
                        className="field px-2"
                        value={s.end}
                        aria-label={t('Ends')}
                        onChange={(e) => e.target.value && setSession(i, { end: e.target.value })}
                      />
                      <input
                        className="field col-span-2 px-2 sm:col-span-1"
                        value={s.room}
                        onChange={(e) => setSession(i, { room: e.target.value })}
                        placeholder={room.trim() || t('Room')}
                        aria-label={t('Room for this class')}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              <Button size="sm" className="mt-2" onClick={addSession}>
                <Plus size={14} /> {t('Add class time')}
              </Button>
              {sessions.length > 0 && (
                <div className="mt-4">
                  <Field label={t('Classes end (optional)')} hint={t('The last day of classes this term; they stop showing after it.')}>
                    <input type="date" className="field" value={until} min={todayKey()} onChange={(e) => setUntil(e.target.value)} />
                  </Field>
                </div>
              )}
            </>
          )}
        </div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
