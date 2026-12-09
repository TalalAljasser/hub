import { Sparkles } from 'lucide-react'
import { Card, Toggle } from '../../components/ui'
import type { ReactNode } from 'react'
import { AI_STATE_TEXT, useAiPrefs, useAiState } from './status'

/** Settings: is Claude available, and which automatic AI extras are on. */
export function AiCard() {
  const state = useAiState()
  const [prefs, setPrefs] = useAiPrefs()
  return (
    <Card title="AI (Claude)" icon={<Sparkles size={16} className="text-violet-500" />}>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {state === 'checking' ? 'Checking…' : state === 'ready' ? 'Claude is ready. Ask Hub, Brain dump, Snap, Plan my day and the weekly review all work.' : AI_STATE_TEXT[state]}
      </p>
      <div className="mt-3 space-y-3">
        <Row title="Morning brief" hint="A few lines about your day on the hub each morning, written once a day.">
          <Toggle label="Morning brief" checked={prefs.brief} onChange={(brief) => void setPrefs({ brief })} />
        </Row>
        <Row title="Sort my inbox" hint="Sorts new emails into Needs reply, FYI and Newsletters from the sender, subject and preview, and sums up a long email (or finds its deadline) when you open it, which sends its text.">
          <Toggle label="Sort my inbox" checked={prefs.mail} onChange={(mail) => void setPrefs({ mail })} />
        </Row>
      </div>
      <p className="mt-3 text-xs text-slate-400">Only what each feature needs is sent to Claude, through your own Hub server. Shop names from imported payments are sent too, so they’re filed under a category. Nothing else is added or changed until you say so.</p>
    </Card>
  )
}

function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  )
}
