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
  /** A sub-task: the id of the task it belongs to. Sub-tasks show inside their parent, not in lists. */
  parentId?: string
  /** Order among a parent's sub-tasks. */
  order?: number
  /** Also remind this many minutes before it's due (e.g. 2880 = 2 days), on top of the reminder at the due time. */
  remindBefore?: number
  /** Snoozed: kept out of Today until this date, yyyy-MM-dd. */
  snoozedUntil?: string
  /** The due date a snooze moved, so unsnoozing can put it back. */
  snoozedFrom?: string
  /** Board column for open tasks; missing means 'todo'. */
  status?: 'todo' | 'doing'
  /** How much energy it takes, so low-recovery days can suggest the easy ones. */
  energy?: 'low' | 'high'
  /** Monthly repeats: the day of the month it falls on (1-31), so the 31st returns after a short month. */
  repeatDay?: number
  /** The goal this task counts towards. */
  goalId?: string
  completedAt?: number
  createdAt: number
  updatedAt: number
}

export interface TaskList {
  id: string
  name: string
  color: string
  /** 'project' lists show progress, a description, a due date and links. Missing means 'list'. */
  kind?: 'list' | 'project'
  description?: string
  /** Project due date, yyyy-MM-dd */
  due?: string
  links?: { label: string; url: string }[]
  /** The goal this project counts towards. */
  goalId?: string
  archived?: 0 | 1
  createdAt: number
  updatedAt?: number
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
  /**
   * The day it ends, yyyy-MM-dd, when that's after `date`: an all-day event over several
   * days (inclusive), or a timed one past midnight ("7pm–1am": `end` is on this day).
   */
  endDate?: string
  /** Google Calendar (feedId 'gcal:<calendar id>'): Google's id for the event. */
  externalId?: string
  /** Opens the event where it lives (Google Calendar's page for it). */
  externalUrl?: string
  /** Google Calendar: one occurrence of a repeating event (the series' id); edits in Hub change that one only. */
  seriesId?: string
  /** Can't be changed from Hub, e.g. an invitation from someone else in Google Calendar. */
  readOnly?: boolean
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
  /** The final grade as first entered, and on which GPA scale, kept across scale switches. */
  gradePointsFrom?: { scale: 4 | 5; points: number }
  /** Minutes it takes to get to this course's classes and exams (leave-by alerts); missing = the default. */
  travelMinutes?: number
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
  /** Typed in another currency (e.g. the second currency) and converted: what was typed. */
  originalAmount?: number
  originalCurrency?: string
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
  /** '#j-' + date: one entry per day (a private id, see lib/privateId.ts) */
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
  phone?: string
  /** Last time you were in touch, yyyy-MM-dd */
  lastContact?: string
  /** Nudge to get in touch every this many days (e.g. 7 for family). */
  contactEvery?: number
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
  /** '#q-' + date (private) */
  id: string
  date: string
  /** Pages read that day */
  pages: number
  /** Mushaf page reached (1-604) */
  lastPage?: number
  updatedAt: number
}

