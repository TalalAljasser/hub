import { Field } from '../../components/ui'
import { useGoals } from './data'

/** "Counts towards" picker for a task's or project's sheet; hidden until there's a goal. */
export function GoalSelect({ value, onChange }: { value?: string; onChange: (id: string | undefined) => void }) {
  const goals = useGoals()
  const shown = goals.filter((g) => !g.done || g.id === value)
  if (!shown.length) return null
  return (
    <Field label="Counts towards">
      <select className="field" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">No goal</option>
        {shown.map((g) => (
          <option key={g.id} value={g.id}>
            {g.title}
            {g.done ? ' (achieved)' : ''}
          </option>
        ))}
      </select>
    </Field>
  )
}
