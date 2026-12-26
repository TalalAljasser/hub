import { addDays } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpenCheck, ChevronDown, ClipboardList, MapPin, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { db, newId } from '../../db'
import { Button, Empty, Field, Sheet, cx } from '../../components/ui'
import { formatDateFns, t, tn } from '../../i18n'
import { DOT, asColor } from '../../lib/colors'
import { formatTime, fromKey, toKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { Course, Exam, Task } from '../../types'
import { URGENCY_CHIP, cap } from './format'
import { REVISION_PREFIX, revisionDays, revisionProgress } from './revision'
import { RevisionSheet } from './RevisionSheet'
import { removeExam } from './revisionStore'
import { examCountdown, splitExams } from './schedule'
import { saveExam } from './store'

const NO_TASKS: Task[] = []

export function ExamsTab({ exams, courses, now }: { exams: Exam[]; courses: Course[]; now: Date }) {
  const [editing, setEditing] = useState<Exam | null>(null)
  const [planning, setPlanning] = useState<Exam | null>(null)
  const [showPast, setShowPast] = useState(false)
  const today = toKey(now)
  const { upcoming, past } = useMemo(() => splitExams(exams, today), [exams, today])
  const byId = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses])
  const revision = useLiveQuery(() => db.tasks.where('id').startsWith(REVISION_PREFIX).toArray(), []) ?? NO_TASKS

  const newExam = () =>
    setEditing({ id: newId(), title: '', date: toKey(addDays(now, 7)), time: '09:00', createdAt: 0, updatedAt: 0 })

  return (
    <div>
      <div className="mb-3 flex min-h-9 items-center justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {upcoming.length === 0 ? t('Nothing coming up') : tn(upcoming.length, '{n} coming up', '{n} coming up')}
        </p>
        <Button variant="primary" size="sm" onClick={newExam}>
          <Plus size={15} /> {t('Add exam')}
        </Button>
      </div>

      {upcoming.length === 0 ? (
        <div className="card">
          <Empty icon={<ClipboardList size={40} />} title={t('No exams coming up')}>
            {t('Add your exam dates to see a countdown here and on your hub, and plan your revision.')}
          </Empty>
        </div>
      ) : (
        <ul className="space-y-2">
          {upcoming.map((e) => (
            <ExamRow
              key={e.id}
              exam={e}
              course={e.courseId ? byId.get(e.courseId) : undefined}
              now={now}
              progress={revisionProgress(e.id, revision)}
              canPlan={revisionDays(today, e.date).length > 0}
              onOpen={setEditing}
              onPlan={(x) => {
                haptic()
                setPlanning(x)
              }}
            />
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <div className="mt-5">
          <button
            type="button"
            onClick={() => setShowPast((v) => !v)}
            aria-expanded={showPast}
            className="tap-target relative flex items-center gap-1 px-1 py-1 text-xs font-semibold tracking-wide text-slate-400 uppercase hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
          >
            <ChevronDown size={14} className={cx('transition', !showPast && '-rotate-90 rtl:rotate-90')} />
            {t('Past ({count})', { count: past.length })}
          </button>
          {showPast && (
            <ul className="mt-1 space-y-2 opacity-70">
              {past.map((e) => (
                <ExamRow key={e.id} exam={e} course={e.courseId ? byId.get(e.courseId) : undefined} now={now} onOpen={setEditing} />
              ))}
            </ul>
          )}
        </div>
      )}

      {editing && <ExamSheet key={editing.id} exam={editing} courses={courses} onClose={() => setEditing(null)} />}
      {planning && (
        <RevisionSheet key={planning.id} exam={planning} course={planning.courseId ? byId.get(planning.courseId) : undefined} onClose={() => setPlanning(null)} />
      )}
    </div>
  )
}

function ExamRow({
  exam,
  course,
  now,
  progress,
  canPlan,
  onOpen,
  onPlan,
}: {
  exam: Exam
  course?: Course
  now: Date
  progress?: { done: number; total: number }
  canPlan?: boolean
  onOpen: (e: Exam) => void
  onPlan?: (e: Exam) => void
}) {
  const d = fromKey(exam.date)
  const { label, urgency } = examCountdown(exam, now)
  const planned = !!progress?.total
  return (
    <li className="card overflow-hidden">
      <button type="button" onClick={() => onOpen(exam)} className="flex w-full items-center gap-3 p-3 text-start transition hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
        <span className="flex w-12 shrink-0 flex-col items-center rounded-xl bg-slate-50 py-1.5 dark:bg-slate-800/60">
          <span className="max-w-full truncate px-0.5 text-xs font-semibold tracking-wide text-slate-400 uppercase">{formatDateFns(d, 'MMM')}</span>
          <span className="text-lg leading-tight font-bold tabular-nums">{formatDateFns(d, 'd')}</span>
          <span className="max-w-full truncate px-0.5 text-xs text-slate-400">{formatDateFns(d, 'EEE')}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{exam.title}</span>
          <span className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {course && <span className={cx('h-2 w-2 shrink-0 rounded-full', DOT[asColor(course.color)])} />}
            <span className="truncate">{course ? course.name : t('No course')}</span>
          </span>
          {(exam.time || exam.room) && (
            <span className="mt-0.5 flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
              {exam.time && <span className="tabular-nums">{formatTime(exam.time)}</span>}
              {exam.room && (
                <span className="inline-flex min-w-0 items-center gap-0.5 truncate">
                  <MapPin size={11} className="shrink-0" /> {exam.room}
                </span>
              )}
            </span>
          )}
        </span>
        <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap', URGENCY_CHIP[urgency])}>{cap(label)}</span>
      </button>
      {onPlan && (canPlan || planned) && (
        <div className="flex items-center gap-2 border-t border-slate-100 px-3 py-1.5 dark:border-slate-800">
          <BookOpenCheck size={14} className="shrink-0 text-slate-400" />
          {planned ? (
            <>
              <span className="min-w-0 flex-1 truncate text-xs text-slate-500 dark:text-slate-400">
                {t('{done} of {total} revision sessions done', { done: progress!.done, total: progress!.total })}
              </span>
              <div className="h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(progress!.done / progress!.total) * 100}%` }} />
              </div>
            </>
          ) : (
            <span className="min-w-0 flex-1 truncate text-xs text-slate-500 dark:text-slate-400">{t('No revision planned yet')}</span>
          )}
          {canPlan && (
            <Button size="sm" variant="ghost" className="-me-1.5 shrink-0" onClick={() => onPlan(exam)}>
              {planned ? t('Re-plan') : t('Plan revision')}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

function ExamSheet({ exam, courses, onClose }: { exam: Exam; courses: Course[]; onClose: () => void }) {
  const [d, setD] = useState<Exam>(exam)
  const isNew = !exam.createdAt
  const set = <K extends keyof Exam>(k: K, v: Exam[K]) => setD((x) => ({ ...x, [k]: v }))
  const choices = courses.filter((c) => !c.archived || c.id === exam.courseId)

  async function save() {
    if (!d.title.trim() || !d.date) return
    await saveExam(d)
    haptic()
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? t('New exam') : t('Edit exam')}
      footer={
        <>
          {!isNew ? (
            <Button
              variant="danger"
              onClick={async () => {
                await removeExam(exam)
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} disabled={!d.title.trim() || !d.date}>
            {isNew ? t('Add exam') : t('Save')}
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
        <Field label={t('Course')}>
          <select className="field" value={d.courseId ?? ''} onChange={(e) => set('courseId', e.target.value || undefined)}>
            <option value="">{t('No course')}</option>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code ? `${c.name} (${c.code})` : c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Title')}>
          <input className="field" value={d.title} autoFocus={isNew} onChange={(e) => set('title', e.target.value)} placeholder={t('e.g. Midterm, Final, Quiz 2')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Date')}>
            <input type="date" className="field" value={d.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <Field label={t('Time')}>
            <input type="time" className="field" value={d.time ?? ''} onChange={(e) => set('time', e.target.value || undefined)} />
          </Field>
        </div>
        <Field label={t('Room')} hint={t('With a room, you get a “time to leave” alert on the day.')}>
          <input className="field" value={d.room ?? ''} onChange={(e) => set('room', e.target.value)} placeholder={t('Hall, building, seat…')} />
        </Field>
        <Field label={t('Notes')}>
          <textarea className="field min-h-20" value={d.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder={t('Chapters, what to bring…')} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
