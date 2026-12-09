import { useState } from 'react'
import { db } from '../../db'
import { Button, Sheet, Toggle, cx } from '../../components/ui'
import { toast } from '../../components/Toast'
import { haptic } from '../../lib/haptics'
import type { Checklist, ChecklistItem, MediaKind } from '../../types'
import { MEDIA_KINDS, alreadyHave, bestMatch, cleanTitle, searchMedia, type MediaResult } from './media'
import { addMedia, kindForList } from './mediaStore'

export interface ListItemToMove {
  item: ChecklistItem
  list: Checklist
}

/**
 * Moves open items from your watch and read lists into Watch & read, looking up each
 * one's cover where the title clearly matches. Undo puts the list items back.
 */
export function MediaImport({ todo, existing, onClose }: { todo: ListItemToMove[]; existing: { kind: MediaKind; title: string; externalId?: string }[]; onClose: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(todo.map((t) => t.item.id)))
  const [kinds, setKinds] = useState<Record<string, MediaKind>>(() => Object.fromEntries(todo.map((t) => [t.item.id, kindForList(t.list.kind as 'watch' | 'read')])))
  const [covers, setCovers] = useState(navigator.onLine)
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null)

  async function move() {
    const chosen = todo.filter((t) => picked.has(t.item.id))
    if (!chosen.length) return
    setProgress({ done: 0, of: chosen.length })
    const added: string[] = []
    const seen = [...existing]
    for (const [i, t] of chosen.entries()) {
      const kind = kinds[t.item.id]
      const { title, year } = cleanTitle(t.item.text)
      let match: MediaResult | undefined
      if (covers && title) {
        try {
          match = bestMatch(await searchMedia(kind, title), title, year)
        } catch {
          /* no cover, no problem */
        }
      }
      const entry = match ?? { kind, title: title || t.item.text, year }
      if (!alreadyHave(seen, { kind, title: entry.title, externalId: match?.externalId ?? '' })) {
        added.push(await addMedia(entry))
        seen.push({ kind, title: entry.title, externalId: match?.externalId })
      }
      setProgress({ done: i + 1, of: chosen.length })
    }
    const items = chosen.map((t) => t.item)
    await db.checklistItems.bulkDelete(items.map((x) => x.id))
    haptic('success')
    toast(`Moved ${chosen.length} to Watch & read`, {
      tone: 'success',
      undo: async () => {
        await db.media.bulkDelete(added)
        await db.checklistItems.bulkPut(items)
      },
    })
    onClose()
  }

  const busy = progress !== null

  return (
    <Sheet
      open
      onClose={busy ? () => undefined : onClose}
      title="Move from your lists"
      footer={
        <>
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <Toggle checked={covers} onChange={setCovers} label="Find covers" disabled={busy} />
            Find covers
          </label>
          <Button variant="primary" disabled={busy || !picked.size} onClick={() => void move()}>
            {busy ? `Moving ${progress.done} of ${progress.of}…` : `Move ${picked.size}`}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">They’ll leave the list and show here with a cover where Hub can find one.</p>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {todo.map(({ item, list }) => {
          const on = picked.has(item.id)
          const kind = kinds[item.id]
          const options: MediaKind[] = list.kind === 'read' ? ['book', 'podcast'] : ['movie', 'tv', 'game']
          return (
            <li key={item.id} className="flex items-center gap-3 py-2">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 accent-accent-600"
                checked={on}
                disabled={busy}
                aria-label={`Move ${item.text}`}
                onChange={() =>
                  setPicked((s) => {
                    const n = new Set(s)
                    if (n.has(item.id)) n.delete(item.id)
                    else n.add(item.id)
                    return n
                  })
                }
              />
              <span className={cx('min-w-0 flex-1', !on && 'opacity-50')}>
                <span className="block truncate">{item.text}</span>
                <span className="block truncate text-xs text-slate-400">From {list.name}</span>
              </span>
              <select
                className="field w-28 shrink-0 py-1 text-sm"
                value={kind}
                disabled={busy || !on}
                aria-label={`Kind for ${item.text}`}
                onChange={(e) => setKinds((k) => ({ ...k, [item.id]: e.target.value as MediaKind }))}
              >
                {options.map((o) => (
                  <option key={o} value={o}>
                    {MEDIA_KINDS[o].label}
                  </option>
                ))}
              </select>
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}
