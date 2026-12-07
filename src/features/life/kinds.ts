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
import type { ChecklistKind, Cycle, ExpiryKind, JournalEntry } from '../../types'

export type Mood = NonNullable<JournalEntry['mood']>

export const MOODS: { value: Mood; emoji: string; label: string; dot: string }[] = [
  { value: 1, emoji: '😞', label: 'Awful', dot: 'bg-rose-500' },
  { value: 2, emoji: '🙁', label: 'Bad', dot: 'bg-orange-400' },
  { value: 3, emoji: '😐', label: 'Okay', dot: 'bg-amber-300 dark:bg-amber-400' },
  { value: 4, emoji: '🙂', label: 'Good', dot: 'bg-lime-500' },
  { value: 5, emoji: '😄', label: 'Great', dot: 'bg-emerald-500' },
]

export const moodOf = (m: number | undefined) => MOODS.find((x) => x.value === m)

export interface ListKindInfo {
  label: string
  /** Name a new list of this kind gets */
  defaultName: string
  /** "3 to buy" */
  openWord: string
  icon: LucideIcon
  tone: string
  placeholder: string
}

export const LIST_KINDS: Record<ChecklistKind, ListKindInfo> = {
  grocery: {
    label: 'Grocery',
    defaultName: 'Groceries',
    openWord: 'to buy',
    icon: ShoppingCart,
    tone: 'bg-emerald-500',
    placeholder: 'Add an item, e.g. milk',
  },
  packing: {
    label: 'Packing',
    defaultName: 'Packing',
    openWord: 'to pack',
    icon: Luggage,
    tone: 'bg-sky-500',
    placeholder: 'Add something to pack',
  },
  watch: {
    label: 'Watch',
    defaultName: 'To watch',
    openWord: 'to watch',
    icon: Clapperboard,
    tone: 'bg-violet-500',
    placeholder: 'Add a film or show',
  },
  read: {
    label: 'Read',
    defaultName: 'To read',
    openWord: 'to read',
    icon: BookOpen,
    tone: 'bg-amber-500',
    placeholder: 'Add a book',
  },
  other: {
    label: 'Other',
    defaultName: 'List',
    openWord: 'open',
    icon: ListTodo,
    tone: 'bg-slate-500',
    placeholder: 'Add an item',
  },
}

export const LIST_KIND_ORDER: ChecklistKind[] = ['grocery', 'packing', 'watch', 'read', 'other']

export const EXPIRY_KINDS: Record<ExpiryKind, { label: string; icon: LucideIcon }> = {
  id: { label: 'ID card', icon: IdCard },
  passport: { label: 'Passport', icon: Plane },
  licence: { label: 'Driving licence', icon: Car },
  insurance: { label: 'Car insurance', icon: ShieldCheck },
  service: { label: 'Car service', icon: Wrench },
  other: { label: 'Other', icon: FileClock },
}

export const EXPIRY_KIND_ORDER: ExpiryKind[] = ['id', 'passport', 'licence', 'insurance', 'service', 'other']

export const CYCLE_SHORT: Record<Cycle, string> = { weekly: '/wk', monthly: '/mo', yearly: '/yr' }

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(amount)} ${currency}`
  }
}
