import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Medal, BookOpen, ClipboardList, ListChecks, Lock, Timer, Trophy } from 'lucide-react'
import StudentSubjectCovers, { VERBAL_GOLDEN_PATH, VERBAL_COMPREHENSIVE_PATH, VERBAL_DASHBOARD_PATH } from '../components/StudentSubjectCovers'
import StudentPointsWidget, { StudentPointsPill } from '../components/StudentPointsWidget'
import ReferralSurveyPrompt from '../components/ReferralSurveyPrompt'
import { STUDENT_POINTS_LABEL, STUDENT_POINTS_PATH } from '../lib/studentPoints'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { VERBAL_COURSE_TITLE } from '../lib/subscriptionPlans'
import type { Course } from '../types'
import { isVerbalGolden, VERBAL_GOLDEN_TITLE, groupVerbalQuizzes, isReadingComprehensionPractice, VERBAL_COMPREHENSIVE_QUIZZES_TITLE, verbalComprehensiveModelNumber } from '../lib/verbalQuizGroups'
import { STUDENT_MISTAKES_LABEL, STUDENT_MISTAKES_PATH } from '../lib/studentMistakes'
import { GOLDEN_SIMULATION_LABEL, VERBAL_SIMULATION_PATH } from '../lib/goldenSimulation'

const VERBAL_ROOT_COURSE_ID = '3b39c93d-6bef-47ab-b388-f12fc758f418'

type ComprehensiveCatalogItem = {
  id: string
  title: string
  is_free: boolean
  can_access: boolean
}

type Activity = {
  courses: Course[]
  verbalCourses: Course[]
  hasPaidVerbal: boolean
  quizzes: { id: string; title: string; course_id: string; lesson_id: string | null; total_marks: number }[]
  comprehensiveCatalog: ComprehensiveCatalogItem[]
}

