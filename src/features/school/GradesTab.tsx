import { BarChart3, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { newId } from '../../db'
import { Button, Card, Empty, Field, Segmented, Sheet, cx } from '../../components/ui'
import { DOT, asColor } from '../../lib/colors'
import type { Assessment, Course } from '../../types'
import { useGpaPref } from './data'
import { fmtGpa, fmtNumber, fmtPct, fmtPoints } from './format'
import {
  DEFAULT_GOAL,
  SCALES,
  convertPoints,
  courseGrade,
  coursePoints,
  gpa,
  neededForTarget,
  parseScore,
  type GpaScale,
} from './grades'
import { deleteAssessment, saveAssessment, setGradePoints } from './store'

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
  const scale: GpaScale = pref.scale === 5 ? 5 : 4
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
        <Empty icon={<BarChart3 size={40} />} title="No courses yet">
          Add your courses, then their quizzes, assignments and exams with their weights to follow your grade and GPA.
        </Empty>
        <div className="-mt-4 flex justify-center pb-8">
          <Button variant="primary" onClick={() => onEditCourse('new')}>
            <Plus size={16} /> Add course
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
    await setPref({ scale: to })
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
            <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{archived.length ? 'This term' : 'GPA'}</p>
            <p className="mt-0.5 text-4xl leading-none font-bold tracking-tight tabular-nums">
              {term.gpa !== null ? fmtGpa(term.gpa) : '–'}
              <span className="ml-1 text-base font-medium text-slate-400 dark:text-slate-500">/ {scale}.0</span>
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {term.gpa !== null
                ? `${term.courses} course${term.courses === 1 ? '' : 's'} · ${fmtNumber(term.credits)} credits`
                : 'Add credits to your courses and some scores to see your GPA.'}
            </p>
            {overall.gpa !== null && overall.courses > term.courses && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Overall <b className="font-semibold text-slate-700 tabular-nums dark:text-slate-200">{fmtGpa(overall.gpa)}</b> with past courses ·{' '}
                {fmtNumber(overall.credits)} credits
              </p>
            )}
          </div>
          <Segmented
            value={String(scale) as '4' | '5'}
            onChange={(v) => void switchScale(Number(v) as GpaScale)}
            options={[
              { value: '4', label: '4.0' },
              { value: '5', label: '5.0' },
            ]}
          />
        </div>
      </Card>

      {active.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {active.map((c) => (
            <CourseGrades
              key={c.id}
              course={c}
              items={items(c)}
              scale={scale}
              goal={pref.goals?.[c.id] ?? DEFAULT_GOAL}
              onGoal={(g) => void setPref({ goals: { ...pref.goals, [c.id]: g } })}
              onEditCourse={() => onEditCourse(c)}
              onEditItem={setEditing}
              onAddItem={() => newItem(c)}
            />
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <Card title="Past courses">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {archived.map((c) => {
              const p = coursePoints(c, items(c), scale)
              return (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', DOT[asColor(c.color)])} />
                  <button type="button" onClick={() => onEditCourse(c)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-sm font-medium">{c.name}</span>
                    <span className="block text-xs text-slate-400 dark:text-slate-500">
                      {c.credits ? `${fmtNumber(c.credits)} credits` : 'No credits set'}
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
  goal,
  onGoal,
  onEditCourse,
  onEditItem,
  onAddItem,
}: {
  course: Course
  items: Assessment[]
  scale: GpaScale
  goal: number
  onGoal: (g: number) => void
  onEditCourse: () => void
  onEditItem: (a: Assessment) => void
  onAddItem: () => void
}) {
  const g = courseGrade(items)
  const points = coursePoints(course, items, scale)
  const auto = coursePoints({}, items, scale)
  const needed = neededForTarget(items, goal)
  const goals = SCALES[scale].filter((b) => Number.isFinite(b.min))
  const goalKnown = goals.some((b) => b.min === goal)

  return (
    <section className="card p-4">
      <header className="flex items-start gap-3">
        <span className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', DOT[asColor(course.color)])} />
        <button type="button" onClick={onEditCourse} className="min-w-0 flex-1 text-left">
          <span className="block truncate font-semibold">{course.name}</span>
          <span className="block truncate text-xs text-slate-400 dark:text-slate-500">
            {[course.code, course.credits ? `${fmtNumber(course.credits)} credits` : 'No credits set'].filter(Boolean).join(' · ')}
          </span>
        </button>
        <div className="shrink-0 text-right">
          <p className="text-2xl leading-none font-bold tabular-nums">{g.percent !== null ? fmtPct(g.percent) : '–'}</p>
          {points && (
            <p className="mt-1 text-xs font-semibold text-indigo-600 tabular-nums dark:text-indigo-400">
              {points.letter} · {fmtPoints(points.points)}
              {points.source === 'set' && <span className="ml-1 font-medium text-slate-400">final</span>}
            </p>
          )}
        </div>
      </header>

      <div className="mt-3">
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" title={`${fmtNumber(g.gradedWeight)}% graded`}>
          <div className={cx('h-full rounded-full', DOT[asColor(course.color)])} style={{ width: `${Math.min(100, g.gradedWeight)}%` }} />
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {fmtNumber(g.gradedWeight)}% of the grade counted so far
          {g.totalWeight > 100 && <span className="text-amber-600 dark:text-amber-400"> · weights add up to {fmtNumber(g.totalWeight)}%</span>}
        </p>
      </div>

      {items.length > 0 && (
        <div className="mt-3">
          <div className="grid grid-cols-[1fr_3.5rem_3.5rem] gap-2 px-2 text-[10px] font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
            <span>Item</span>
            <span className="text-right">Weight</span>
            <span className="text-right">Score</span>
          </div>
          <ul>
            {items.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => onEditItem(a)}
                  className="grid w-full grid-cols-[1fr_3.5rem_3.5rem] items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <span className="truncate">{a.name}</span>
                  <span className="text-right text-slate-500 tabular-nums dark:text-slate-400">{fmtNumber(a.weight)}%</span>
                  <span className={cx('text-right tabular-nums', a.score !== undefined ? 'font-semibold' : 'text-slate-400 dark:text-slate-500')}>
                    {a.score !== undefined ? fmtPct(a.score) : '—'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button size="sm" variant="ghost" className="mt-1 -ml-1" onClick={onAddItem}>
        <Plus size={14} /> Add assessment
      </Button>

      <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/50">
        <label className="flex items-center gap-2">
          <span className="text-slate-500 dark:text-slate-400">Aiming for</span>
          <select
            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-sm font-medium dark:border-slate-700 dark:bg-slate-800"
            value={goal}
            onChange={(e) => onGoal(Number(e.target.value))}
          >
            {!goalKnown && <option value={goal}>{fmtNumber(goal)}%</option>}
            {goals.map((b) => (
              <option key={b.letter} value={b.min}>
                {b.letter} ({b.min}%+)
              </option>
            ))}
          </select>
        </label>
        <p className="mt-1.5 text-slate-600 dark:text-slate-300">{neededText(items.length, g.percent, needed, goal)}</p>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">Final grade</span>
        <FinalGrade course={course} auto={auto} scale={scale} />
      </div>
    </section>
  )
}

function neededText(count: number, percent: number | null, needed: ReturnType<typeof neededForTarget>, goal: number): string {
  if (count === 0) return 'Add your assessments and their weights to see what you need.'
  if (!needed) return percent !== null && percent >= goal ? `Everything’s graded, and you made it.` : 'Everything’s graded.'
  const rest = `the remaining ${fmtNumber(needed.remaining)}%`
  if (needed.score <= 0) return `You’ve got it already, whatever happens on ${rest}.`
  if (needed.score > 100) return `You’d need ${fmtPct(needed.score)} on ${rest}, so it’s out of reach.`
  return `You need ${fmtPct(Math.ceil(needed.score * 10) / 10)} on average on ${rest}.`
}

/** Pick a final grade by hand, or leave it on Auto (worked out from the scores). */
function FinalGrade({ course, auto, scale }: { course: Course; auto: ReturnType<typeof coursePoints>; scale: GpaScale }) {
  const set = course.gradePoints
  const bands = SCALES[scale]
  const custom = set !== undefined && !bands.some((b) => b.points === set)
  return (
    <select
      aria-label={`Final grade for ${course.name}`}
      className="max-w-40 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
      value={set === undefined ? '' : String(set)}
      onChange={(e) => void setGradePoints(course.id, e.target.value === '' ? undefined : Number(e.target.value))}
    >
      <option value="">{auto ? `Auto (${auto.letter} · ${fmtPoints(auto.points)})` : 'Auto (from scores)'}</option>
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
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? 'New assessment' : 'Edit assessment'}
      footer={
        <>
          {!isNew ? (
            <Button
              variant="danger"
              onClick={async () => {
                if (confirm(`Delete “${item.name}”?`)) {
                  await deleteAssessment(item.id)
                  onClose()
                }
              }}
            >
              <Trash2 size={16} /> Delete
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} disabled={!ok}>
            {isNew ? 'Add' : 'Save'}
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
        <Field label="Name">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus={isNew} placeholder="e.g. Quiz 1, Midterm, Project" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Weight (% of the grade)" hint={!weightOk && weight.trim() ? 'Between 0 and 100' : undefined}>
            <input className="field" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="20" />
          </Field>
          <Field
            label="Score"
            hint={!scoreOk ? 'Type a % like 85, or marks like 18/20' : s !== undefined && score.includes('/') ? `= ${fmtPct(s)}` : 'Blank until it’s graded'}
          >
            <input className="field" value={score} onChange={(e) => setScore(e.target.value)} placeholder="85 or 18/20" enterKeyHint="done" />
          </Field>
        </div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
