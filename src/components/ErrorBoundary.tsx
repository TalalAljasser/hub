import { AlertTriangle } from 'lucide-react'
import { Component, type ReactNode } from 'react'
import { APP_NAME } from '../config'
import { t } from '../i18n'
import { reportCrash } from '../lib/crash'
import { Button } from './ui'

/**
 * Catches a crash in part of the app so the rest keeps working. `fallback` gets the
 * error and a retry (which renders the children again).
 */
export class ErrorBoundary extends Component<
  { children: ReactNode; fallback: (error: Error, retry: () => void) => ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }
  componentDidCatch(e: unknown) {
    console.error('Hub caught a crash:', e)
    reportCrash(e)
  }
  render() {
    return this.state.error ? this.props.fallback(this.state.error, () => this.setState({ error: null })) : this.props.children
  }
}

/** What a section shows instead of crashing the app. */
export function SectionCrashed({ name, error, retry, onClose }: { name: string; error: Error; retry: () => void; onClose: () => void }) {
  return (
    <div className="card mx-auto mt-6 max-w-md p-5 text-center">
      <span className="mx-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
        <AlertTriangle size={22} />
      </span>
      <h2 className="mt-3 font-semibold">{t('{name} hit a problem', { name })}</h2>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('Your data is safe. Try again, or go back to the hub.')}</p>
      <p className="mt-3 rounded-lg bg-slate-100 px-2 py-1.5 font-mono text-xs break-words text-slate-500 dark:bg-slate-800 dark:text-slate-400">{error.message}</p>
      <div className="mt-4 flex justify-center gap-2">
        <Button onClick={retry}>{t('Try again')}</Button>
        <Button variant="primary" onClick={onClose}>
          {t('Back to hub')}
        </Button>
      </div>
    </div>
  )
}

/** Last resort for the whole app: offer a reload instead of a blank screen. */
export function AppCrashed({ error }: { error: Error }) {
  return (
    <div className="pt-safe mx-auto max-w-md px-6 pt-24 text-center">
      <h1 className="text-xl font-bold">{t('{app} hit a problem', { app: APP_NAME })}</h1>
      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t('Your data is safe on this device.')}</p>
      <p className="mt-3 rounded-lg bg-slate-100 px-2 py-1.5 font-mono text-xs break-words text-slate-500 dark:bg-slate-800 dark:text-slate-400">{error.message}</p>
      <div className="mt-4 flex justify-center">
        <Button
          variant="primary"
          onClick={() => {
            location.hash = ''
            location.reload()
          }}
        >
          {t('Reload {app}', { app: APP_NAME })}
        </Button>
      </div>
    </div>
  )
}
