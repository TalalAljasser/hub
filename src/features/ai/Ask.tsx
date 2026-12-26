import { ArrowUp, MessageCirclePlus, Mic, Sparkles, Square as StopIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, IconButton, Sheet, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { t } from '../../i18n'
import { aiJson, clip } from '../../lib/ai'
import { haptic } from '../../lib/haptics'
import type { Go } from '../../lib/hooks'
import { useDictation } from '../../lib/mail'
import { useProfile, type Profile } from '../../lib/profile'
import { gatherAsk } from './gather'
import { APP_LINKS, allowedLinks, cleanLinks, linksForAi, openLink, type LinkId } from './links'
import { AiNotReady, ErrorNote, Thinking } from './parts'
import { aiErrorText, useAiState } from './status'

interface Turn {
  id: number
  role: 'user' | 'assistant'
  text: string
  links?: LinkId[]
  /** An answer that failed; shows the error and Try again. */
  error?: boolean
}

const CONTEXT_TTL = 5 * 60_000

function starters(p: Profile): string[] {
  return [
    t('What’s on this week?'),
    t('What should I focus on today?'),
    t('How’s my spending this month compared with last?'),
    p.student ? t('When’s my next exam, and what’s due before it?') : t('What’s overdue?'),
    t('Which habits am I keeping up?'),
    t('Whose birthday is coming up?'),
  ]
}

let nextId = 1

/** "Ask Hub": ask anything about your own data, with follow-ups. `initial` asks straight away. */
export function AskSheet({ open, onClose, go, initial }: { open: boolean; onClose: () => void; go: Go; initial?: string }) {
  const state = useAiState(open)
  const [profile] = useProfile()
  const [turns, setTurns] = useState<Turn[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const context = useRef<{ text: string; at: number } | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const asked = useRef('')
  const dictation = useDictation((heard) => setInput((cur) => (cur ? `${cur.replace(/\s+$/, '')} ${heard}` : heard)))
  const dropTalking = dictation.cancel
  const shown = dictation.listening && dictation.interim ? `${input} ${dictation.interim}`.trim() : input
  const { faith, student, whoop } = profile

  const ask = useCallback(
    async (question: string, history: Turn[]) => {
      const q = question.trim()
      if (!q) return
      // What was heard is in the question already, so it mustn't land in the box again.
      dropTalking()
      const mine: Turn = { id: nextId++, role: 'user', text: q }
      const base = [...history, mine]
      setTurns(base)
      setInput('')
      setBusy(true)
      try {
        if (!context.current || Date.now() - context.current.at > CONTEXT_TTL) context.current = { text: await gatherAsk(new Date()), at: Date.now() }
        const allowed = allowedLinks({ faith, student, whoop })
        const earlier = history
          .filter((turn) => !turn.error)
          .slice(-8)
          .map((turn) => `${turn.role === 'user' ? 'User' : 'Assistant'}: ${turn.text}`)
          .join('\n\n')
        const res = await aiJson<{ answer?: unknown; links?: unknown }>({
          feature: 'ask',
          data: {
            hub_data: clip(context.current.text, 80_000),
            links: linksForAi(allowed),
            // The most recent part of the conversation, when it's long.
            conversation: earlier.slice(-16_000),
            question: clip(q, 2000),
          },
        })
        const answer = typeof res.answer === 'string' && res.answer.trim() ? res.answer.trim() : t('Sorry, I couldn’t work that out. Try asking another way.')
        setTurns([...base, { id: nextId++, role: 'assistant', text: answer, links: cleanLinks(res.links, allowed) }])
      } catch (e) {
        setTurns([...base, { id: nextId++, role: 'assistant', text: aiErrorText(e), error: true }])
      } finally {
        setBusy(false)
      }
    },
    [faith, student, whoop, dropTalking],
  )

  // Opened with a question: start a fresh chat and ask it straight away.
  useEffect(() => {
    if (!open) {
      asked.current = ''
      return
    }
    const q = initial?.trim()
    if (!q || state !== 'ready' || asked.current === q) return
    asked.current = q
    context.current = null
    void ask(q, [])
  }, [open, initial, state, ask])

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [turns, busy])

  function retry() {
    const lastUser = [...turns].reverse().find((turn) => turn.role === 'user')
    if (!lastUser) return
    const idx = turns.lastIndexOf(lastUser)
    void ask(lastUser.text, turns.slice(0, idx))
  }

  function submit() {
    if (!shown.trim() || busy || state !== 'ready') return
    haptic()
    void ask(shown, turns)
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        dictation.stop()
        onClose()
      }}
      title={t('Ask {app}', { app: APP_NAME })}
      footer={
        <form
          className="flex w-full items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          {turns.length > 0 && (
            <IconButton
              label={t('New chat')}
              onClick={() => {
                setTurns([])
                context.current = null
              }}
              disabled={busy}
            >
              <MessageCirclePlus size={18} />
            </IconButton>
          )}
          <div className="relative min-w-0 flex-1">
            <input
              className="field pe-11"
              value={shown}
              onChange={(e) => setInput(e.target.value)}
              placeholder={turns.length ? t('Ask a follow-up…') : t('Ask about your plans, money, habits…')}
              aria-label={t('Your question')}
              enterKeyHint="send"
              disabled={state !== 'ready' && state !== 'checking'}
            />
            {dictation.supported && (
              <button
                type="button"
                onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}
                aria-label={dictation.listening ? t('Stop listening') : t('Talk')}
                className={cx(
                  'absolute top-1/2 end-1.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full transition',
                  dictation.listening ? 'animate-pulse bg-rose-500 text-white' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700',
                )}
              >
                {dictation.listening ? <StopIcon size={12} fill="currentColor" /> : <Mic size={16} />}
              </button>
            )}
          </div>
          <button
            type="submit"
            aria-label={t('Ask')}
            disabled={!shown.trim() || busy || state !== 'ready'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-600 text-white transition hover:bg-accent-700 disabled:opacity-50"
          >
            <ArrowUp size={18} />
          </button>
        </form>
      }
    >
      <div className="space-y-3">
        <AiNotReady state={state} />
        {turns.length === 0 && !busy && (
          <div className="py-2">
            <p className="flex items-center gap-2 font-medium">
              <Sparkles size={16} className="text-violet-500" /> {t('Ask anything about your own {app}', { app: APP_NAME })}
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('Answers come from what’s saved in {app}: your calendar, tasks, money, habits, journal and more.', { app: APP_NAME })}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {starters(profile).map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={state !== 'ready'}
                  onClick={() => {
                    haptic()
                    void ask(s, [])
                  }}
                  className="rounded-full bg-violet-50 px-3 py-1.5 text-start text-sm text-violet-800 transition hover:bg-violet-100 disabled:opacity-50 dark:bg-violet-500/10 dark:text-violet-200 dark:hover:bg-violet-500/20"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn) =>
          turn.role === 'user' ? (
            <div key={turn.id} className="flex justify-end">
              <p className="max-w-[85%] rounded-2xl rounded-ee-md bg-accent-600 px-3.5 py-2 text-sm whitespace-pre-wrap text-white">{turn.text}</p>
            </div>
          ) : turn.error ? (
            <ErrorNote key={turn.id} text={turn.text} onRetry={turn === turns[turns.length - 1] && !busy ? retry : undefined} />
          ) : (
            <div key={turn.id} className="max-w-[92%]">
              <p className="rounded-2xl rounded-es-md bg-slate-100 px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap dark:bg-slate-800">{turn.text}</p>
              {!!turn.links?.length && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {turn.links.map((l) => (
                    <Button
                      key={l}
                      size="sm"
                      onClick={() => {
                        haptic()
                        onClose()
                        openLink(go, l)
                      }}
                    >
                      {t('Open {name}', { name: t(APP_LINKS[l].label) })}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          ),
        )}
        {busy && <Thinking />}
        <div ref={end} />
      </div>
    </Sheet>
  )
}
