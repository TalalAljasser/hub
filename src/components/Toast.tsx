import { useEffect, useState } from 'react'
import { db } from '../db'
import { haptic } from '../lib/haptics'
import { cx } from './ui'

/**
 * Little messages at the bottom ("Task deleted · Undo"). Call toast() from anywhere;
 * <Toaster /> (mounted once in App) shows them.
 */

export interface ToastOptions {
  /** Shows an Undo button that runs this. */
  undo?: () => void | Promise<void>
  tone?: 'default' | 'success' | 'error'
  /** How long it stays, ms (default 5s, 7s with Undo). */
  ms?: number
}

interface ToastItem extends ToastOptions {
  id: number
  text: string
}

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<(t: ToastItem[]) => void>()

function emit() {
  for (const l of listeners) l(items)
}

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id)
  emit()
}

export function toast(text: string, opts: ToastOptions = {}): void {
  const id = nextId++
  items = [...items.slice(-2), { id, text, ...opts }]
  emit()
  setTimeout(() => dismiss(id), opts.ms ?? (opts.undo ? 7000 : 5000))
}

/** Deletes rows and offers Undo, which puts them back exactly as they were. */
export async function removeWithUndo(table: string, ids: string | string[], text: string): Promise<void> {
  const keys = Array.isArray(ids) ? ids : [ids]
  const t = db.table(table)
  const rows = (await t.bulkGet(keys)).filter((r): r is object => !!r)
  await t.bulkDelete(keys)
  haptic('warning')
  toast(text, { undo: () => t.bulkPut(rows).then(() => undefined) })
}

export function Toaster() {
  const [list, setList] = useState<ToastItem[]>(items)
  useEffect(() => {
    listeners.add(setList)
    return () => void listeners.delete(setList)
  }, [])
  if (!list.length) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]" aria-live="polite">
      {list.map((t) => (
        <div
          key={t.id}
          role="status"
          className={cx(
            'animate-toast pointer-events-auto flex max-w-md items-center gap-3 rounded-xl px-4 py-2.5 text-sm shadow-lg',
            t.tone === 'error' ? 'bg-rose-600 text-white' : t.tone === 'success' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900',
          )}
        >
          <span className="min-w-0 flex-1">{t.text}</span>
          {t.undo && (
            <button
              type="button"
              className="shrink-0 font-semibold underline-offset-2 hover:underline"
              onClick={() => {
                dismiss(t.id)
                haptic()
                void Promise.resolve(t.undo?.()).catch((e: unknown) => toast(e instanceof Error ? e.message : 'Couldn’t undo', { tone: 'error' }))
              }}
            >
              Undo
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
