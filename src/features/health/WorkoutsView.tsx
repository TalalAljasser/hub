import {
  Activity,
  ArrowDown,
  ArrowUp,
  Copy,
  Disc3,
  Dumbbell,
  History,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { removeWithUndo, toast } from '../../components/Toast'
import { Button, Card, Chip, Empty, Field, IconButton, Sheet } from '../../components/ui'
import { APP_NAME } from '../../config'
import { formatNumber, t, tn } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { formatClock, relativeDay, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useNow } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { useWhoop, type WhoopWorkout } from '../../lib/whoop'
import type { Workout, WorkoutSet, WorkoutTemplate } from '../../types'
import { changeDraft, useDraft, useTemplates, useWorkouts } from './data'
import { formatKcal, formatKg, joinList } from './format'
import { PlatesSheet } from './PlatesSheet'
import { newRecords } from './progress'
import { RecordsCard } from './RecordsCard'
import { formatStrain } from './recovery'
import { RestTimer, stopRest } from './RestTimer'
import { addStarterSplit, saveTemplate, saveWorkout } from './store'
import {
  bestSets,
  daysAgo,
  draftSets,
  formatSet,
  formatSetsShort,
  newDraft,
  nextTemplate,
  previousSets,
  setToDraft,
  sortTemplates,
  sortWorkouts,
  totalVolume,
  whoopOn,
  type DraftExercise,
  type DraftSet,
  type WorkoutDraft,
} from './workouts'

const EXERCISE_LIST = 'hub-exercise-names'

export function WorkoutsView() {
  const templates = useTemplates()
  const workouts = useWorkouts()
  const [draft, setDraft, ready] = useDraft()

  // Every exercise name used so far, offered while typing.
  const names = useMemo(() => {
    const all = new Map<string, string>()
    for (const tpl of templates) for (const e of tpl.exercises) all.set(e.toLowerCase(), e)
    for (const w of workouts) for (const s of w.sets) all.set(s.exercise.toLowerCase(), s.exercise)
    return [...all.values()].sort((a, b) => a.localeCompare(b))
  }, [templates, workouts])

  if (!ready) return null
  return (
    <>
      <datalist id={EXERCISE_LIST}>
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      {draft ? (
        <Logger draft={draft} setDraft={setDraft} workouts={workouts} />
      ) : (
        <Overview templates={templates} workouts={workouts} onStart={(tpl) => setDraft(newDraft(tpl, new Date()))} />
      )}
    </>
  )
}

/* ---------- Overview: next up, split, history ---------- */

function Overview({
  templates,
  workouts,
  onStart,
}: {
  templates: WorkoutTemplate[]
  workouts: Workout[]
  onStart: (t: WorkoutTemplate | undefined) => void
}) {
  const now = useNow(60_000)
  const today = todayKey(now)
  const [profile] = useProfile()
  const { data: whoop } = useWhoop(profile.whoop)
  const [editing, setEditing] = useState<WorkoutTemplate | 'new' | null>(null)
  const [shown, setShown] = useState(15)

  const split = sortTemplates(templates)
  const history = sortWorkouts(workouts)
  const next = nextTemplate(templates, workouts)
  const last = history[0]

  return (
    <div className="space-y-4">
      <section className="card flex flex-wrap items-center gap-3 p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
          <Dumbbell size={22} />
        </span>
        <div className="min-w-0 flex-1">
          {next ? (
            <>
              <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{t('Next up')}</p>
              <p className="truncate text-lg leading-tight font-semibold">{next.name}</p>
            </>
          ) : (
            <p className="font-semibold">{t('Ready to train?')}</p>
          )}
          <p className="truncate text-sm text-slate-500 dark:text-slate-400">
            {last ? t('Last: {name} · {when}', { name: last.name, when: daysAgo(last.date, today) }) : t('No workouts logged yet')}
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          {next && (
            <Button variant="primary" className="flex-1 sm:flex-none" onClick={() => onStart(next)}>
              <Play size={15} /> {t('Start {name}', { name: next.name })}
            </Button>
          )}
          <Button className="flex-1 sm:flex-none" onClick={() => onStart(undefined)}>
            {next ? t('Empty workout') : t('Start a workout')}
          </Button>
        </div>
      </section>

      <div className="grid items-start gap-4 md:grid-cols-[2fr_3fr]">
        <Card
          title={t('Your split')}
          action={
            split.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setEditing('new')}>
                <Plus size={14} /> {t('Day')}
              </Button>
            )
          }
        >
          {split.length === 0 ? (
            <div className="text-sm text-slate-500 dark:text-slate-400">
              <p>{t('Your split is the days you rotate through. {app} suggests the next one each time.', { app: APP_NAME })}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={() => void addStarterSplit()}>
                  <Sparkles size={14} /> {t('Add Push / Pull / Legs')}
                </Button>
                <Button size="sm" onClick={() => setEditing('new')}>
                  <Plus size={14} /> {t('Make my own')}
                </Button>
              </div>
            </div>
          ) : (
            <ul className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
              {split.map((tpl) => (
                <li key={tpl.id} className="flex items-center gap-2 py-2">
                  <button type="button" onClick={() => setEditing(tpl)} className="min-w-0 flex-1 text-start" aria-label={t('Edit {name}', { name: tpl.name })}>
                    <span className="flex items-center gap-1.5 font-medium">
                      <span className="truncate">{tpl.name}</span>
                      {next?.id === tpl.id && <Chip className="bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{t('Next')}</Chip>}
                    </span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                      {tpl.exercises.length ? tpl.exercises.join(' · ') : t('No exercises yet')}
                    </span>
                  </button>
                  <Button size="sm" onClick={() => onStart(tpl)} aria-label={t('Start {name}', { name: tpl.name })}>
                    <Play size={13} /> {t('Start')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={t('History')} action={history.length > 0 && <span className="text-xs text-slate-400 dark:text-slate-500">{tn(history.length, '{n} logged', '{n} logged')}</span>}>
          {history.length === 0 ? (
            <Empty icon={<History size={32} />} title={t('No workouts yet')}>
              {t('Start one above. Log each set as you go and finish when you’re done.')}
            </Empty>
          ) : (
            <>
              <ul className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
                {history.slice(0, shown).map((w) => (
                  <WorkoutItem key={w.id} workout={w} whoop={profile.whoop ? whoopOn(whoop.workouts, w.date) : []} now={now} />
                ))}
              </ul>
              {history.length > shown && (
                <Button size="sm" variant="ghost" className="mt-2 w-full" onClick={() => setShown((n) => n + 20)}>
                  {t('Show more')}
                </Button>
              )}
            </>
          )}
          {profile.whoop && whoop.connected && (
            <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
              {t('Workouts are kept in {app} (Whoop doesn’t take them from other apps). Whoop’s own reading for the day shows under each one.', { app: APP_NAME })}
            </p>
          )}
        </Card>
      </div>

      <RecordsCard workouts={workouts} />

      {editing && <TemplateSheet key={editing === 'new' ? 'new' : editing.id} template={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function WorkoutItem({ workout: w, whoop, now }: { workout: Workout; whoop: WhoopWorkout[]; now: Date }) {
  const volume = totalVolume(w.sets)
  return (
    <li className="py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{w.name}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {relativeDay(w.date, now)} · {tn(w.sets.length, '{n} set', '{n} sets')}
            {volume > 0 && ` · ${formatKg(volume, 0)}`}
          </p>
        </div>
        <IconButton
          label={t('Delete {name} workout', { name: w.name })}
          className="-mt-1 -me-2 h-8 w-8 shrink-0 hover:text-rose-600 dark:hover:text-rose-400"
          onClick={() => void removeWithUndo('workouts', w.id, t('{name} workout deleted', { name: w.name }))}
        >
          <Trash2 size={15} />
        </IconButton>
      </div>
      {w.sets.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-sm">
          {bestSets(w.sets).map((s) => (
            <li key={s.exercise} className="flex items-baseline justify-between gap-3">
              <span className="truncate text-slate-600 dark:text-slate-300">{s.exercise}</span>
              <span className="shrink-0 font-medium tabular-nums">{formatSet(s)}</span>
            </li>
          ))}
        </ul>
      )}
      {whoop.map((x) => (
        <p key={x.id} className="mt-1.5 flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400">
          <Activity size={12} className="shrink-0" />
          <span className="truncate">
            {t('Whoop: {sport} · strain {strain}', { sport: x.sport, strain: formatStrain(x.strain) })}
            {x.avgHr ? ` · ${tn(Math.round(x.avgHr), 'avg {n} bpm', 'avg {n} bpm')}` : ''}
            {x.kcal ? ` · ${formatKcal(x.kcal)}` : ''}
          </span>
        </p>
      ))}
    </li>
  )
}

/* ---------- Templates ---------- */

function TemplateSheet({ template, onClose }: { template: WorkoutTemplate | null; onClose: () => void }) {
  const [name, setName] = useState(template?.name ?? '')
  const [exercises, setExercises] = useState<string[]>(template?.exercises ?? [])
  const [adding, setAdding] = useState('')

  function add() {
    const e = adding.trim()
    if (!e) return
    setExercises((xs) => [...xs, e])
    setAdding('')
  }

  function move(i: number, dir: -1 | 1) {
    setExercises((xs) => {
      const j = i + dir
      if (j < 0 || j >= xs.length) return xs
      const next = [...xs]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  async function save() {
    if (!name.trim()) return
    const all = adding.trim() ? [...exercises, adding.trim()] : exercises
    await saveTemplate({ id: template?.id, name, exercises: all })
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={template ? t('Edit day') : t('New day')}
      footer={
        <>
          {template ? (
            <Button
              variant="danger"
              onClick={() => {
                void removeWithUndo('workoutTemplates', template.id, t('{name} deleted. Your workouts are kept.', { name: template.name }))
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} disabled={!name.trim()}>
            {template ? t('Save') : t('Create')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t('Name')}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Push, Upper body')} autoFocus={!template} />
        </Field>
        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Exercises')}</span>
          {exercises.length > 0 && (
            <ol className="mb-2 space-y-1.5">
              {exercises.map((e, i) => (
                <li key={i} className="flex items-center gap-1">
                  <span className="w-5 shrink-0 text-xs font-semibold text-slate-400 tabular-nums">{formatNumber(i + 1)}</span>
                  <input
                    className="field py-1.5"
                    value={e}
                    list={EXERCISE_LIST}
                    onChange={(ev) => setExercises((xs) => xs.map((x, k) => (k === i ? ev.target.value : x)))}
                    aria-label={t('Exercise {n}', { n: i + 1 })}
                  />
                  <IconButton label={t('Move up')} className="h-8 w-8 shrink-0" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp size={15} />
                  </IconButton>
                  <IconButton label={t('Move down')} className="h-8 w-8 shrink-0" disabled={i === exercises.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown size={15} />
                  </IconButton>
                  <IconButton label={e ? t('Remove {name}', { name: e }) : t('Remove exercise')} className="h-8 w-8 shrink-0" onClick={() => setExercises((xs) => xs.filter((_, k) => k !== i))}>
                    <X size={15} />
                  </IconButton>
                </li>
              ))}
            </ol>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              add()
            }}
          >
            <input
              className="field py-1.5"
              value={adding}
              list={EXERCISE_LIST}
              onChange={(e) => setAdding(e.target.value)}
              placeholder={t('Add an exercise')}
              aria-label={t('New exercise')}
              enterKeyHint="done"
            />
            <Button type="submit" disabled={!adding.trim()}>
              <Plus size={15} /> {t('Add')}
            </Button>
          </form>
        </div>
      </div>
    </Sheet>
  )
}

/* ---------- The workout in progress ---------- */

function Logger({
  draft,
  setDraft,
  workouts,
}: {
  draft: WorkoutDraft
  setDraft: Dispatch<SetStateAction<WorkoutDraft | null>>
  workouts: Workout[]
}) {
  const now = useNow(30_000)
  const [adding, setAdding] = useState('')
  const [focus, setFocus] = useState('')
  const [saving, setSaving] = useState(false)
  const [plates, setPlates] = useState(false)

  const sets = draftSets(draft)
  const volume = totalVolume(sets)
  const minutes = Math.max(0, Math.round((now.getTime() - draft.startedAt) / 60_000))

  const patch = (fn: (d: WorkoutDraft) => WorkoutDraft) => setDraft((d) => (d ? fn(d) : d))
  const patchEx = (i: number, fn: (ex: DraftExercise) => DraftExercise) =>
    patch((d) => ({ ...d, exercises: d.exercises.map((ex, k) => (k === i ? fn(ex) : ex)) }))

  function addExercise() {
    const name = adding.trim()
    if (!name) return
    patch((d) => ({ ...d, exercises: [...d.exercises, { name, sets: [] }] }))
    setAdding('')
  }

  /** Discards the workout at once; Undo brings it back (unless another was started since). */
  function discard() {
    const before = draft
    setDraft(null)
    void stopRest()
    haptic('warning')
    toast(t('Workout discarded.'), { undo: () => changeDraft((cur) => cur ?? before) })
  }

  /** Removes an exercise; one with sets logged can be put back with Undo. */
  function removeExercise(i: number) {
    const ex = draft.exercises[i]
    const startedAt = draft.startedAt
    patch((d) => ({ ...d, exercises: d.exercises.filter((_, k) => k !== i) }))
    if (!ex?.sets.length) return
    haptic('warning')
    toast(ex.name ? t('{name} removed.', { name: ex.name }) : t('Exercise removed.'), {
      undo: () =>
        changeDraft((cur) => (cur && cur.startedAt === startedAt ? { ...cur, exercises: [...cur.exercises.slice(0, i), ex, ...cur.exercises.slice(i)] } : cur)),
    })
  }

  async function finish() {
    if (sets.length === 0 || saving) return
    setSaving(true)
    try {
      const records = newRecords(workouts, sets)
      await saveWorkout({ date: draft.date, name: draft.name, templateId: draft.templateId, sets })
      setDraft(null)
      void stopRest()
      haptic('success')
      if (records.length) {
        toast(
          records.length === 1
            ? t('New record! {record}.', { record: records[0].text })
            : tn(records.length, '{n} new record: {names}.', '{n} new records: {names}.', { names: joinList(records.map((r) => r.exercise)) }),
          { tone: 'success', ms: 7000 },
        )
      } else {
        toast(t('Workout saved.'), { tone: 'success' })
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <section className="card flex items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          <input
            className="w-full rounded-md bg-transparent text-lg font-semibold outline-none focus:ring-2 focus:ring-accent-500/30"
            value={draft.name}
            onChange={(e) => patch((d) => ({ ...d, name: e.target.value }))}
            aria-label={t('Workout name')}
          />
          <p className="text-sm text-slate-500 tabular-nums dark:text-slate-400">
            {formatClock(new Date(draft.startedAt))} · {tn(minutes, '{n} min', '{n} min')} · {tn(sets.length, '{n} set', '{n} sets')}
            {volume > 0 && ` · ${formatKg(Math.round(volume))}`}
          </p>
        </div>
        <Button variant="primary" onClick={() => void finish()} disabled={sets.length === 0 || saving}>
          {t('Finish')}
        </Button>
      </section>

      <RestTimer />

      {draft.exercises.map((ex, i) => (
        <ExerciseCard
          key={i}
          index={i}
          exercise={ex}
          previous={previousSets(workouts, ex.name)}
          focus={focus}
          onChange={(fn) => patchEx(i, fn)}
          onFocusSet={setFocus}
          onRemove={() => removeExercise(i)}
        />
      ))}

      <form
        className="card flex gap-2 p-3"
        onSubmit={(e) => {
          e.preventDefault()
          addExercise()
        }}
      >
        <input
          className="field"
          value={adding}
          list={EXERCISE_LIST}
          onChange={(e) => setAdding(e.target.value)}
          placeholder={t('Add an exercise')}
          aria-label={t('Add an exercise')}
          autoFocus={draft.exercises.length === 0}
          enterKeyHint="done"
        />
        <Button type="submit" disabled={!adding.trim()}>
          <Plus size={15} /> {t('Add')}
        </Button>
      </form>

      <div className="flex items-center justify-between gap-2 pt-1">
        <Button variant="danger" size="sm" onClick={discard}>
          <Trash2 size={14} /> {t('Discard')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setPlates(true)}>
          <Disc3 size={14} /> {t('Plates')}
        </Button>
      </div>
      <p className="text-center text-xs text-slate-400 dark:text-slate-500">{t('Saved on this device as you go.')}</p>
      {plates && <PlatesSheet onClose={() => setPlates(false)} />}
    </div>
  )
}

function ExerciseCard({
  index: i,
  exercise: ex,
  previous,
  focus,
  onChange,
  onFocusSet,
  onRemove,
}: {
  index: number
  exercise: DraftExercise
  previous: WorkoutSet[]
  focus: string
  onChange: (fn: (ex: DraftExercise) => DraftExercise) => void
  onFocusSet: (key: string) => void
  onRemove: () => void
}) {
  const lastSet = ex.sets[ex.sets.length - 1]

  function setAt(j: number, patch: Partial<DraftSet>) {
    onChange((e) => ({ ...e, sets: e.sets.map((s, k) => (k === j ? { ...s, ...patch } : s)) }))
  }

  function addSet() {
    // Same weight as the set before (or as this set last time); reps to fill in.
    const weight = lastSet?.weight ?? (previous[ex.sets.length]?.weight ? String(previous[ex.sets.length].weight) : '')
    onFocusSet(`${i}:${ex.sets.length}`)
    onChange((e) => ({ ...e, sets: [...e.sets, { reps: '', weight }] }))
  }

  return (
    <section className="card p-4">
      <header className="flex items-center gap-2">
        <input
          className="min-w-0 flex-1 rounded-md bg-transparent font-semibold outline-none focus:ring-2 focus:ring-accent-500/30"
          value={ex.name}
          list={EXERCISE_LIST}
          onChange={(e) => onChange((x) => ({ ...x, name: e.target.value }))}
          aria-label={t('Exercise {n} name', { n: i + 1 })}
        />
        <IconButton
          label={ex.name ? t('Remove {name}', { name: ex.name }) : t('Remove exercise')}
          className="-me-2 h-8 w-8 shrink-0"
          onClick={onRemove}
        >
          <X size={16} />
        </IconButton>
      </header>
      {previous.length > 0 && (
        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          <History size={12} className="shrink-0" />
          <span className="truncate">{t('Last time: {sets}', { sets: formatSetsShort(previous) })}</span>
        </p>
      )}

      {ex.sets.length > 0 && (
        <ol className="mt-3 space-y-2">
          {ex.sets.map((s, j) => {
            const hint = previous[j]
            return (
              <li key={j} className="flex items-center gap-2">
                <span className="w-5 shrink-0 text-center text-xs font-semibold text-slate-400 tabular-nums">{formatNumber(j + 1)}</span>
                <input
                  className="field w-16 px-2 py-1.5 text-center tabular-nums"
                  inputMode="numeric"
                  value={s.reps}
                  placeholder={hint ? String(hint.reps) : t('reps')}
                  onChange={(e) => setAt(j, { reps: normalizeDigits(e.target.value).replace(/[^\d]/g, '') })}
                  aria-label={t('Set {n} reps', { n: j + 1 })}
                  autoFocus={focus === `${i}:${j}`}
                />
                <span className="text-xs text-slate-400 dark:text-slate-500">×</span>
                <input
                  className="field w-20 px-2 py-1.5 text-center tabular-nums"
                  inputMode="decimal"
                  value={s.weight}
                  placeholder={hint?.weight ? String(hint.weight) : t('kg')}
                  onChange={(e) => setAt(j, { weight: normalizeDigits(e.target.value).replace(/[^\d.,]/g, '') })}
                  aria-label={t('Set {n} weight in kg', { n: j + 1 })}
                />
                <span className="text-xs text-slate-400 dark:text-slate-500">{t('kg')}</span>
                <IconButton
                  label={t('Remove set {n}', { n: j + 1 })}
                  className="ms-auto h-8 w-8 shrink-0"
                  onClick={() => onChange((e) => ({ ...e, sets: e.sets.filter((_, k) => k !== j) }))}
                >
                  <X size={14} />
                </IconButton>
              </li>
            )
          })}
        </ol>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={addSet}>
          <Plus size={14} /> {t('Add set')}
        </Button>
        {lastSet ? (
          <Button size="sm" onClick={() => onChange((e) => ({ ...e, sets: [...e.sets, { ...lastSet }] }))}>
            <Copy size={14} /> {t('Repeat last set')}
          </Button>
        ) : (
          previous.length > 0 && (
            <Button size="sm" onClick={() => onChange((e) => ({ ...e, sets: previous.map(setToDraft) }))}>
              <History size={14} /> {t('Same as last time')}
            </Button>
          )
        )}
      </div>
    </section>
  )
}
