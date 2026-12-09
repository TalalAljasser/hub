import {
  BookOpen,
  Car,
  Clapperboard,
  FileClock,
  IdCard,
  ListTodo,
  Luggage,
  Plane,
  ShieldCheck,
  ShoppingCart,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { LOCALE, msg, tn } from '../../i18n'
import type { ChecklistKind, Cycle, ExpiryKind, JournalEntry } from '../../types'

export type Mood = NonNullable<JournalEntry['mood']>

/** `label` and `aria` are English marked with msg(): show them with t(). */
export const MOODS: { value: Mood; emoji: string; label: string; aria: string; dot: string }[] = [
  { value: 1, emoji: '😞', label: msg('Awful'), aria: msg('Today was awful'), dot: 'bg-rose-500' },
  { value: 2, emoji: '🙁', label: msg('Bad'), aria: msg('Today was bad'), dot: 'bg-orange-400' },
  { value: 3, emoji: '😐', label: msg('Okay'), aria: msg('Today was okay'), dot: 'bg-amber-300 dark:bg-amber-400' },
  { value: 4, emoji: '🙂', label: msg('Good'), aria: msg('Today was good'), dot: 'bg-lime-500' },
  { value: 5, emoji: '😄', label: msg('Great'), aria: msg('Today was great'), dot: 'bg-emerald-500' },
]

export const moodOf = (m: number | undefined) => MOODS.find((x) => x.value === m)

/** The text is English marked with msg(): show it with t(). */
export interface ListKindInfo {
  label: string
  /** Name a new list of this kind gets */
  defaultName: string
  icon: LucideIcon
  tone: string
  placeholder: string
}

export const LIST_KINDS: Record<ChecklistKind, ListKindInfo> = {
  grocery: {
    label: msg('Grocery'),
    defaultName: msg('Groceries'),
    icon: ShoppingCart,
    tone: 'bg-emerald-500',
    placeholder: msg('Add an item, e.g. milk'),
  },
  packing: {
    label: msg('Packing'),
    defaultName: msg('Packing'),
    icon: Luggage,
    tone: 'bg-sky-500',
    placeholder: msg('Add something to pack'),
  },
  watch: {
    label: msg('Watch'),
    defaultName: msg('To watch'),
    icon: Clapperboard,
    tone: 'bg-violet-500',
    placeholder: msg('Add a film or show'),
  },
  read: {
    label: msg('Read'),
    defaultName: msg('To read'),
    icon: BookOpen,
    tone: 'bg-amber-500',
    placeholder: msg('Add a book'),
  },
  other: {
    label: msg('Other'),
    defaultName: msg('List'),
    icon: ListTodo,
    tone: 'bg-slate-500',
    placeholder: msg('Add an item'),
  },
}

/** "3 to buy": what's still open on a list. */
export function openWords(kind: ChecklistKind, n: number): string {
  switch (kind) {
    case 'grocery':
      return tn(n, '{n} to buy', '{n} to buy')
    case 'packing':
      return tn(n, '{n} to pack', '{n} to pack')
    case 'watch':
      return tn(n, '{n} to watch', '{n} to watch')
    case 'read':
      return tn(n, '{n} to read', '{n} to read')
    default:
      return tn(n, '{n} open', '{n} open')
  }
}

/** "2 packed": what's ticked off on a list. */
export function tickedWords(kind: ChecklistKind, n: number): string {
  switch (kind) {
    case 'grocery':
      return tn(n, '{n} in the basket', '{n} in the basket')
    case 'packing':
      return tn(n, '{n} packed', '{n} packed')
    case 'watch':
      return tn(n, '{n} watched', '{n} watched')
    case 'read':
      return tn(n, '{n} read', '{n} read')
    default:
      return tn(n, '{n} done', '{n} done')
  }
}

export const LIST_KIND_ORDER: ChecklistKind[] = ['grocery', 'packing', 'watch', 'read', 'other']

/** Labels are English marked with msg(): show them with t(). */
export const EXPIRY_KINDS: Record<ExpiryKind, { label: string; icon: LucideIcon }> = {
  id: { label: msg('ID card'), icon: IdCard },
  passport: { label: msg('Passport'), icon: Plane },
  licence: { label: msg('Driving licence'), icon: Car },
  insurance: { label: msg('Car insurance'), icon: ShieldCheck },
  service: { label: msg('Car service'), icon: Wrench },
  other: { label: msg('Other'), icon: FileClock },
}

export const EXPIRY_KIND_ORDER: ExpiryKind[] = ['id', 'passport', 'licence', 'insurance', 'service', 'other']

/** Marked with msg(): show with t(). */
export const CYCLE_SHORT: Record<Cycle, string> = { weekly: msg('/wk'), monthly: msg('/mo'), yearly: msg('/yr') }

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(LOCALE, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 }).format(amount)} ${currency}`
  }
}
