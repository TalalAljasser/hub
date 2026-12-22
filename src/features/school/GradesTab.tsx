import { BarChart3, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { removeWithUndo } from '../../components/Toast'
import { newId } from '../../db'
import { formatNumber, t, tn } from '../../i18n'
import { tx } from '../../i18n/react'
import { Button, Card, Empty, Field, Segmented, Sheet, cx } from '../../components/ui'
import { DOT, asColor } from '../../lib/colors'
import { haptic } from '../../lib/haptics'
import { useProfile } from '../../lib/profile'
import type { Assessment, Course } from '../../types'
import { useGpaPref } from './data'
import { fmtGpa, fmtNumber, fmtPct, fmtPoints } from './format'
import {
  DEFAULT_CUSTOM_TARGETS,
  SCALES,
  convertPoints,
  courseGrade,
  coursePoints,
  gpa,
  parseScore,
  targetsFor,
  type GpaScale,
  type Target,
  type TargetSet,
} from './grades'
import { GpaGoal, NeedTable, TargetChooser } from './NeedPanel'
import { saveAssessment, setGradePoints } from './store'

/** "3 credits", for a number of credits. */
const credits = (n: number) => tn(n, '{n} credit', '{n} credits', { n: fmtNumber(n) })

export function GradesTab({
  courses,
  assessments,
  onEditCourse,
}: {
  courses: Course[]
  assessments: Assessment[]
  onEditCourse: (c: Course | 'new') => void
}) {
  const [pref, setPref] = useGpaPref()
  const [profile] = useProfile()
  const scale: GpaScale = pref.scale === 5 ? 5 : 4
  const targetSet: TargetSet = pref.targetSet ?? (profile.country.toUpperCase() === 'GB' ? 'classes' : 'letters')
  const targets = targetsFor(targetSet, scale, pref.customTargets ?? DEFAULT_CUSTOM_TARGETS)
  const [editing, setEditing] = useState<Assessment | null>(null)

  const itemsBy = useMemo(() => {
    const m = new Map<string, Assessment[]>()
    for (const a of [...assessments].sort((x, y) => x.createdAt - y.createdAt)) m.set(a.courseId, [...(m.get(a.courseId) ?? []), a])
    return m
  }, [assessments])
  const items = (c: Course) => itemsBy.get(c.id) ?? []

  const active = courses.filter((c) => !c.archived)
  const archived = courses.filter((c) => c.archived)
  const entry = (c: Course) => ({ credits: c.credits, points: coursePoints(c, items(c), scale)?.points })
  const term = gpa(active.map(entry))
  const overall = gpa(courses.map(entry))

  if (courses.length === 0) {
    return (
      <div className="card">
        <Empty icon={<BarChart3 size={40} />} title={t('No courses yet')}>
          {t('Add your courses, then their quizzes, assignments and exams with their weights to follow your grade and GPA.')}
        </Empty>
        <div className="-mt-4 flex justify-center pb-8">
          <Button variant="primary" onClick={() => onEditCourse('new')}>
            <Plus size={16} /> {t('Add course')}
          </Button>
        </div>
      </div>
    )
  }

  // Final grades set by hand move to the new scale with it (an A stays an A).
  const switchScale = async (to: GpaScale) => {
    if (to === scale) return
    for (const c of courses) {
      if (typeof c.gradePoints === 'number' && Number.isFinite(c.gradePoints)) await setGradePoints(c.id, convertPoints(c.gradePoints, scale, to))
    }
    await setPref({ scale: to, ...(pref.gpaGoal ? { gpaGoal: convertPoints(pref.gpaGoal, scale, to) } : {}) })
  }

  const newItem = (c: Course) => {
    const left = 100 - courseGrade(items(c)).totalWeight
    setEditing({ id: newId(), courseId: c.id, name: '', weight: left > 0 ? Math.min(left, 20) : 10, createdAt: 0, updatedAt: 0 })
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{archived.length ? t('This term') : t('GPA')}</p>
            <p className="mt-0.5 text-4xl leading-none font-bold tracking-tight tabular-nums">
              {term.gpa !== null ? fmtGpa(term.gpa) : '–'}
              <span className="ms-1 text-base font-medium text-slate-400 dark:text-slate-500">/ {fmtPoints(scale)}</span>
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {term.gpa !== null
                ? `${tn(term.courses, '{n} course', '{n} courses')} · ${credits(term.credits)}`
                : t('Add credits to your courses and some scores to see your GPA.')}
            </p>
            {overall.gpa !== null && overall.courses > term.courses && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {tx('Overall {gpa} with past courses · {credits}', {
                  gpa: <b className="font-semibold text-slate-700 tabular-nums dark:text-slate-200">{fmtGpa(overall.gpa)}</b>,
                  credits: credits(overall.credits),
                })}
              </p>
            )}
          </div>
          <Segmented
            value={String(scale) as '4' | '5'}
            onChange={(v) => void switchScale(Number(v) as GpaScale)}
            options={[
              { value: '4', label: fmtPoints(4) },
              { value: '5', label: fmtPoints(5) },
            ]}
          />
        </div>
        <GpaGoal
          courses={active}
          itemsOf={items}
          scale={scale}
          goal={pref.gpaGoal}
          onGoal={(g) => void setPref({ gpaGoal: g })}
        />
      </Card>

      {active.length > 0 && (
        <TargetChooser
          set={targetSet}
          custom={pref.customTargets ?? DEFAULT_CUSTOM_TARGETS}
          onChange={(patch) => {
            haptic()
            void setPref(patch)
          }}
        />
      )}

      {active.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {active.map((c) => (
            <CourseGrades
              key={c.id}
              course={c}
              items={items(c)}
              scale={scale}
              targets={targets}
              onEditCourse={() => onEditCourse(c)}
              onEditItem={setEditing}
              onAddItem={() => newItem(c)}
            />
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <Card title={t('Past courses')}>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {archived.map((c) => {
              const p = coursePoints(c, items(c), scale)
              return (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', DOT[asColor(c.color)])} />
                  <button type="button" onClick={() => onEditCourse(c)} className="min-w-0 flex-1 text-start">
                    <span className="block truncate text-sm font-medium">{c.name}</span>
                    <span className="block text-xs text-slate-400 dark:text-slate-500">
                      {c.credits ? credits(c.credits) : t('No credits set')}
                      {p ? ` · ${p.letter} ${fmtPoints(p.points)}` : ''}
                    </span>
                  </button>
                  <FinalGrade course={c} auto={coursePoints({}, items(c), scale)} scale={scale} />
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {editing && <AssessmentSheet key={editing.id} item={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function CourseGrades({
  course,
  items,
  scale,
  targets,
  onEditCourse,
  onEditItem,
  onAddItem,
}: {
  course: Course
  items: Assessment[]
  scale: GpaScale
  targets: Target[]
  onEditCourse: () => void
  onEditItem: (a: Assessment) => void
  onAddItem: () => void
}) {
  const g = courseGrade(items)
  const points = coursePoints(course, items, scale)
  const auto = coursePoints({}, items, scale)

  return (
    <section className="card p-4">
      <header className="flex items-start gap-3">
        <span className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', DOT[asColor(course.color)])} />
        <button type="button" onClick={onEditCourse} className="min-w-0 flex-1 text-start">
          <span className="block truncate font-semibold">{course.name}</span>
          <span className="block truncate text-xs text-slate-400 dark:text-slate-500">
            {[course.code, course.credits ? credits(course.credits) : t('No credits set')].filter(Boolean).join(' · ')}
          </span>
        </button>
        <div className="shrink-0 text-end">
          <p className="text-2xl leading-none font-bold tabular-nums">{g.percent !== null ? fmtPct(g.percent) : '–'}</p>
          {points && (
            <p className="mt-1 text-xs font-semibold text-indigo-600 tabular-nums dark:text-indigo-400">
              {points.letter} · {fmtPoints(points.points)}
              {points.source === 'set' && <span className="ms-1 font-medium text-slate-400">{t('final')}</span>}
            </p>
          )}
        </div>
      </header>

      <div className="mt-3">
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" title={t('{pct}% graded', { pct: fmtNumber(g.gradedWeight) })}>
          <div className={cx('h-full rounded-full', DOT[asColor(course.color)])} style={{ width: `${Math.min(100, g.gradedWeight)}%` }} />
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {t('{pct}% of the grade counted so far', { pct: fmtNumber(g.gradedWeight) })}
          {g.totalWeight > 100 && <span className="text-amber-600 dark:text-amber-400"> · {t('weights add up to {pct}%', { pct: fmtNumber(g.totalWeight) })}</span>}
        </p>
      </div>

      {items.length > 0 && (
        <div className="mt-3">
          <div className="grid grid-cols-[1fr_3.5rem_3.5rem] gap-2 px-2 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
            <span>{t('Item')}</span>
            <span className="text-end">{t('Weight')}</span>
            <span className="text-end">{t('Score')}</span>
          </div>
          <ul>
            {items.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => onEditItem(a)}
                  className="grid w-full grid-cols-[1fr_3.5rem_3.5rem] items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <span className="truncate">{a.name}</span>
                  <span className="text-end text-slate-500 tabular-nums dark:text-slate-400">{fmtNumber(a.weight)}%</span>
                  <span className={cx('text-end tabular-nums', a.score !== undefined ? 'font-semibold' : 'text-slate-400 dark:text-slate-500')}>
                    {a.score !== undefined ? fmtPct(a.score) : '—'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button size="sm" variant="ghost" className="mt-1 -ms-1" onClick={onAddItem}>
        <Plus size={14} /> {t('Add assessment')}
      </Button>

      <NeedTable items={items} targets={targets} />

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t('Final grade')}</span>
        <FinalGrade course={course} auto={auto} scale={scale} />
      </div>
    </section>
  )
}

/** Pick a final grade by hand, or leave it on Auto (worked out from the scores). */
function FinalGrade({ course, auto, scale }: { course: Course; auto: ReturnType<typeof coursePoints>; scale: GpaScale }) {
  const set = course.gradePoints
  const bands = SCALES[scale]
  const custom = set !== undefined && !bands.some((b) => b.points === set)
  return (
    <select
      aria-label={t('Final grade for {name}', { name: course.name })}
      className="max-w-40 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
      value={set === undefined ? '' : String(set)}
      onChange={(e) => void setGradePoints(course.id, e.target.value === '' ? undefined : Number(e.target.value))}
    >
      <option value="">{auto ? t('Auto ({letter} · {points})', { letter: auto.letter, points: fmtPoints(auto.points) }) : t('Auto (from scores)')}</option>
      {custom && <option value={String(set)}>{fmtPoints(set)}</option>}
      {bands.map((b) => (
        <option key={b.letter} value={String(b.points)}>
          {b.letter} · {fmtPoints(b.points)}
        </option>
      ))}
    </select>
  )
}

function AssessmentSheet({ item, onClose }: { item: Assessment; onClose: () => void }) {
  const isNew = !item.createdAt
  const [name, setName] = useState(item.name)
  const [weight, setWeight] = useState(String(item.weight))
  const [score, setScore] = useState(item.score !== undefined ? String(item.score) : '')
  const w = Number(weight.replace(',', '.'))
  const s = parseScore(score)
  const weightOk = weight.trim() !== '' && Number.isFinite(w) && w >= 0 && w <= 100
  const scoreOk = !score.trim() || s !== undefined
  const ok = !!name.trim() && weightOk && scoreOk

  async function save() {
    if (!ok) return
    await saveAssessment({ ...item, name, weight: w, score: s })
    haptic()
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? t('New assessment') : t('Edit assessment')}
      footer={
        <>
          {!isNew ? (
            <Button
              variant="danger"
              onClick={async () => {
                await removeWithUndo('assessments', item.id, t('{name} deleted', { name: item.name }))
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} disabled={!ok}>
            {isNew ? t('Add') : t('Save')}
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
        <Field label={t('Name')}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus={isNew} placeholder={t('e.g. Quiz 1, Midterm, Project')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Weight (% of the grade)')} hint={!weightOk && weight.trim() ? t('Between {min} and {max}', { min: 0, max: 100 }) : undefined}>
            <input className="field" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder={formatNumber(20)} />
          </Field>
          <Field
            label={t('Score')}
            hint={!scoreOk ? t('Type a % like 85, or marks like 18/20') : s !== undefined && score.includes('/') ? `= ${fmtPct(s)}` : t('Blank until it’s graded')}
          >
            <input className="field" value={score} onChange={(e) => setScore(e.target.value)} placeholder={t('85 or 18/20')} enterKeyHint="done" />
          </Field>
        </div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
