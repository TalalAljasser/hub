import { Toggle } from '../../components/ui'
import { APP_NAME } from '../../config'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import { useSetting } from '../../lib/hooks'
import { DEFAULT_PUSH, PUSH_CONFIGURED, type PushState } from '../../lib/push'

/** A hint under reminder switches when notifications aren't on for this device. */
export function ReminderNote() {
  const [push] = useSetting<PushState>('push', DEFAULT_PUSH)
  if (!PUSH_CONFIGURED) return <p className="text-xs text-slate-500 dark:text-slate-400">{t('Notifications aren’t set up in this copy of {app}.', { app: APP_NAME })}</p>
  if (push.on) return null
  return <p className="text-xs text-slate-500 dark:text-slate-400">{t('To get these as notifications here, turn on reminders in Settings → Notifications.')}</p>
}

/** A setting with a title, a short description and a switch. */
export function ToggleLine({ title, desc, checked, onChange }: { title: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{desc}</p>
      </div>
      <Toggle
        label={title}
        checked={checked}
        onChange={(v) => {
          haptic()
          onChange(v)
        }}
      />
    </div>
  )
}
