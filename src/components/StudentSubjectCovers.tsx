import { BookOpen, Calculator } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Course, CourseSubject } from '../types'

export const QUANTITATIVE_LEARNING_PATH = '/dashboard?tab=learning'
export const VERBAL_DASHBOARD_PATH = '/dashboard/verbal'

export default function StudentSubjectCovers({
  courses, current,
}: { courses: Course[]; current: CourseSubject }) {
  const quantitative = courses.find((course) => course.subject === 'quantitative')
  const verbal = courses.find((course) => course.subject === 'verbal')
  const covers = [
    { course: quantitative, subject: 'quantitative', label: 'قسم الكمي', path: QUANTITATIVE_LEARNING_PATH, Icon: Calculator },
    { course: verbal, subject: 'verbal', label: 'قسم اللفظي', path: VERBAL_DASHBOARD_PATH, Icon: BookOpen },
  ] as const

  if (!quantitative && !verbal) return null
  return (
    <nav className="grid gap-4 py-4 sm:grid-cols-2" aria-label="الأقسام المشترَك فيها">
      {covers.map(({ course, subject, label, path, Icon }) => course && (
        <Link key={subject} to={path} aria-current={current === subject ? 'page' : undefined}
          className="group overflow-hidden rounded-2xl bg-brand-purple text-white font-bold shadow hover:opacity-90">
          {course.thumbnail_url ? (
            <img src={course.thumbnail_url} alt="" className="aspect-video w-full object-cover" />
          ) : (
            <span className="grid aspect-video place-items-center bg-gradient-to-br from-brand-purple to-brand-pink">
              <Icon size={44} aria-hidden="true" />
            </span>
          )}
          <span className="block p-4">{label}</span>
        </Link>
      ))}
    </nav>
  )
}
