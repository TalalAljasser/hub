import { useEffect, useRef, useState } from 'react'
import { db } from '../db'
import { t } from '../i18n'
import { haptic } from '../lib/haptics'
import { cx, reducedMotion } from './ui'

/**
 * Little messages at the bottom ("Task deleted · Undo"). Call toast() from anywhere;
 * <Toaster /> (mounted once in App) shows them. Swipe one away to dismiss it.
 */

export interface ToastOptions {
  /** Shows an Undo button that runs this. */
  undo?: () => void | Promise<void>
  /** Another button, e.g. { label: 'Open', run: () => go('tasks') }. */
  action?: { label: string; run: () => void }
  tone?: 'default' | 'success' | 'error'
  /** How long it stays, ms (default 5s, 7s with Undo). */
  ms?: number
}

interface ToastItem extends ToastOptions {
  id: number
  text: string
  leaving?: boolean
}

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<(t: ToastItem[]) => void>()
const LEAVE_MS = 160

function emit() {
  for (const l of listeners) l(items)
}

function dismiss(id: number) {
  if (!items.some((t) => t.id === id && !t.leaving)) return
  items = items.map((t) => (t.id === id ? { ...t, leaving: true } : t))
  emit()
  setTimeout(
    () => {
      items = items.filter((t) => t.id !== id)
      emit()
    },
    reducedMotion() ? 0 : LEAVE_MS,
  )
}

export function toast(text: string, opts: ToastOptions = {}): void {
  const id = nextId++
  // At most three at once; the oldest goes first.
  const live = items.filter((t) => !t.leaving)
  if (live.length >= 3) dismiss(live[0].id)
  items = [...items, { id, text, ...opts }]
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
        <ToastView key={t.id} item={t} />
      ))}
    </div>
  )
}

function ToastView({ item }: { item: ToastItem }) {
  const [dx, setDx] = useState(0)
  const start = useRef<{ x: number; id: number } | null>(null)
  const run = (fn: () => void | Promise<void>) => {
    dismiss(item.id)
    haptic()
    void Promise.resolve()
      .then(fn)
      .catch((e: unknown) => toast(e instanceof Error ? e.message : t('Couldn’t do that'), { tone: 'error' }))
  }
  return (
    <div
      role="status"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return
        start.current = { x: e.clientX, id: e.pointerId }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => start.current?.id === e.pointerId && setDx(e.clientX - start.current.x)}
      onPointerUp={() => {
        start.current = null
        if (Math.abs(dx) > 70) dismiss(item.id)
        else setDx(0)
      }}
      onPointerCancel={() => {
        start.current = null
        setDx(0)
      }}
      style={dx ? { transform: `translateX(${dx}px)`, opacity: Math.max(0.2, 1 - Math.abs(dx) / 220) } : undefined}
      className={cx(
        'pointer-events-auto flex w-full max-w-md touch-pan-y items-center gap-3 rounded-2xl px-4 py-3 text-sm shadow-lg ring-1 ring-black/5 select-none md:w-auto md:min-w-72',
        item.leaving ? 'animate-toast-out' : 'animate-toast',
        !dx && 'transition-[transform,opacity] duration-200',
        item.tone === 'error'
          ? 'bg-rose-600 text-white'
          : item.tone === 'success'
            ? 'bg-emerald-600 text-white'
            : 'bg-slate-900/95 text-white backdrop-blur dark:bg-slate-100/95 dark:text-slate-900',
      )}
    >
      <span className="min-w-0 flex-1">{item.text}</span>
      {item.action && (
        <button type="button" className="shrink-0 rounded-md px-1.5 py-0.5 font-semibold opacity-80 transition hover:opacity-100 active:scale-95" onClick={() => run(item.action!.run)}>
          {item.action.label}
        </button>
      )}
      {item.undo && (
        <button type="button" className="shrink-0 rounded-md px-1.5 py-0.5 font-semibold underline-offset-2 transition hover:underline active:scale-95" onClick={() => run(item.undo!)}>
          {t('Undo')}
        </button>
      )}
    </div>
  )
}