export interface Fast {
  /** '#f-' + date (private) */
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

/* ---------- Goals ---------- */

/** A long-term goal. Progress comes from linked tasks/projects, linked habits, or a number you update. */
export interface Goal {
  id: string
  title: string
  why?: string
  /** Target date, yyyy-MM-dd */
  target?: string
  color: ColorName
  measure: 'tasks' | 'habit' | 'number'
  habitIds?: string[]
  listIds?: string[]
  /** measure 'number': where you are and where you're going */
  current?: number
  goal?: number
  unit?: string
  /** measure 'number': where you started (missing = 0), so goals that go down (e.g. weight) work too */
  start?: number
  done: 0 | 1
  order: number
  createdAt: number
  updatedAt: number
}

/* ---------- Faith (more) ---------- */

export type PrayerName = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'
export type PrayerMark = 'ontime' | 'late' | 'missed' | 'qada'

/** One day's prayers: '#p-' + date (private) */
export interface PrayerLog {
  id: string
  date: string
  marks: Partial<Record<PrayerName, PrayerMark>>
  updatedAt: number
}

/* ---------- Money (more) ---------- */

export interface SavingsGoal {
  id: string
  name: string
  target: number
  saved: number
  currency: string
  /** yyyy-MM-dd */
  deadline?: string
  color: ColorName
  /** Money put in (positive) or taken out (negative), oldest first. */
  deposits?: { date: string; amount: number }[]
  archived: 0 | 1
  createdAt: number
  updatedAt: number
}

/** Money between you and someone else. */
export interface IOU {
  id: string
  person: string
  personId?: string
  amount: number
  currency: string
  /** theyOwe: they owe you; iOwe: you owe them */
  direction: 'theyOwe' | 'iOwe'
  note?: string
  /** yyyy-MM-dd */
  date: string
  settled: 0 | 1
  createdAt: number
  updatedAt: number
}

/* ---------- Life (more) ---------- */

export interface Flight {
  number?: string
  from?: string
  to?: string
  /** Local time where it leaves, yyyy-MM-ddTHH:mm */
  departs?: string
  /** Local time where it lands, yyyy-MM-ddTHH:mm */
  arrives?: string
  booking?: string
  seat?: string
}

export interface TripStop {
  /** yyyy-MM-dd */
  date: string
  time?: string
  title: string
  place?: string
  notes?: string
}

export interface Trip {
  id: string
  name: string
  destination: string
  /** yyyy-MM-dd */
  start: string
  end: string
  /** IANA time zone at the destination, e.g. Asia/Riyadh */
  timezone?: string
  flights: Flight[]
  plan: TripStop[]
  /** A packing checklist (Life lists) */
  packingListId?: string
  notes?: string
  createdAt: number
  updatedAt: number
}

export interface Parcel {
  id: string
  name: string
  carrier?: string
  tracking?: string
  /** The carrier's tracking page */
  url?: string
  /** Expected delivery, yyyy-MM-dd */
  expected?: string
  status: 'ordered' | 'shipped' | 'out' | 'delivered'
  /** The email it was found in */
  fromEmailId?: string
  createdAt: number
  updatedAt: number
}

export type MediaKind = 'movie' | 'tv' | 'book' | 'podcast' | 'game'

export interface MediaItem {
  id: string
  kind: MediaKind
  title: string
  creator?: string
  year?: number
  /** Cover or poster image URL */
  poster?: string
  status: 'want' | 'doing' | 'done'
  rating?: 1 | 2 | 3 | 4 | 5
  externalId?: string
  notes?: string
  createdAt: number
  updatedAt: number
}

/** An encrypted note or file: only your vault passphrase opens it (AES-GCM, key never stored). */
export interface VaultItem {
  id: string
  title: string
  kind: 'note' | 'file'
  /** Ciphertext, base64 */
  data: string
  /** AES-GCM IV, base64 */
  iv: string
  mime?: string
  /** Plaintext size in bytes */
  size: number
  createdAt: number
  updatedAt: number
}

/* ---------- Health (more) ---------- */

export interface Meal {
  id: string
  /** yyyy-MM-dd */
  date: string
  time?: string
  name: string
  kind?: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  calories?: number
  protein?: number
  carbs?: number
  fat?: number
  /** The numbers are Claude's estimate from a photo (checked by you before saving). */
  estimated?: boolean
  createdAt: number
  updatedAt: number
}

/** '#w-' + date (private) */
export interface WaterLog {
  id: string
  date: string
  ml: number
  updatedAt: number
}

/** A day of numbers from Apple Health (through a Shortcut) or typed in: '#hd-' + date (private) */
export interface HealthDay {
  id: string
  date: string
  steps?: number
  activeKcal?: number
  weightKg?: number
  restingHr?: number
  sleepHours?: number
  source: 'apple' | 'manual'
  updatedAt: number
}

/* ---------- Hub extras ---------- */

export interface Countdown {
  id: string
  title: string
  /** yyyy-MM-dd */
  date: string
  time?: string
  color: ColorName
  pinned: 0 | 1
  createdAt: number
  updatedAt: number
}

/** A checklist you run through each morning or evening. */
export interface Routine {
  id: string
  name: string
  when: 'morning' | 'evening' | 'any'
  steps: string[]
  color: ColorName
  order: number
  archived: 0 | 1
  createdAt: number
  updatedAt: number
}

/** routineId + ':' + date */
export interface RoutineLog {
  id: string
  routineId: string
  date: string
  /** Indexes of the steps ticked off */
  done: number[]
  /** How many steps the routine had that day, so adding one later doesn't break past days. */
  total?: number
  updatedAt: number
}

/** A weekly review: '#rv-' + the week's Monday (private) */
export interface Review {
  id: string
  /** Monday, yyyy-MM-dd */
  week: string
  text: string
  wins?: string
  next?: string
  /** The user's own notes on the week */
  notes?: string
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
