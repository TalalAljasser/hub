import { useState } from 'react'
import { Field } from '../../components/ui'
import { t } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { readAmount } from './food'
import { useNutritionPrefs } from './foodStore'

/** Water, calorie and protein goals (in the Food tab and in Settings). */
export function FoodGoals() {
  const [prefs, setPrefs] = useNutritionPrefs()
  return (
    <div className="grid grid-cols-3 gap-3">
      <GoalInput key={`w${prefs.waterGoal}`} label={t('Water (ml)')} value={prefs.waterGoal} min={250} blank={2000} onSave={(n) => void setPrefs({ waterGoal: n })} />
      <GoalInput key={`c${prefs.calorieGoal}`} label={t('Calories')} value={prefs.calorieGoal} placeholder={t('None')} onSave={(n) => void setPrefs({ calorieGoal: n })} />
      <GoalInput key={`p${prefs.proteinGoal}`} label={t('Protein (g)')} value={prefs.proteinGoal} placeholder={t('None')} onSave={(n) => void setPrefs({ proteinGoal: n })} />
    </div>
  )
}

function GoalInput({ label, value, placeholder, min = 0, blank = 0, onSave }: { label: string; value: number; placeholder?: string; min?: number; blank?: number; onSave: (n: number) => void }) {
  const [text, setText] = useState(value ? String(value) : '')
  return (
    <Field label={label}>
      <input
        className="field"
        inputMode="numeric"
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(normalizeDigits(e.target.value).replace(/[^\d]/g, ''))}
        onBlur={() => {
          const n = readAmount(text) ?? 0
          // A cleared box shows what will be used, even when that's what was saved already.
          const v = !n ? blank : Math.max(n, min)
          setText(v ? String(v) : '')
          if (v !== value) onSave(v)
        }}
      />
    </Field>
  )
}
