import { useState } from 'react'
import { Field } from '../../components/ui'
import { readAmount } from './food'
import { useNutritionPrefs } from './foodStore'

/** Water, calorie and protein goals (in the Food tab and in Settings). */
export function FoodGoals() {
  const [prefs, setPrefs] = useNutritionPrefs()
  return (
    <div className="grid grid-cols-3 gap-3">
      <GoalInput key={`w${prefs.waterGoal}`} label="Water (ml)" value={prefs.waterGoal} min={250} onSave={(n) => void setPrefs({ waterGoal: n || 2000 })} />
      <GoalInput key={`c${prefs.calorieGoal}`} label="Calories" value={prefs.calorieGoal} placeholder="None" onSave={(n) => void setPrefs({ calorieGoal: n })} />
      <GoalInput key={`p${prefs.proteinGoal}`} label="Protein (g)" value={prefs.proteinGoal} placeholder="None" onSave={(n) => void setPrefs({ proteinGoal: n })} />
    </div>
  )
}

function GoalInput({ label, value, placeholder, min = 0, onSave }: { label: string; value: number; placeholder?: string; min?: number; onSave: (n: number) => void }) {
  const [text, setText] = useState(value ? String(value) : '')
  return (
    <Field label={label}>
      <input
        className="field"
        inputMode="numeric"
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))}
        onBlur={() => {
          const n = readAmount(text) ?? 0
          const v = n && n < min ? min : n
          setText(v ? String(v) : '')
          if (v !== value) onSave(v)
        }}
      />
    </Field>
  )
}