export default function VerbalDashboard() {
  const { user, profile, loading } = useAuth()
  const [searchParams] = useSearchParams()
  const showingGolden = searchParams.get('tab') === 'golden'
  const [query, setQuery] = useState('')
  const showingComprehensive = searchParams.get('tab') === 'comprehensive'
  const [scores, setScores] = useState<Record<string, number>>({})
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
      const { data: catalogRows } = await supabase.rpc('get_verbal_comprehensive_catalog')
      if (cancelled) return
      const comprehensiveCatalog = (catalogRows || []) as ComprehensiveCatalogItem[]

      if (!purchasedVerbal.length) {
        const [{ data: verbalCourse }, { data: freeQuizzes }] = await Promise.all([
          supabase.from('courses').select('*').eq('id', VERBAL_ROOT_COURSE_ID).eq('is_published', true).maybeSingle(),
          supabase.from('quizzes').select('id, title, course_id, lesson_id, total_marks')
            .eq('course_id', VERBAL_ROOT_COURSE_ID)
            .eq('is_published', true)
            .order('created_at'),
        ])
        if (cancelled) return
        setActivity({
          courses,
          verbalCourses: verbalCourse ? [verbalCourse as Course] : [],
          hasPaidVerbal: false,
          quizzes: freeQuizzes || [],
          comprehensiveCatalog,
        })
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
      const { data: quizzes, error: quizError } = await supabase.from('quizzes').select('id, title, course_id, lesson_id, total_marks')
        .in('course_id', [...new Set([...purchasedIds, ...verbalCourses.map((course) => course.id)])])
        .eq('is_published', true).order('created_at')
      if (cancelled) return
      if (quizError) { setFailed(true); return }
      setActivity({
        courses,
        verbalCourses,
        hasPaidVerbal: true,
        quizzes: quizzes || [],
        comprehensiveCatalog,
      })
    }
    void load()
    return () => { cancelled = true }
  }, [userId, profile?.role])

  useEffect(() => {
    setScores({})
    if (!userId || !showingGolden || !activity?.hasPaidVerbal) return
    let cancelled = false
    void supabase.rpc('get_available_quizzes_for_student').then(({ data, error }) => {
      if (cancelled || error) return
      const best: Record<string, number> = {}
      for (const quiz of data ?? []) {
        if (isVerbalGolden(quiz) && quiz.best_percentage != null) best[quiz.id] = quiz.best_percentage
      }
      setScores(best)
    })
    return () => { cancelled = true }
  }, [userId, showingGolden, activity?.hasPaidVerbal])

  if (loading) return <p role="status" className="p-6 text-center">جارٍ التحميل…</p>
  if (!user || !profile) {
    const returnTo = showingGolden ? VERBAL_GOLDEN_PATH : showingComprehensive ? VERBAL_COMPREHENSIVE_PATH : VERBAL_DASHBOARD_PATH
    return <Navigate to={`/login?returnTo=${encodeURIComponent(returnTo)}`} replace />
  }
  if (profile.role !== 'student') return <Navigate to="/admin" replace />

  const comprehensive = (
    activity?.comprehensiveCatalog.length
      ? activity.comprehensiveCatalog
      : (activity?.quizzes || []).map((q) => ({ id: q.id, title: q.title, is_free: false, can_access: Boolean(activity?.hasPaidVerbal) }))
  ).flatMap((quiz) => {
    const number = verbalComprehensiveModelNumber({ course_id: VERBAL_ROOT_COURSE_ID, title: quiz.title })
    return number === null ? [] : [{ id: quiz.id, number, isFree: quiz.is_free, canAccess: quiz.can_access }]
  }).sort((a, b) => a.number - b.number)
  const golden = (activity?.quizzes || []).filter(isVerbalGolden)
    .sort((a, b) => a.title.localeCompare(b.title, 'ar', { numeric: true }))
  const normalize = (value: string) => value.trim().normalize('NFC').replace(/[أإآ]/g, 'ا')
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
  const filtered = golden.filter(quiz => normalize(quiz.title).includes(normalize(query)))
  const regular = (activity?.quizzes || []).filter((quiz) =>
    !isVerbalGolden(quiz) && verbalComprehensiveModelNumber(quiz) === null && !isReadingComprehensionPractice(quiz),
  )

  return (
    <div className="student-shell" dir="rtl">
      {activity && (
        <aside className="student-sidebar" aria-label="قائمة طالب اللفظي">
          <Link className="student-brand" to="/dashboard" aria-label="العودة إلى رئيسية لوحة الطالب">
            <img src="/admin/logo.png" alt="قدرات المغربي" />
          </Link>
          <nav className="student-nav student-nav--verbal" aria-label="التنقل في اللفظي">
            {[
              { to: VERBAL_DASHBOARD_PATH, label: VERBAL_COURSE_TITLE, Icon: BookOpen, active: !showingComprehensive && !showingGolden },
              { to: VERBAL_GOLDEN_PATH, label: VERBAL_GOLDEN_TITLE, Icon: Medal, active: showingGolden },
              { to: VERBAL_COMPREHENSIVE_PATH, label: VERBAL_COMPREHENSIVE_QUIZZES_TITLE, Icon: ClipboardList, active: showingComprehensive },
              { to: STUDENT_MISTAKES_PATH, label: STUDENT_MISTAKES_LABEL, Icon: ListChecks, active: false },
              { to: VERBAL_SIMULATION_PATH, label: GOLDEN_SIMULATION_LABEL, Icon: Timer, active: false },
              { to: STUDENT_POINTS_PATH, label: STUDENT_POINTS_LABEL, Icon: Trophy, active: false },
            ].map(({ to, label, Icon, active }) => (
              <Link key={to} to={to} className={`student-nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
                <span className="nav-icon"><Icon aria-hidden="true" /></span>
                <span>{label}</span>
              </Link>
            ))}
          </nav>
        </aside>
      )}
      <main className="student-main">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold text-brand-purple">{showingGolden ? VERBAL_GOLDEN_TITLE : showingComprehensive ? VERBAL_COMPREHENSIVE_QUIZZES_TITLE : VERBAL_COURSE_TITLE}</h1>
            {!showingComprehensive && <p className="mt-1 text-sm font-bold text-gray-500">القسم اللفظي</p>}
          </div>
          <StudentPointsPill />
        </div>
        {failed ? <p role="alert" className="mt-6">تعذّر تحميل دورة اللفظي. جرّب تحديث الصفحة.</p> : !activity ? (
          <p role="status" className="mt-6">جارٍ تحميل دوراتك…</p>
        ) : showingGolden ? (
          golden.length ? (
            <section className="mt-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <p className="font-bold text-brand-navy">{golden.length} قسمًا ضمن اشتراكك في اللفظي</p>
                <Link className="btn-primary px-4 py-3" to={VERBAL_SIMULATION_PATH}>محاكاة اللفظي · 11 دقيقة</Link>
              </div>
              <input type="search" className="mb-4 w-full rounded-xl border border-purple-200 p-3"
                placeholder="ابحث برقم القسم أو اسمه" aria-label="بحث في الأقسام الذهبية" value={query}
                onChange={event => setQuery(event.target.value)} />
              {!filtered.length && <p role="status">لا يوجد قسم مطابق لبحثك.</p>}
              <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {filtered.map(quiz => (
                  <li key={quiz.id}>
                    <Link to={`/quiz/${quiz.id}`} className="block h-full rounded-xl border border-amber-200 bg-white p-4 font-bold text-brand-navy hover:border-brand-purple">
                      <span className="mb-2 block text-sm text-amber-800">{quiz.title.split(' - ')[0]}</span>
                      {quiz.title.slice(quiz.title.indexOf(' - ') + 3)}
                      <span className="mt-3 block text-sm text-gray-600">
                        {quiz.total_marks} سؤال · {scores[quiz.id] == null ? 'ابدأ الاختبار' : `أفضل نتيجة ${scores[quiz.id]}%`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          ) : activity.hasPaidVerbal ? <p className="mt-6">لا توجد أقسام متاحة حاليًا.</p> : (
            <Link to="/#qm-prices" className="mt-6 inline-block font-bold text-brand-purple">الأقسام الذهبية ضمن اشتراك بابا اللفظي والباقة الشاملة. عرض الاشتراكات</Link>
          )
        ) : showingComprehensive ? (
          comprehensive.length ? (
            <ol className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {comprehensive.map(({ id, number, isFree, canAccess }) => (
                <li key={id}>
                  {canAccess ? (
                    <Link to={`/quiz/${id}`} className="flex items-center justify-between gap-3 rounded-xl border border-brand-purple/15 bg-white p-4 font-bold text-brand-purple hover:border-brand-purple">
                      <span className="flex items-center gap-2">
                        <span>النموذج {number}</span>
                        {isFree && !activity.hasPaidVerbal && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-black text-emerald-700">مجاني</span>
                        )}
                      </span>
                      <span className="text-sm">ابدأ الاختبار</span>
                    </Link>
                  ) : (
                    <Link to="/#qm-prices" className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4 font-bold text-gray-500 hover:border-brand-purple/40">
                      <span className="flex items-center gap-2">
                        <Lock size={15} aria-hidden="true" />
                        <span>النموذج {number}</span>
                      </span>
                      <span className="text-xs font-black text-brand-purple">يتطلب اشتراكًا</span>
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          ) : <p className="mt-6 text-gray-600">لا توجد اختبارات شاملة متاحة حاليًا.</p>
        ) : (
          <>
            {user?.id && (
              <div className="mt-4">
                <ReferralSurveyPrompt studentId={user.id} />
              </div>
            )}
            <StudentSubjectCovers courses={activity.courses} current="verbal" />
            <StudentPointsWidget />
            <section className="mt-6">
              <h2 className="mb-3 text-xl font-bold">الدروس</h2>
              <div className="grid gap-3">
                {activity.verbalCourses.map((course) => (
                  <Link className="rounded-xl border border-brand-purple/15 bg-white p-4 font-bold text-brand-purple hover:underline"
                    key={course.id} to={`/learn/${course.id}`}>{course.title}{!activity.hasPaidVerbal ? ' — أول 3 دروس مجانية' : ''}</Link>
                ))}
              </div>
            </section>
            {!activity.hasPaidVerbal && comprehensive.some((item) => item.canAccess) && (
              <section className="mt-6">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-xl font-bold">{VERBAL_COMPREHENSIVE_QUIZZES_TITLE} — أول 3 نماذج مجانية</h2>
                  <Link to={VERBAL_COMPREHENSIVE_PATH} className="text-sm font-bold text-brand-purple hover:underline">عرض الكل</Link>
                </div>
                <ol className="grid gap-3 sm:grid-cols-3">
                  {comprehensive.filter((item) => item.canAccess).map(({ id, number }) => (
                    <li key={id}>
                      <Link to={`/quiz/${id}`} className="flex items-center justify-between gap-3 rounded-xl border border-brand-purple/15 bg-white p-4 font-bold text-brand-purple hover:border-brand-purple">
                        <span className="flex items-center gap-2">
                          <span>النموذج {number}</span>
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-black text-emerald-700">مجاني</span>
                        </span>
                        <span className="text-sm">ابدأ</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {groupVerbalQuizzes(regular).map((group) => (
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
    </div>
  )
}
