import { useState } from 'react'
import { Segmented } from '../components/ui'
import { useNow } from '../lib/hooks'
import type { PageProps } from '../features/types'
import { ApplicationsTab } from '../features/school/ApplicationsTab'
import { CourseSheet } from '../features/school/CourseSheet'
import { ExamsTab } from '../features/school/ExamsTab'
import { GradesTab } from '../features/school/GradesTab'
import { LeaveByCard } from '../features/school/LeaveByCard'
import { StudyTab } from '../features/school/StudyTab'
import { TimetableTab } from '../features/school/TimetableTab'
import { useAssessments, useClassEvents, useCourses, useExams } from '../features/school/data'
import type { Course } from '../types'

type Tab = 'timetable' | 'exams' | 'grades' | 'study' | 'applications'

const TABS: { value: Tab; label: string }[] = [
  { value: 'timetable', label: 'Timetable' },
  { value: 'exams', label: 'Exams' },
  { value: 'grades', label: 'Grades' },
  { value: 'study', label: 'Study' },
  { value: 'applications', label: 'Applications' },
]

export function SchoolPage({ go, params }: PageProps) {
  const raw = params.get('tab')
  const tab: Tab = TABS.some((t) => t.value === raw) ? (raw as Tab) : 'timetable'
  const now = useNow()
  const courses = useCourses()
  const classEvents = useClassEvents()
  const exams = useExams()
  const assessments = useAssessments()
  // Which course the sheet is open for: an id, 'new', or closed.
  const [sheet, setSheet] = useState<string | null>(null)
  const editing = sheet && sheet !== 'new' ? (courses.find((c) => c.id === sheet) ?? null) : null
  const editCourse = (c: Course | 'new') => setSheet(c === 'new' ? 'new' : c.id)

  return (
    <div>
      <div className="mb-4 flex justify-center md:justify-start">
        <Segmented value={tab} onChange={(t) => go('school', { tab: t })} options={TABS} />
      </div>

      {tab === 'timetable' && (
        <div className="space-y-4">
          <LeaveByCard courses={courses} exams={exams} now={now} />
          <TimetableTab courses={courses} classEvents={classEvents} now={now} onEditCourse={editCourse} />
        </div>
      )}
      {tab === 'exams' && <ExamsTab exams={exams} courses={courses} now={now} />}
      {tab === 'grades' && <GradesTab courses={courses} assessments={assessments} onEditCourse={editCourse} />}
      {tab === 'study' && <StudyTab courses={courses} go={go} />}
      {tab === 'applications' && <ApplicationsTab now={now} />}

      {(sheet === 'new' || editing) && (
        <CourseSheet
          key={sheet}
          course={editing}
          events={editing ? classEvents.filter((e) => e.courseId === editing.id) : []}
          usedColors={courses.filter((c) => !c.archived).map((c) => c.color)}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  )
}
