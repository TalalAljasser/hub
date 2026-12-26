import { Timer, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, IconButton } from '../../components/ui'
import { db } from '../../db'
import { formatNumber, t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import { useSetting } from '../../lib/hooks'
import { scheduleOnce } from '../../lib/push'

/** On this device only, so it survives closing the app mid-rest. */
interface RestSetting {
  /** When the rest ends, ms; 0 = not resting */
  endsAt: number
  /** Last length used, seconds */
  length: number
}

const KEY = 'rest-timer'
const CHOICES = [60, 90, 120, 180]
const clock = (s: number) => `${formatNumber(Math.floor(s / 60))}:${formatNumber(s % 60, { minimumIntegerDigits: 2 })}`

function notify(endsAt: number) {
  void scheduleOnce(
    KEY,
    endsAt ? { at: endsAt, title: t('Rest over'), body: t('Time for your next set.'), url: '#/health?tab=workouts', tag: KEY } : null,
  )
}

/** Ends a rest and its notification (the workout was finished or discarded). The last length stays. */
export async function stopRest(): Promise<void> {
  notify(0)
  await db.kv
    .where('key')
    .equals(KEY)
    .modify((row) => {
      row.value = { ...(row.value as RestSetting), endsAt: 0 }
    })
}

/** A rest timer between sets: buzzes when it's time, and sends a notification if the phone is locked. */
export function RestTimer() {
  const [rest, setRest, loaded] = useSetting<RestSetting>(KEY, { endsAt: 0, length: 90 })
  const [now, setNow] = useState(() => Date.now())
  const running = rest.endsAt > 0
  const left = Math.max(0, Math.ceil((rest.endsAt - now) / 1000))

  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [running])

  useEffect(() => {
    if (!loaded || !running || now < rest.endsAt) return
    void setRest({ endsAt: 0 })
    // Only buzz if it ended just now (not when coming back long after).
    if (now - rest.endsAt < 60_000) {
      haptic('success')
      toast(t('Rest over. Time for your next set.'), { tone: 'success' })
    }
  }, [loaded, running, now, rest.endsAt, setRest])

  function start(seconds: number) {
    haptic()
    const endsAt = Date.now() + seconds * 1000
    setNow(Date.now())
    void setRest({ endsAt, length: seconds })
    notify(endsAt)
  }

  function nudge(seconds: number) {
    const endsAt = Math.max(Date.now() + 1000, rest.endsAt + seconds * 1000)
    void setRest({ endsAt })
    notify(endsAt)
  }

  function stop() {
    haptic()
    void setRest({ endsAt: 0 })
    notify(0)
  }

  return (
    <section className="card flex flex-wrap items-center gap-2 p-3">
      <Timer size={18} className="shrink-0 text-slate-400" />
      {running ? (
        <>
          <span className="min-w-14 text-2xl font-bold tabular-nums" role="timer" aria-live="off">
            {clock(left)}
          </span>
          <div className="ms-auto flex items-center gap-1.5">
            <Button size="sm" onClick={() => nudge(-15)} aria-label={t('{n} seconds less', { n: 15 })}>
              {t('−{n}s', { n: 15 })}
            </Button>
            <Button size="sm" onClick={() => nudge(15)} aria-label={t('{n} seconds more', { n: 15 })}>
              {t('+{n}s', { n: 15 })}
            </Button>
            <IconButton label={t('Stop rest timer')} className="h-8 w-8" onClick={stop}>
              <X size={15} />
            </IconButton>
          </div>
        </>
      ) : (
        <>
          <span className="text-sm font-medium">{t('Rest')}</span>
          <div className="ms-auto flex flex-wrap gap-1.5">
            {CHOICES.map((s) => (
              <Button key={s} size="sm" variant={s === rest.length ? 'primary' : 'subtle'} onClick={() => start(s)}>
                {clock(s)}
              </Button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
