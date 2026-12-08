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
  /** Set for tasks imported from a calendar link (e.g. Moodle assignments). */
  feedId?: string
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
  /** A class session belonging to a course (School). */
  courseId?: string
  /** Imported from a calendar link (Outlook, Google, Moodle); read-only in Hub. */
  feedId?: string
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

/** A synced setting (same on every device), e.g. id 'reminders' or 'money'. */
export interface Pref {
  id: string
  value: unknown
}

/* ---------- School ---------- */

export interface Course {
  id: string
  name: string
  code?: string
  color: ColorName
  credits?: number
  room?: string
  teacher?: string
  /** Final grade points if known (e.g. 4.0 or 5.0 scale); otherwise worked out from assessments. */
  gradePoints?: number
  archived: 0 | 1
  createdAt: number
  updatedAt: number
}

export interface Exam {
  id: string
  title: string
  courseId?: string
  /** yyyy-MM-dd */
  date: string
  /** HH:mm */
  time?: string
  room?: string
  notes?: string
  createdAt: number
  updatedAt: number
}

/** A graded piece of work in a course: weight and score are percentages. */
export interface Assessment {
  id: string
  courseId: string
  name: string
  weight: number
  score?: number
  createdAt: number
  updatedAt: number
}

export interface StudySession {
  id: string
  courseId?: string
  /** ms since epoch */
  start: number
  minutes: number
  createdAt: number
}

/* ---------- Money ---------- */

export interface Expense {
  id: string
  /** Positive = money spent; negative = money in (refund, income). */
  amount: number
  currency: string
  category: string
  note?: string
  /** yyyy-MM-dd */
  date: string
  /** Where it came from: typed in, or imported from a bank statement / bank link. */
  source: 'manual' | 'import'
  /** Which bank it came from, e.g. "Revolut" (bank link). */
  via?: string
  /** 1 = kept but not counted in totals (e.g. a transfer between your own accounts). */
  excluded?: 0 | 1
  createdAt: number
  updatedAt: number
}

export type Cycle = 'weekly' | 'monthly' | 'yearly'

export interface Subscription {
  id: string
  name: string
  amount: number
  currency: string
  cycle: Cycle
  /** Next renewal, yyyy-MM-dd */
  next: string
  /** Day of the month it renews on (1-31), so a renewal on the 31st returns to the 31st after a short month. */
  renewDay?: number
  /** Remind this many days before (0 = on the day). */
  remindDays: number
  active: 0 | 1
  createdAt: number
  updatedAt: number
}

/* ---------- Life ---------- */

export interface JournalEntry {
  /** 'j-' + date: one entry per day */
  id: string
  /** yyyy-MM-dd */
  date: string
  /** 1 (awful) to 5 (great) */
  mood?: 1 | 2 | 3 | 4 | 5
  text: string
  createdAt: number
  updatedAt: number
}

export type ChecklistKind = 'grocery' | 'packing' | 'watch' | 'read' | 'other'

export interface Checklist {
  id: string
  name: string
  kind: ChecklistKind
  createdAt: number
  updatedAt: number
}

export interface ChecklistItem {
  id: string
  listId: string
  text: string
  done: 0 | 1
  order: number
  createdAt: number
  updatedAt: number
}

export interface Person {
  id: string
  name: string
  /** MM-dd */
  birthday?: string
  birthYear?: number
  giftIdeas?: string
  notes?: string
  createdAt: number
  updatedAt: number
}

export type ExpiryKind = 'id' | 'passport' | 'licence' | 'insurance' | 'service' | 'other'

/** Something that runs out: ID, passport, licence, car insurance, car service... */
export interface Expiry {
  id: string
  name: string
  kind: ExpiryKind
  /** yyyy-MM-dd */
  date: string
  /** Remind this many days before. */
  remindDays: number
  notes?: string
  createdAt: number
  updatedAt: number
}

/* ---------- Health ---------- */

export interface Habit {
  id: string
  name: string
  color: ColorName
  /** Times per day to count as done (1 for yes/no habits; 8 for "8 glasses of water"). */
  target: number
  unit?: string
  order: number
  archived: 0 | 1
  createdAt: number
  updatedAt: number
}

export interface HabitLog {
  /** habitId + ':' + date */
  id: string
  habitId: string
  /** yyyy-MM-dd */
  date: string
  count: number
  updatedAt: number
}

export interface WorkoutTemplate {
  id: string
  /** e.g. Push, Pull, Legs */
  name: string
  exercises: string[]
  createdAt: number
  updatedAt: number
}

export interface WorkoutSet {
  exercise: string
  reps: number
  /** kg */
  weight?: number
}

export interface Workout {
  id: string
  /** yyyy-MM-dd */
  date: string
  name: string
  templateId?: string
  sets: WorkoutSet[]
  notes?: string
  createdAt: number
  updatedAt: number
}

/* ---------- Faith ---------- */

export interface QuranLog {
  /** 'q-' + date */
  id: string
  date: string
  /** Pages read that day */
  pages: number
  /** Mushaf page reached (1-604) */
  lastPage?: number
  updatedAt: number
}

export interface Fast {
  /** 'f-' + date */
  id: string
  date: string
  kind: 'ramadan' | 'makeup' | 'voluntary'
  updatedAt: number
}

/** A dhikr the user added (the built-in morning and evening adhkar live in code). */
export interface Dhikr {
  id: string
  text: string
  /** Times to repeat */
  count: number
  when: 'morning' | 'evening' | 'any'
  order: number
  createdAt: number
  updatedAt: number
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
