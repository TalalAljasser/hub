export type Repeat = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly'

export type Priority = 0 | 1 | 2 | 3 // 0 none, 1 low, 2 medium, 3 high

export interface Task {
  id: string
  title: string
  notes?: string
  listId?: string
  /** Local date, yyyy-MM-dd */
  due?: string
  /** Local time, HH:mm */
  dueTime?: string
  priority: Priority
  repeat?: Repeat
  /** 0 = open, 1 = done (number so it can be indexed) */
  done: 0 | 1
  completedAt?: number
  createdAt: number
  updatedAt: number
}

export interface TaskList {
  id: string
  name: string
  color: string
  createdAt: number
}

export interface CalEvent {
  id: string
  title: string
  /** Local date, yyyy-MM-dd (first occurrence for repeating events) */
  date: string
  /** HH:mm; both empty means all-day */
  start?: string
  end?: string
  location?: string
  notes?: string
  color: string
  repeat?: Repeat
  /** Last date (inclusive) a repeating event occurs, yyyy-MM-dd */
  repeatUntil?: string
  createdAt: number
  updatedAt: number
}

export interface Idea {
  id: string
  text: string
  tags: string[]
  pinned: 0 | 1
  starred: 0 | 1
  archived: 0 | 1
  createdAt: number
  updatedAt: number
}

export interface KV {
  key: string
  value: unknown
}

export const REPEAT_LABELS: Record<Repeat, string> = {
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
}

export const PRIORITY_LABELS: Record<Priority, string> = {
  0: 'None',
  1: 'Low',
  2: 'Medium',
  3: 'High',
}

export const COLORS = ['teal', 'sky', 'violet', 'rose', 'amber', 'lime', 'slate'] as const
export type ColorName = (typeof COLORS)[number]
