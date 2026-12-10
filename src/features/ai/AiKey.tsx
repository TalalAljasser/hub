import { ExternalLink, KeyRound } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui'
import { APP_NAME } from '../../config'
import { t } from '../../i18n'
import { AI_KEY_URL, removeAiKey, saveAiKey } from '../../lib/ai'
import { serverStatus, useServerStatus } from '../profile/providers'
import { aiErrorText, checkAi } from './status'
import { ErrorNote } from './parts'

/*
 * The user's own Claude API key. Hub's AI runs on their own Anthropic account: they paste a
 * key here, the server checks it with Anthropic and keeps it encrypted, and only their own
 * requests use it. The key is never shown again, only its last four characters.
 */

const LINK = 'inline-flex items-center gap-1 font-medium text-accent-700 underline-offset-2 hover:underline dark:text-accent-400'

/** After a key is added or removed: the server's answer and the AI state, asked again. */
async function refresh() {
  await serverStatus(true)
  await checkAi(true)
}

/** Paste a key and save it. Shown in Settings → AI and wherever AI is used without one. */
export function AiKeyForm() {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!key.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await saveAiKey(key)
      setKey('')
      await refresh()
    } catch (err) {
      setError(aiErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <form className="flex gap-2" onSubmit={(e) => void submit(e)}>
        <input
          type="password"
          className="field min-w-0 flex-1 font-mono"
          dir="ltr"
          placeholder="sk-ant-…"
          aria-label={t('Claude API key')}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={!key.trim() || busy}>
          {busy ? t('Checking…') : t('Save')}
        </Button>
      </form>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {t('Make one in the Claude Console under API keys, then paste it here. You pay Anthropic for what you use; {app} adds nothing.', { app: APP_NAME })}{' '}
        <a className={LINK} href={AI_KEY_URL} target="_blank" rel="noopener noreferrer">
          {t('Get a key')} <ExternalLink size={12} />
        </a>
      </p>
      {error && <ErrorNote text={error} />}
    </div>
  )
}

/** Settings: which key this account's AI runs on, with a way to add, replace or remove it. */
export function AiKeySetting() {
  const status = useServerStatus(true)
  const [replacing, setReplacing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (status?.aiKey === 'server') {
    return <p className="text-xs text-slate-500 dark:text-slate-400">{t('Your AI runs on the {app} server’s own Claude key.', { app: APP_NAME })}</p>
  }

  const remove = async () => {
    setBusy(true)
    setError('')
    try {
      await removeAiKey()
      await refresh()
      setReplacing(false)
    } catch (err) {
      setError(aiErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (status?.aiKey === 'own' && !replacing) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm">
            <KeyRound size={15} className="shrink-0 text-violet-500" />
            <span>
              {t('Your Claude API key')} <span className="font-mono text-slate-500 dark:text-slate-400" dir="ltr">…{status.aiKeyHint}</span>
            </span>
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setReplacing(true)}>
              {t('Replace')}
            </Button>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => void remove()}>
              {t('Remove')}
            </Button>
          </div>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('It’s kept encrypted on the {app} server and only used for your own AI requests. Removing it turns AI off on all your devices.', { app: APP_NAME })}</p>
        {error && <ErrorNote text={error} />}
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{t('Your Claude API key')}</p>
      <AiKeyForm />
      {replacing && (
        <Button size="sm" variant="ghost" onClick={() => setReplacing(false)}>
          {t('Cancel')}
        </Button>
      )}
    </div>
  )
}
