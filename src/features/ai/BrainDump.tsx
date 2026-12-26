import { Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db } from '../../db'
import { toast } from '../../components/Toast'
import { Button, Sheet } from '../../components/ui'
import { t, tn } from '../../i18n'
import { aiJson, clip, nowForAi } from '../../lib/ai'
import { todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useDictation } from '../../lib/mail'
import { createDrafts } from './create'
import { parseDump, type Draft } from './items'
import { AddSelected, AiNotReady, DraftList, ErrorNote, TalkBox, Thinking } from './parts'
import { aiErrorText, useAiState } from './status'

/** Brain dump: say or type everything, Claude sorts it into tasks, events, ideas and email drafts to check. */
export function BrainDumpSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = useAiState(open)
  const [text, setText] = useState('')
  const [drafts, setDrafts] = useState<Draft[] | null>(null)
  const [busy, setBusy] = useState<'sort' | 'add' | null>(null)
  const [error, setError] = useState('')
  const dictation = useDictation((heard) => setText((cur) => (cur ? `${cur.replace(/\s+$/, '')} ${heard}` : heard)))
  // While talking, the words still being recognised count too.
  const said = dictation.listening && dictation.interim ? `${text} ${dictation.interim}`.trim() : text

  // The sheet stays mounted when closed (however it was closed): don't leave the mic on.
  const stopTalking = dictation.stop
  useEffect(() => {
    if (!open) stopTalking()
  }, [open, stopTalking])

  function close() {
    if (busy === 'sort') return
    onClose()
  }

  async function sort() {
    if (!said.trim()) return
    haptic()
    dictation.cancel()
    setText(said)
    setBusy('sort')
    setError('')
    try {
      const lists = (await db.lists.toArray()).filter((l) => !l.archived).map((l) => l.name)
      const raw = await aiJson<unknown>({
        feature: 'dump',
        data: { now: nowForAi(), lists: lists.slice(0, 200).map((l) => clip(l, 80)), text: clip(said, 12_000) },
      })
      const found = parseDump(raw, todayKey())
      if (!found.length) setError(t('Claude didn’t find anything to add. Try saying a bit more.'))
      setDrafts(found.length ? found : null)
    } catch (e) {
      setError(aiErrorText(e))
    } finally {
      setBusy(null)
    }
  }

  async function add() {
    if (!drafts) return
    setBusy('add')
    setError('')
    try {
      const { text: done, undo } = await createDrafts(drafts)
      haptic('success')
      toast(done, { tone: 'success', undo })
      setText('')
      setDrafts(null)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t add them. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title={t('Brain dump')}
      footer={
        drafts ? (
          <>
            <Button variant="ghost" onClick={() => setDrafts(null)} disabled={!!busy}>
              {t('Back')}
            </Button>
            <AddSelected drafts={drafts} busy={busy === 'add'} onAdd={() => void add()} />
          </>
        ) : (
          <>
            <span className="text-xs text-slate-400">{said.trim() ? tn(said.trim().split(/\s+/).length, '{n} word', '{n} words') : ''}</span>
            <Button variant="primary" onClick={() => void sort()} disabled={!!busy || !said.trim() || state !== 'ready'}>
              <Sparkles size={16} /> {t('Sort it out')}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-3">
        <AiNotReady state={state} />
        {drafts ? (
          <>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('Here’s what Claude found. Untick anything you don’t want and fix anything that’s off, then add them.')}</p>
            <DraftList drafts={drafts} onChange={setDrafts} />
          </>
        ) : (
          <>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('Get everything off your mind: things to do, plans, ideas, emails to send. Ramble as much as you like; Claude sorts it into tasks, events, ideas and drafts for you to check.')}
            </p>
            <TalkBox
              value={text}
              onChange={setText}
              dictation={dictation}
              disabled={busy === 'sort'}
              rows={8}
              placeholder={t('e.g. “need to finish the essay by friday 5pm, dentist next tuesday at 3, buy milk, idea for a podcast about cooking, email sam about the trip dates”')}
            />
            {busy === 'sort' && <Thinking text={t('Sorting it out…')} />}
          </>
        )}
        {error && <ErrorNote text={error} onRetry={drafts ? undefined : () => void sort()} />}
      </div>
    </Sheet>
  )
}
