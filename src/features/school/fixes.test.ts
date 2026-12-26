import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), with no Dexie Cloud: these tests never sync.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { db } from '../../db'
import { getPref, setPref } from '../../lib/prefs'
import type { CalEvent, Course } from '../../types'
import { cleanDraft, type ApplicationDraft } from './applications'
import { DEFAULT_GPA_PREF, parseScore, parseTargets, weightLeft, whatDoINeed, type GpaPref } from './grades'
import { isPlace, leaveByOn } from './leave'
import { busyOn, parseTopics } from './revision'
import { setGradePoints, switchScale } from './store'
import { weeklyTotals, withoutDeletedCourses } from './study'

afterAll(() => vi.unstubAllEnvs())

const ev = (over: Partial<CalEvent>): CalEvent => ({ id: 'e1', title: 'Shift', date: '2026-12-07', start: '18:00', end: '01:00', color: 'teal', createdAt: 0, updatedAt: 0, ...over })

describe('typed numbers and topics', () => {
  it('reads Arabic digits in scores and targets', () => {
    expect(parseScore('٨٥')).toBe(85)
    expect(parseScore('٨٥٪')).toBe(85)
    expect(parseScore('١٨/٢٠')).toBe(90)
    expect(parseTargets('٨٥, ٧٥')).toEqual([85, 75])
  })

  it('reads commas without spaces as separate targets', () => {
    expect(parseTargets('70,60,50')).toEqual([70, 60, 50])
    expect(parseTargets('90,80')).toEqual([90, 80])
    expect(parseTargets('100,90')).toEqual([100, 90])
    expect(parseTargets('62,5')).toEqual([62.5])
  })

  it('splits an Arabic list and counts Arabic ×n, leaving the topic as typed', () => {
    expect(parseTopics('النهايات، الاشتقاق؛ التكامل')).toEqual(['النهايات', 'الاشتقاق', 'التكامل'])
    const two = parseTopics('١. الفصل ٣ ×٢')
    expect(two).toHaveLength(2)
    expect(two[0]).toBe('الفصل ٣')
  })
})

describe('grades', () => {
  it('rounds the weight left over', () => {
    expect(weightLeft([{ weight: 85.7 }])).toBe(14.3)
    expect(weightLeft([{ weight: 33.3 }, { weight: 33.3 }, { weight: 33.3 }])).toBe(0.1)
  })

  it('still says what is left with no targets', () => {
    expect(whatDoINeed([{ weight: 60 }], []).remaining).toBe(100)
  })
})

describe('switching the GPA scale', () => {
  const course: Course = { id: 'c1', name: 'Calculus', color: 'teal', archived: 0, createdAt: 0, updatedAt: 0, gradePoints: 5 }
  const gpaPref = () => getPref<GpaPref>('gpa', DEFAULT_GPA_PREF)

  beforeEach(async () => {
    await db.courses.clear()
    await db.prefs.clear()
    await db.courses.add({ ...course })
    await setPref<GpaPref>('gpa', { scale: 5, gpaGoal: 4.6 })
  })

  it('gives back the same grade and goal when switched back', async () => {
    await switchScale(4)
    expect((await db.courses.get('c1'))!.gradePoints).toBe(4)
    await switchScale(5)
    expect((await db.courses.get('c1'))!.gradePoints).toBe(5)
    expect((await gpaPref()).gpaGoal).toBe(4.6)
  })

  it('forgets the old original once the grade is picked again', async () => {
    await switchScale(4)
    await setGradePoints('c1', 3)
    await switchScale(5)
    expect((await db.courses.get('c1'))!.gradePoints).toBe(4)
  })

  it('ignores an original that an older app left behind', async () => {
    await switchScale(4)
    await db.courses.update('c1', { gradePoints: 2 })
    await switchScale(5)
    expect((await db.courses.get('c1'))!.gradePoints).toBe(3)
  })
})

describe('events past midnight', () => {
  const data = (events: CalEvent[]) => ({ events, exams: [], tasks: [] })

  it('keeps the whole night busy', () => {
    expect(busyOn('2026-12-07', data([ev({})]))).toEqual([{ start: 1080, end: 1440 }])
    expect(busyOn('2026-12-08', data([ev({})]))).toEqual([{ start: 0, end: 60 }])
  })

  it('keeps every day of a longer event busy', () => {
    const long = ev({ start: '09:00', end: '17:00', endDate: '2026-12-09' })
    expect(busyOn('2026-12-08', data([long]))).toEqual([{ start: 0, end: 1440 }])
  })

  it('gives no leave-by alert while still there overnight', () => {
    const shift = ev({ location: 'Ward 4' })
    const late = ev({ id: 'late', start: '23:30', end: '23:45', location: 'Ward 4' })
    const after = ev({ id: 'after', date: '2026-12-08', start: '00:30', end: '00:45', location: 'Ward 4' })
    const ids = (day: string) => leaveByOn(day, { events: [shift, late, after], exams: [], courses: [] }, 20).map((i) => i.id)
    expect(ids('2026-12-07')).toEqual(['e1'])
    expect(ids('2026-12-08')).toEqual([])
  })
})

describe('online classes in Arabic', () => {
  it('are not places', () => {
    for (const l of ['أونلاين', 'اونلاين', 'عن بُعد', 'زوم', 'عبر تيمز', 'بالزوم', 'محاضرة افتراضية']) expect(isPlace(l), l).toBe(false)
    for (const l of ['قاعة زومرد', 'شارع تيمزر', 'مبنى ٥']) expect(isPlace(l), l).toBe(true)
  })
})

describe('study time of deleted courses', () => {
  it('shares one "no course" row and leaves the saved sessions alone', () => {
    const now = new Date(2026, 11, 9, 12)
    const sessions = [
      { start: now.getTime() - 3_600_000, minutes: 20, courseId: undefined },
      { start: now.getTime() - 7_200_000, minutes: 25, courseId: 'gone' },
    ]
    const week = weeklyTotals(withoutDeletedCourses(sessions, new Map()), now, 1)[0]
    expect(week.byCourse).toEqual([{ courseId: null, minutes: 45 }])
    expect(sessions[1].courseId).toBe('gone')
  })
})

describe('an application with no links', () => {
  it('is tidied without crashing', () => {
    const draft = { name: 'X', kind: 'job', status: 'planning' } as ApplicationDraft
    expect(cleanDraft(draft).links).toEqual([])
  })
})
