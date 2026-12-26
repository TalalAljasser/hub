import { addDays } from 'date-fns'
import { AlarmClockOff } from 'lucide-react'
import { useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, Sheet } from '../../components/ui'
import { t } from '../../i18n'
import { fromKey, toKey, todayKey } from '../../lib/dates'
import { useNow } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { unsnoozeTask } from '../../store'
import type { Task } from '../../types'
import { dayWords, snoozeWithUndo } from './actions'
import { isSnoozed, snoozeChoices, snoozeFloor, snoozeNote } from './logic'

/** Tomorrow / the weekend / next week / a date you pick. */
export function SnoozeOptions({ task, onPick, onUnsnooze }: { task: Task; onPick: (day: string) => void; onUnsnooze?: () => void }) {
  const [profile] = useProfile()
  const [date, setDate] = useState('')
  const now = useNow(60_000)
  const today = todayKey(now)
  const choices = snoozeChoices(task, now, profile.country)
  // On or before its due date, a pick would change nothing.
  const floor = snoozeFloor(task, today)
  const valid = !!date && date > floor

  return (
    <div className="space-y-3">
      {choices.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {choices.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onPick(c.day)}
              className="flex flex-col items-start rounded-xl border border-slate-200 px-3 py-2 text-start transition hover:border-accent-500 hover:bg-accent-50 active:scale-[0.98] dark:border-slate-700 dark:hover:bg-accent-500/10"
            >
              <span className="text-sm font-medium">{c.label}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{c.when}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <input
          type="date"
          className="field"
          min={toKey(addDays(fromKey(floor), 1))}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label={t('Pick a date')}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (valid) onPick(date)
          }}
        />
        <Button className="shrink-0" onClick={() => valid && onPick(date)} disabled={!valid}>
          {t('Snooze')}
        </Button>
      </div>
      {onUnsnooze && isSnoozed(task, today) && (
        <Button size="sm" variant="ghost" onClick={onUnsnooze}>
          <AlarmClockOff size={14} /> {t('Unsnooze (snoozed until {day})', { day: dayWords(task.snoozedUntil!) })}
        </Button>
      )}
    </div>
  )
}

/** The snooze menu from a long press, right-click or the row's clock button. */
export function SnoozeSheet({ task, onClose }: { task: Task; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={t('Snooze')}>
      <p className="mb-3 truncate text-sm font-medium">{task.title}</p>
      <SnoozeOptions
        task={task}
        onPick={(day) => {
          void snoozeWithUndo(task, day)
          onClose()
        }}
        onUnsnooze={async () => {
          await unsnoozeTask(task.id)
          toast(t('Unsnoozed'))
          onClose()
        }}
      />
      <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">{snoozeNote(task)}</p>
    </Sheet>
  )
}
