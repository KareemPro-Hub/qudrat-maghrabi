import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import StudentSubjectCovers, { VERBAL_DASHBOARD_PATH } from '../components/StudentSubjectCovers'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { VERBAL_COURSE_TITLE } from '../lib/subscriptionPlans'
import type { Course } from '../types'
import { groupVerbalQuizzes } from '../lib/verbalQuizGroups'

type Activity = {
  courses: Course[]
  verbalCourses: Course[]
  quizzes: { id: string; title: string }[]
}

export default function VerbalDashboard() {
  const { user, profile, loading } = useAuth()
  const [activity, setActivity] = useState<Activity | null>(null)
  const [failed, setFailed] = useState(false)
  const userId = user?.id

  useEffect(() => {
    if (!userId || profile?.role !== 'student') return
    let cancelled = false
    setActivity(null)
    setFailed(false)
    async function load() {
      // The server also verifies the paid, current subscription before exposing verbal courses.
      const { data, error } = await supabase.from('enrollments').select('courses(*)')
        .eq('student_id', userId!).eq('payment_status', 'paid')
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .order('enrolled_at', { ascending: false })
      if (cancelled) return
      if (error) { setFailed(true); return }
      const courses = (data || []).flatMap((row) => {
        const course = row.courses as unknown as Course | null
        return course?.is_published ? [course] : []
      })
      const purchasedVerbal = courses.filter((course) => course.subject === 'verbal')
      if (!purchasedVerbal.length) {
        setActivity({ courses, verbalCourses: [], quizzes: [] })
        return
      }
      const purchasedIds = purchasedVerbal.map((course) => course.id)
      const { data: children, error: childrenError } = await supabase.from('courses').select('*')
        .eq('subject', 'verbal').eq('is_published', true).in('parent_course_id', purchasedIds).order('order_index')
      if (cancelled) return
      if (childrenError) { setFailed(true); return }
      const childCourses = (children || []) as Course[]
      const parents = new Set(childCourses.map((course) => course.parent_course_id))
      const verbalCourses = [...new Map([...purchasedVerbal.filter((course) => !parents.has(course.id)), ...childCourses]
        .map((course) => [course.id, course])).values()]
      const { data: quizzes, error: quizError } = await supabase.from('quizzes').select('id, title')
        .in('course_id', [...new Set([...purchasedIds, ...verbalCourses.map((course) => course.id)])])
        .eq('is_published', true).order('created_at')
      if (cancelled) return
      if (quizError) { setFailed(true); return }
      setActivity({ courses, verbalCourses, quizzes: quizzes || [] })
    }
    void load()
    return () => { cancelled = true }
  }, [userId, profile?.role])

  if (!loading && (!user || !profile)) {
    return <Navigate to={`/login?returnTo=${encodeURIComponent(VERBAL_DASHBOARD_PATH)}`} replace />
  }
  if (!loading && profile?.role !== 'student') return <Navigate to="/admin" replace />
  if (activity && !activity.verbalCourses.length) return <Navigate to="/dashboard" replace />

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-8" dir="rtl">
      <h1 className="text-3xl font-extrabold text-brand-purple">{VERBAL_COURSE_TITLE}</h1>
      <p className="mt-1 text-sm font-bold text-gray-500">القسم اللفظي</p>
      {failed ? <p role="alert" className="mt-6">تعذّر تحميل دورة اللفظي. جرّب تحديث الصفحة.</p> : !activity ? (
        <p role="status" className="mt-6">جارٍ تحميل دوراتك…</p>
      ) : (
        <>
          <StudentSubjectCovers courses={activity.courses} current="verbal" />
          <section className="mt-6">
            <h2 className="mb-3 text-xl font-bold">الدروس</h2>
            <div className="grid gap-3">
              {activity.verbalCourses.map((course) => (
                <Link className="rounded-xl border border-brand-purple/15 bg-white p-4 font-bold text-brand-purple hover:underline"
                  key={course.id} to={`/learn/${course.id}`}>{course.title}</Link>
              ))}
            </div>
          </section>
          {groupVerbalQuizzes(activity.quizzes).map((group) => (
            <section key={group.title || 'general'} className="mt-6">
              <h2 className="mb-3 text-xl font-bold">{group.title || 'الاختبارات والتدريب'}</h2>
              <div className="grid gap-3">
                {group.quizzes.map((quiz) => (
                  <Link className="rounded-xl border border-brand-purple/15 bg-white p-4 font-bold text-brand-purple hover:underline"
                    key={quiz.id} to={`/quiz/${quiz.id}`}>{quiz.title}</Link>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </main>
  )
}
