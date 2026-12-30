import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarCheck, ChevronDown, ClipboardList, GraduationCap, ListChecks, Lock, Play, Timer, Trophy, Video } from 'lucide-react'
import ExamPlanPanel from '../components/ExamPlanPanel'
import ExamPlanPromo from '../components/ExamPlanPromo'
import ReferralSurveyPrompt from '../components/ReferralSurveyPrompt'
import StudentNotifications from '../components/StudentNotifications'
import StudentPointsWidget, { StudentPointsPill } from '../components/StudentPointsWidget'
import { STUDENT_POINTS_LABEL, STUDENT_POINTS_PATH } from '../lib/studentPoints'
import StudentSubjectCovers, { VERBAL_GOLDEN_PATH, VERBAL_COMPREHENSIVE_PATH, VERBAL_DASHBOARD_PATH } from '../components/StudentSubjectCovers'
import { FOUNDATION_COURSE_ID, type ExamPlanAccess, type ExamTask } from '../lib/examPlan'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { GOLDEN_LIVE_PATH, GOLDEN_SECTIONS_COURSE_ID, type GoldenSectionCatalogEntry } from '../lib/goldenSections'
import { PRIVATE_TUTORING_PATH } from '../lib/privateTutoring'
import type { Course } from '../types'
import { VERBAL_COMPREHENSIVE_QUIZZES_TITLE } from '../lib/verbalQuizGroups'
import { STUDENT_MISTAKES_LABEL, STUDENT_MISTAKES_PATH } from '../lib/studentMistakes'
import { GOLDEN_SIMULATION_LABEL, GOLDEN_SIMULATION_PATH } from '../lib/goldenSimulation'

type PanelKey = 'home' | 'files' | 'plan' | 'learning' | 'tests' | 'account'
const PANEL_KEYS = new Set<PanelKey>(['home', 'files', 'plan', 'learning', 'tests', 'account'])

const WEEK_LABELS = ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'] // Sat -> Fri

function startOfWeekSaturday(d: Date) {
  const day = d.getDay() // 0=Sun..6=Sat
  const diff = (day + 1) % 7 // days since Saturday
  const s = new Date(d)
  s.setHours(0, 0, 0, 0)
  s.setDate(s.getDate() - diff)
  return s
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

type DashboardNavItem = { label: string; icon: JSX.Element } & (
  { key: PanelKey } | { to: string; mobileLabel: string }
)

const NAV_ITEMS: DashboardNavItem[] = [
  {
    key: 'home', label: 'الرئيسية',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.8 10.4 12 3.8l8.2 6.6v8.4a1.8 1.8 0 0 1-1.8 1.8H5.6a1.8 1.8 0 0 1-1.8-1.8z" /><path d="M9 20.5v-6h6v6" /></svg>
  },
  {
    key: 'files', label: 'الملفات',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3.5H7.2A2.2 2.2 0 0 0 5 5.7v12.6a2.2 2.2 0 0 0 2.2 2.2h9.6a2.2 2.2 0 0 0 2.2-2.2V8.5Zm0 0v5h5M8.8 13h6.4M8.8 16.5h4.2" /></svg>
  },
  { key: 'plan', label: 'خطة اختبارك', icon: <CalendarCheck aria-hidden="true" /> },
  {
    key: 'learning', label: 'دورة التأسيس',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.2c3.2-.8 5.8-.2 8 1.6v12c-2.2-1.8-4.8-2.4-8-1.6z" /><path d="M20 5.2c-3.2-.8-5.8-.2-8 1.6v12c2.2-1.8 4.8-2.4 8-1.6z" /></svg>
  },
  {
    key: 'tests', label: 'الأقسام الذهبية',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="3" /><path d="M9 4.2V3h6v1.2M8.7 9h6.6M8.7 13h4.8M8.7 17h6.6" /></svg>
  },
  {
    to: GOLDEN_LIVE_PATH, label: 'دورة الأقسام الذهبية المجانية', mobileLabel: 'دورة زوم',
    icon: <Video aria-hidden="true" />
  },
  {
    to: PRIVATE_TUTORING_PATH, label: 'الكورس الفردي الخاص (حصة مجانية)', mobileLabel: 'كورس فردي',
    icon: <GraduationCap aria-hidden="true" />
  },
  {
    key: 'account', label: 'حسابي',
    icon: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4.5 21c.7-4.2 3.2-6.3 7.5-6.3s6.8 2.1 7.5 6.3" /></svg>
  },
]

const ROLE_LABEL: Record<string, string> = {
  student: 'طالب', parent: 'ولي أمر', teacher: 'مدرس',
  admin: 'مدير المنصة', content_manager: 'مسؤول محتوى', student_manager: 'مسؤول طلاب',
}

const QUESTION_BANK_COURSE_ID = GOLDEN_SECTIONS_COURSE_ID

// سطر ثابت تحت عنوان كل كورس داخل الباقة، بنص محدّد من صاحب المنصة.
const BUNDLE_CHILD_NOTES: Record<string, JSX.Element> = {
  [FOUNDATION_COURSE_ID]: (
    <>30 حصة - <b className="bundle-free">أول 3 حصص مجاني</b></>
  ),
  [QUESTION_BANK_COURSE_ID]: (
    <>50 قسم ذهبي - <b className="bundle-free">أول 3 أقسام مجاني</b></>
  ),
}

/// تجميع دروس المسار داخل أبوابها بترتيب الباب ثم ترتيب الدرس.
/// الدروس بلا باب (لو وُجدت) تُجمع في مجموعة أخيرة بلا عنوان باب حتى لا تختفي.
function groupLessonsByChapter(lessons: any[], chaptersById: Record<string, any>) {
  const groups: { key: string; title: string; order: number; lessons: any[] }[] = []
  const byKey: Record<string, any> = {}
  lessons.forEach((lesson: any) => {
    const chapter = lesson.chapter_id ? chaptersById[lesson.chapter_id] : null
    const key = chapter?.id || 'no-chapter'
    if (!byKey[key]) {
      byKey[key] = {
        key,
        title: chapter?.title || 'دروس أخرى',
        order: chapter ? (chapter.order_index ?? 9998) : 9999,
        lessons: [],
      }
      groups.push(byKey[key])
    }
    byKey[key].lessons.push(lesson)
  })
  return groups.sort((a, b) => a.order - b.order)
}

export default function Dashboard() {
  const { user, profile, loading, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const loginPath = `/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`
  // التبويب متسجّل في الرابط عشان الرجوع من صفحة الدروس يرجّع الطالب لنفس التبويب
  const [searchParams, setSearchParams] = useSearchParams()
  const panelParam = searchParams.get('tab') as PanelKey | null
  const panel: PanelKey = panelParam && PANEL_KEYS.has(panelParam) ? panelParam : 'home'
  const setPanel = (key: PanelKey) => {
    setSearchParams(key === 'home' ? {} : { tab: key }, { replace: false })
  }
  const [fetching, setFetching] = useState(true)
  const [toastMsg, setToastMsg] = useState<{ title: string; body: string } | null>(null)

  const [chaptersById, setChaptersById] = useState<Record<string, any>>({})
  const [openChapterIds, setOpenChapterIds] = useState<Record<string, boolean>>({})
  const [courses, setCourses] = useState<any[]>([]) // per-enrollment { enrollment, course, lessons, progressMap, completedCount, pct, currentLesson }
  const [subjectCourses, setSubjectCourses] = useState<Course[]>([])
  const [quizResults, setQuizResults] = useState<any[]>([])
  const [upcomingQuiz, setUpcomingQuiz] = useState<any>(null)
  const [goldenQuizzes, setGoldenQuizzes] = useState<any[]>([])
  const [foundationQuizzes, setFoundationQuizzes] = useState<any[]>([])
  const [goldenLessons, setGoldenLessons] = useState<any[]>([])
  const [examPlanData, setExamPlanData] = useState<{ access: ExamPlanAccess; tasks: ExamTask[]; unavailable: boolean }>({
    access: { foundation: false, golden: false }, tasks: [], unavailable: false,
  })
  const [studentFiles, setStudentFiles] = useState<any[]>([])
  const [learningDays, setLearningDays] = useState(0)
  const [weekActivity, setWeekActivity] = useState<boolean[]>(new Array(7).fill(false))
  // الباقات المتاحة — بتتعرض للطالب غير المشترك بدل شاشة «لم تشترك في أي كورس»
  const [bundles, setBundles] = useState<any[]>([])
  // باب دورة التأسيس اللي فيه الدروس — عشان زر «ابدأ الدروس المجانية» يفتح قائمة الدروس مباشرة
  const [foundationChapterId, setFoundationChapterId] = useState('')
  // تقدّم كل درس على حدة، عشان نرسم دائرة صغيرة جنب كل درس في قائمة "دورة التأسيس"
  const [lessonProgress, setLessonProgress] = useState<Record<string, any>>({})
  const [openCourseId, setOpenCourseId] = useState<string>('')
  // تذكير الدفع: الطالب بدأ اشتراك وحاجة عطّلته قبل ما يكمّله.
  const [pendingCheckout, setPendingCheckout] = useState<any>(null)
  const [reminderDismissed, setReminderDismissed] = useState(
    () => sessionStorage.getItem('qm_payment_reminder_dismissed') === '1',
  )

  useEffect(() => {
    if (user && profile?.role === 'student') fetchData()
  }, [user?.id, profile?.role])

  // أول مسار يفتح تلقائيًا بعد تحميل البيانات، والباقي الطالب يفتحه بنفسه
  useEffect(() => {
    if (courses.length > 0) setOpenCourseId(courses[0].enrollment.id)
  }, [courses])

  // الطالب غير المشترك كان بيشوف شاشة فاضية ويلف كتير عشان يوصل للمحتوى،
  // فبنجيب له الباقة الرئيسية وكورساتها ونعرضها مكان الشاشة الفاضية.
  useEffect(() => {
    if (fetching || courses.length > 0 || bundles.length > 0) return
    let cancelled = false
    ;(async () => {
      const [{ data: all }, { data: outline }] = await Promise.all([
        supabase
          .from('courses')
          .select('id, title, thumbnail_url, parent_course_id, order_index')
          .eq('subject', 'quantitative')
          .eq('is_published', true)
          .order('order_index', { ascending: true }),
        supabase
          .from('lesson_public_outline')
          .select('chapter_id')
          .eq('course_id', FOUNDATION_COURSE_ID)
          .order('order_index', { ascending: true })
          .limit(1),
      ])
      if (cancelled) return
      setFoundationChapterId((outline || [])[0]?.chapter_id || '')
      const list = all || []
      setBundles(
        list
          .filter((c: any) => !c.parent_course_id)
          .map((root: any) => ({
            ...root,
            children: list.filter((c: any) => c.parent_course_id === root.id),
          })),
      )
    })()
    return () => { cancelled = true }
  }, [fetching, courses.length, bundles.length])

  function lessonPct(lesson: any) {
    const row = lessonProgress[lesson.id]
    if (!row) return 0
    if (row.completed) return 100
    const value = Number(row.watch_percentage) || 0
    return Math.max(0, Math.min(100, Math.round(value)))
  }

  function lessonPath(lesson: any) {
    return lesson.chapter_id
      ? `/learn/${lesson.course_id}/${lesson.chapter_id}/${lesson.id}`
      : `/learn/${lesson.course_id}?lesson=${lesson.id}`
  }

  async function fetchData() {
    setFetching(true)
    // الاشتراك المنتهي لازم يتشال زي ما بيعمل has_active_course_access بالظبط
    // (expires_at is null or expires_at > now())، لأن الداشبورد كان بيعرضه كأنه
    // فعّال والطالب يضغط "أكمل الدرس" فيتقال له "غير مشترك في هذا الكورس".
    const nowIso = new Date().toISOString()
    const [{ data: enr, error: enrollmentError }, { data: qr }] = await Promise.all([
      supabase.from('enrollments').select('*, courses(*)').eq('student_id', user!.id).eq('payment_status', 'paid').or(`expires_at.is.null,expires_at.gt.${nowIso}`).order('enrolled_at', { ascending: false }),
      supabase.from('quiz_results').select('*, quizzes!inner(title, total_marks, pass_marks, courses!inner(subject))')
        .eq('student_id', user!.id).eq('quizzes.courses.subject', 'quantitative').order('taken_at', { ascending: false }),
    ])

    const paid = (enr || []).filter((e) => e.courses?.is_published)
    setSubjectCourses(paid.map((e) => e.courses as Course))
    const enrollments = (enr || []).filter((e) => e.courses?.subject === 'quantitative')
    const results = qr || []

    // التذكير يظهر بس لو مفيش أي اشتراك فعّال أصلًا.
    if (enrollments.length === 0) {
      const { data: pending } = await supabase
        .from('enrollments')
        .select('id, course_id, courses!inner(title, subject)')
        .eq('courses.subject', 'quantitative')
        .eq('student_id', user!.id)
        .eq('payment_status', 'pending')
        .order('enrolled_at', { ascending: false })
        .limit(1)
      setPendingCheckout((pending || [])[0] || null)
    } else {
      setPendingCheckout(null)
    }

    setQuizResults(results)


    const courseIds = enrollments.map((e: any) => e.course_id)

    // بعض الاشتراكات تكون على "باقة" (كورس أب) والدروس الفعلية منشورة تحت
    // الكورسات الفرعية المرتبطة بها (parent_course_id)، فلازم نجيب أبناء كل
    // كورس مشترك فيه الطالب عشان نعرف منين نجيب الدروس والاختبارات فعليًا.
    const { data: childCourses, error: childCourseError } = courseIds.length
      ? await supabase.from('courses').select('id, title, parent_course_id, is_published').in('parent_course_id', courseIds)
      : { data: [] as any[], error: null }

    const childrenByParent: Record<string, any[]> = {}
    ;(childCourses || []).forEach((c: any) => {
      if (!childrenByParent[c.parent_course_id]) childrenByParent[c.parent_course_id] = []
      childrenByParent[c.parent_course_id].push(c)
    })

    const contentCourseIdsByEnrollment: Record<string, string[]> = {}
    enrollments.forEach((e: any) => {
      const children = childrenByParent[e.course_id]
      contentCourseIdsByEnrollment[e.course_id] = children && children.length > 0
        ? children.map((c: any) => c.id)
        : [e.course_id]
    })
    const contentCourseIds = Array.from(new Set(Object.values(contentCourseIdsByEnrollment).flat()))
    const quizCourseIds = Array.from(new Set([...courseIds, ...contentCourseIds]))

    const [{ data: allLessons, error: planLessonError }, { data: allProgress, error: planProgressError }, { data: allQuizzes }, { data: allChapters, error: planChapterError }, { data: goldenCatalog, error: catalogError }] = await Promise.all([
      contentCourseIds.length ? supabase.from('lessons').select('*').in('course_id', contentCourseIds).eq('is_published', true).order('order_index') : Promise.resolve({ data: [] as any[], error: null }),
      supabase.from('lesson_progress').select('*, lessons!inner(courses!inner(subject))')
        .eq('student_id', user!.id).eq('lessons.courses.subject', 'quantitative'),
      quizCourseIds.length ? supabase.from('quizzes').select('*').in('course_id', quizCourseIds).eq('is_published', true).order('created_at', { ascending: true }) : Promise.resolve({ data: [] as any[] }),
      contentCourseIds.length ? supabase.from('chapters').select('id, title, order_index, course_id').in('course_id', contentCourseIds).order('order_index') : Promise.resolve({ data: [] as any[], error: null }),
      supabase.rpc('get_golden_section_catalog'),
    ])

    // جلب إحصائيات الأسئلة والمحاولات للطلاب من الدالة المحمية (بلا كسر لو لم تتوفر)
    const rpcQuizById: Record<string, any> = {}
    let planQuizError = false
    try {
      const { data: rpcQuizzes, error } = await supabase.rpc('get_available_quizzes_for_student')
      planQuizError = Boolean(error)
      ;(rpcQuizzes || []).forEach((item: any) => { rpcQuizById[item.id] = item })
    } catch {
      planQuizError = true
      // الاعتماد على بيانات جدول quizzes وquiz_results مباشرةً
    }

    // جلب ملفات مكتبة الطالب (كتاب التأسيس وملفات الدروس والاختبارات)
    const visibleLessons = allLessons || []
    let fetchedFiles: any[] = []
    if (visibleLessons.length > 0) {
      const lessonById: Record<string, any> = {}
      visibleLessons.forEach((l: any) => { lessonById[l.id] = l })
      const { data: filesData } = await supabase
        .from('lesson_files')
        .select('id, lesson_id, title, file_url, storage_path, size_label, order_index, created_at')
        .in('lesson_id', visibleLessons.map((l: any) => l.id))
        .order('order_index', { ascending: true })
        .order('created_at', { ascending: false })
      fetchedFiles = (filesData || []).map((f: any) => ({
        ...f,
        lessonTitle: lessonById[f.lesson_id]?.title || '',
        isFreePreview: Boolean(lessonById[f.lesson_id]?.is_free_preview),
      }))
    } else {
      const { data: freeLessons } = await supabase
        .from('lesson_public_outline')
        .select('id, title')
        .eq('is_free_preview', true)
      if (freeLessons && freeLessons.length > 0) {
        const freeLessonById: Record<string, any> = {}
        freeLessons.forEach((l: any) => { freeLessonById[l.id] = l })
        const { data: freeFiles } = await supabase
          .from('lesson_files')
          .select('id, lesson_id, title, file_url, storage_path, size_label, order_index, created_at')
          .in('lesson_id', freeLessons.map((l: any) => l.id))
          .order('order_index', { ascending: true })
        fetchedFiles = (freeFiles || []).map((f: any) => ({
          ...f,
          lessonTitle: freeLessonById[f.lesson_id]?.title || '',
          isFreePreview: true,
        }))
      }
    }
    setStudentFiles(fetchedFiles)
    setGoldenLessons(visibleLessons.filter((l: any) => l.course_id === QUESTION_BANK_COURSE_ID))

    const chapterMap: Record<string, any> = {}
    ;(allChapters || []).forEach((ch: any) => { chapterMap[ch.id] = ch })
    setChaptersById(chapterMap)

    const progressByLesson: Record<string, any> = {}
    ;(allProgress || []).forEach((p: any) => { progressByLesson[p.lesson_id] = p })
    setLessonProgress(progressByLesson)

    const courseRows = enrollments.map((e: any) => {
      const contentIds = contentCourseIdsByEnrollment[e.course_id] || [e.course_id]
      const lessons = visibleLessons.filter((l: any) => contentIds.includes(l.course_id))
      const completedIds = new Set(lessons.filter((l: any) => progressByLesson[l.id]?.completed).map((l: any) => l.id))
      const completedCount = completedIds.size
      const pct = lessons.length > 0 ? Math.round((completedCount / lessons.length) * 100) : 0
      const currentLesson = lessons.find((l: any) => !completedIds.has(l.id)) || lessons[0] || null
      // most recent activity timestamp for this course (used to pick "continue" course)
      const lastActivity = lessons.reduce((max: number, l: any) => {
        const t = progressByLesson[l.id]?.last_watched_at ? new Date(progressByLesson[l.id].last_watched_at).getTime() : 0
        return t > max ? t : max
      }, 0)
      return { enrollment: e, course: e.courses, lessons, completedIds, completedCount, pct, currentLesson, lastActivity, contentCourseId: contentIds[0] }
    })
    courseRows.sort((a: any, b: any) => b.lastActivity - a.lastActivity)
    setCourses(courseRows)

    // فصل اختبارات «الأقسام الذهبية» عن اختبارات «دورة التأسيس» مع إثراء حالة كل اختبار
    const passedQuizIds = new Set(results.filter((r: any) => r.passed).map((r: any) => r.quiz_id))
    const resultsByQuiz: Record<string, any[]> = {}
    results.forEach((r: any) => {
      if (!resultsByQuiz[r.quiz_id]) resultsByQuiz[r.quiz_id] = []
      resultsByQuiz[r.quiz_id].push(r)
    })

    const courseTitleById: Record<string, string> = {}
    enrollments.forEach((e: any) => { courseTitleById[e.course_id] = e.courses?.title })
    ;(childCourses || []).forEach((c: any) => { courseTitleById[c.id] = c.title })

    const quizMap = new Map<string, any>()
    ;(allQuizzes || []).forEach((q: any) => quizMap.set(q.id, q))
    Object.values(rpcQuizById).forEach((rq: any) => {
      if (!quizMap.has(rq.id) && (quizCourseIds.includes(rq.course_id) || (rq.course_id === GOLDEN_SECTIONS_COURSE_ID && !rq.lesson_id))) {
        quizMap.set(rq.id, rq)
      }
    })

    const enrichedQuizzes = Array.from(quizMap.values()).map((q: any) => {
      const rpc = rpcQuizById[q.id]
      const attempts = resultsByQuiz[q.id] || []
      const latest = attempts[0] || null
      const bestPct = rpc?.best_percentage ?? (
        attempts.length > 0
          ? Math.max(...attempts.map((a: any) => {
              const total = a.total_marks || q.total_marks || 1
              return Math.round((a.score / total) * 100)
            }))
          : null
      )
      return {
        ...q,
        courseTitle: rpc?.course_title || courseTitleById[q.course_id] || '',
        questionCount: rpc?.question_count ?? null,
        attemptCount: rpc?.attempt_count ?? attempts.length,
        bestPercentage: bestPct,
        lastResultId: rpc?.last_result_id || latest?.id || null,
        lastPassed: rpc?.last_passed ?? Boolean(latest?.passed),
        passed: passedQuizIds.has(q.id) || Boolean(rpc?.last_passed),
      }
    })

    const goldenAvailable = enrichedQuizzes.filter((q: any) => q.course_id === GOLDEN_SECTIONS_COURSE_ID && !q.lesson_id)
    const goldenById = new Map(goldenAvailable.map((quiz: any) => [quiz.id, quiz]))
    const goldenList = catalogError ? goldenAvailable : (goldenCatalog || []).map(
      (entry: GoldenSectionCatalogEntry) => ({
        ...goldenById.get(entry.id), id: entry.id, title: entry.title, isFree: entry.is_free,
        locked: !entry.can_access, questionCount: goldenById.get(entry.id)?.questionCount ?? null,
        section_video_id: entry.section_video_id,
      }),
    )
    const foundationList = enrichedQuizzes.filter((q: any) => q.course_id === FOUNDATION_COURSE_ID)
    setGoldenQuizzes(goldenList)
    setFoundationQuizzes(foundationList)

    const paidCourseIds = new Set([
      ...enrollments.filter((e: any) => e.courses?.is_published).map((e: any) => e.course_id),
      ...(childCourses || []).filter((c: any) => c.is_published).map((c: any) => c.id),
    ])
    const planAccess = { foundation: paidCourseIds.has(FOUNDATION_COURSE_ID), golden: paidCourseIds.has(GOLDEN_SECTIONS_COURSE_ID) }
    const planTasks: ExamTask[] = []
    function addStudyTasks(track: ExamTask['track'], courseId: string, quizzes: any[]) {
      if (!planAccess[track]) return
      const usable = quizzes.filter(q => q.questionCount > 0 && !q.locked)
      const linked = new Map<string, any[]>()
      const addQuiz = (q: any) => planTasks.push({
        key: `quiz:${q.id}`, track, kind: track === 'golden' && q.lesson_id ? 'تدريب' : 'اختبار',
        title: q.title, href: `/quiz/${q.id}`, complete: q.attemptCount > 0,
      })
      for (const quiz of usable) {
        if (!quiz.lesson_id) continue
        const bucket = linked.get(quiz.lesson_id) || []
        bucket.push(quiz)
        linked.set(quiz.lesson_id, bucket)
      }
      const lessons = visibleLessons.filter(l => l.course_id === courseId)
      for (const group of groupLessonsByChapter(lessons, chapterMap)) {
        for (const lesson of group.lessons) {
          planTasks.push({
            key: `lesson:${lesson.id}`, track, kind: track === 'golden' ? 'تدريب' : 'درس',
            title: lesson.title, href: lessonPath(lesson),
            complete: Boolean(progressByLesson[lesson.id]?.completed),
          })
          linked.get(lesson.id)?.forEach(addQuiz)
        }
      }
      usable.filter(q => !q.lesson_id).forEach(addQuiz)
    }
    addStudyTasks('foundation', FOUNDATION_COURSE_ID, foundationList)
    addStudyTasks('golden', GOLDEN_SECTIONS_COURSE_ID, [
      ...goldenList, ...enrichedQuizzes.filter(q => q.course_id === GOLDEN_SECTIONS_COURSE_ID && q.lesson_id),
    ])
    setExamPlanData({
      access: planAccess, tasks: planTasks,
      unavailable: Boolean(enrollmentError || childCourseError || (
        (planAccess.foundation || planAccess.golden) && (planLessonError || planProgressError || planChapterError || planQuizError)
      ) || (planAccess.golden && catalogError)),
    })

    const nextQuiz =
      goldenList.find((q: any) => !q.locked && !q.passed)
      || foundationList.find((q: any) => !q.passed)
      || null
    setUpcomingQuiz(nextQuiz)

    // learning days (distinct calendar days with any watched lesson)
    const activityDates = new Set<string>()
    ;(allProgress || []).forEach((p: any) => {
      if (p.last_watched_at) activityDates.add(new Date(p.last_watched_at).toDateString())
    })
    results.forEach((r: any) => { if (r.taken_at) activityDates.add(new Date(r.taken_at).toDateString()) })
    setLearningDays(activityDates.size)

    // this week's streak (Sat -> Fri)
    const weekStart = startOfWeekSaturday(new Date())
    const week = new Array(7).fill(false)
    activityDates.forEach((ds) => {
      const d = new Date(ds)
      for (let i = 0; i < 7; i++) {
        const day = new Date(weekStart)
        day.setDate(day.getDate() + i)
        if (sameDay(d, day)) week[i] = true
      }
    })
    setWeekActivity(week)

    setFetching(false)
    void flushPendingCompletionEmails()
  }

  // لو أنهى الطالب كورسًا من التطبيق، يبقى إيميل الإتمام معلّقًا؛ هنا نرسله عند أول دخول للمنصة.
  // كل شيء محسوم في السيرفر: لا يُرسل إلا لإتمام مسجّل، ومرة واحدة فقط.
  async function flushPendingCompletionEmails() {
    try {
      const { data: pending } = await supabase
        .from('course_completions')
        .select('course_id')
        .eq('student_id', user!.id)
        .is('emails_sent_at', null)

      if (!pending?.length) return

      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) return

      for (const row of pending) {
        await fetch('/api/notify-course-completion', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ courseId: row.course_id }),
        })
      }
    } catch {
      // لا يؤثر على لوحة الطالب إطلاقًا
    }
  }

  function showToast(title: string, body: string) {
    setToastMsg({ title, body })
    setTimeout(() => setToastMsg(null), 2600)
  }

  const avgScore = quizResults.length > 0
    ? Math.round(quizResults.reduce((s, r) => s + (r.score / (r.total_marks || r.quizzes?.total_marks || 1) * 100), 0) / quizResults.length)
    : null

  // كانت متوسط حسابي على عدد الاشتراكات، فالكورس اللي لسه من غير دروس بيدخل
  // بصفر ويسحب النسبة لتحت، والاشتراك على الباقة وعلى الكورس اللي جواها كان
  // بيعدّ نفس الدروس مرتين. دلوقتي بنحسبها على الدروس نفسها من غير تكرار.
  const overallPct = useMemo(() => {
    const allLessonIds = new Set<string>()
    const doneLessonIds = new Set<string>()
    courses.forEach((c: any) => {
      ;(c.lessons || []).forEach((l: any) => {
        allLessonIds.add(l.id)
        if (c.completedIds?.has(l.id)) doneLessonIds.add(l.id)
      })
    })
    return allLessonIds.size > 0 ? Math.round((doneLessonIds.size / allLessonIds.size) * 100) : 0
  }, [courses])
  const primary = courses[0] || null

  const nearestExpiry = useMemo(() => {
    const dates = courses.map((c) => c.enrollment.expires_at).filter(Boolean).map((d: string) => new Date(d))
    if (!dates.length) return null
    return new Date(Math.max(...dates.map((d) => d.getTime())))
  }, [courses])

  // نفس السبب: من غير الفحص ده الزائر غير المسجّل كان بيعلق على شاشة تحميل دائمة.
  if (!loading && !user) return <Navigate to={loginPath} replace />
  if (!loading && profile && ['admin', 'teacher', 'content_manager', 'student_manager', 'quiz_manager'].includes(profile.role)) {
    return <Navigate to="/admin" replace />
  }
  if (!loading && user && profile?.role !== 'student') return <Navigate to="/login" replace />
  if (loading || fetching) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-12 h-12 rounded-full border-4 border-brand-pink border-t-transparent animate-spin" />
    </div>
  )

  if (!user) return <Navigate to={loginPath} replace />
  const hasVerbalCourse = subjectCourses.some((course) => course.subject === 'verbal')
  if (hasVerbalCourse && !subjectCourses.some((course) => course.subject === 'quantitative')) {
    return <Navigate to={VERBAL_DASHBOARD_PATH} replace />
  }

  const firstName = profile?.full_name?.split(' ')[0] || 'طالب'
  const initial = profile?.full_name?.charAt(0) || 'ط'

  async function handleContinue() {
    if (!primary) return
    showToast(`رائع يا ${firstName}!`, 'خطوة جديدة تقترب بها من هدفك.')
    const cur = primary.currentLesson
    const targetCourseId = cur?.course_id || primary.contentCourseId || primary.course.id
    const target = cur?.chapter_id
      ? `/learn/${cur.course_id}/${cur.chapter_id}/${cur.id}`
      : `/learn/${targetCourseId}`
    setTimeout(() => navigate(target), 550)
  }

  return (
    <div className="student-shell">
      <aside className="student-sidebar" aria-label="التنقل الرئيسي">
        <Link className="student-brand" to="/dashboard" onClick={() => setPanel('home')} aria-label="العودة إلى رئيسية لوحة الطالب" title="العودة إلى رئيسية لوحة الطالب">
          <img src="/admin/logo.png" alt="قدرات المغربي" />
          <span className="student-brand-home">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.8 10.4 12 3.8l8.2 6.6v8.4a1.8 1.8 0 0 1-1.8 1.8H5.6a1.8 1.8 0 0 1-1.8-1.8z" /><path d="M9 20.5v-6h6v6" /></svg>
            الرئيسية
          </span>
        </Link>

        <nav className={`student-nav student-nav--dashboard${hasVerbalCourse ? ' student-nav--with-verbal' : ''}`}>
          {NAV_ITEMS.map((item) => 'to' in item ? (
            <Link key={item.to} to={item.to} className="student-nav-item student-live-nav" aria-label={item.label}>
              <span className="nav-icon">{item.icon}</span>
              <span className="student-live-nav-label">{item.label}</span>
              <span className="student-live-nav-mobile">{item.mobileLabel}</span>
            </Link>
          ) : (
            <button
              key={item.key}
              className={`student-nav-item${panel === item.key ? ' active' : ''}`}
              type="button"
              aria-current={panel === item.key ? 'page' : undefined}
              onClick={() => setPanel(item.key)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
          <Link to={STUDENT_MISTAKES_PATH} className="student-nav-item">
            <span className="nav-icon"><ListChecks aria-hidden="true" /></span>
            <span>{STUDENT_MISTAKES_LABEL}</span>
          </Link>
          <Link to={GOLDEN_SIMULATION_PATH} className="student-nav-item" aria-label={GOLDEN_SIMULATION_LABEL}>
            <span className="nav-icon"><Timer aria-hidden="true" /></span>
            <span className="student-live-nav-label">{GOLDEN_SIMULATION_LABEL}</span>
            <span className="student-live-nav-mobile">المحاكاة</span>
          </Link>
          <Link to={STUDENT_POINTS_PATH} className="student-nav-item" aria-label={STUDENT_POINTS_LABEL}>
            <span className="nav-icon"><Trophy aria-hidden="true" /></span>
            <span className="student-live-nav-label">{STUDENT_POINTS_LABEL}</span>
            <span className="student-live-nav-mobile">نقاطي</span>
          </Link>
          {hasVerbalCourse && (
            <Link to={VERBAL_GOLDEN_PATH} className="student-nav-item" aria-label="الأقسام الذهبية للفظي">
              <span className="nav-icon"><GraduationCap aria-hidden="true" /></span>
              <span className="student-live-nav-label">الأقسام الذهبية للفظي</span>
              <span className="student-live-nav-mobile">ذهبي اللفظي</span>
            </Link>
          )}
          {hasVerbalCourse && (
            <Link to={VERBAL_COMPREHENSIVE_PATH} className="student-nav-item" aria-label={VERBAL_COMPREHENSIVE_QUIZZES_TITLE}>
              <span className="nav-icon"><ClipboardList aria-hidden="true" /></span>
              <span className="student-live-nav-label">{VERBAL_COMPREHENSIVE_QUIZZES_TITLE}</span>
              <span className="student-live-nav-mobile">الشاملة</span>
            </Link>
          )}
        </nav>

        <div className="sidebar-note">
          <span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 4h8v4.5a4 4 0 0 1-8 0z" />
              <path d="M8 6H5v1.5A3.5 3.5 0 0 0 8.5 11M16 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 13v4M8.5 20h7M10 17h4" />
            </svg>
          </span>
          <p>كل يوم خطوة،<br /><strong>وهدفك أقرب.</strong></p>
        </div>
      </aside>

      <main className="student-main">
        <header className="student-topbar">
          <div className="student-heading">
            <h1>أهلًا {firstName} <span aria-hidden="true">👋</span></h1>
            <p>رَبِّ اشْرَحْ لِي صَدْرِي وَيَسِّرْ لِي أَمْرِي</p>
          </div>
          <div className="topbar-actions">
            <StudentPointsPill />
            <StudentNotifications key={user.id} studentId={user.id} />
            <button
              className="student-mini-profile"
              type="button"
              onClick={() => setPanel('account')}
              style={{ border: 0 }}
            >
              <span>{initial}</span>
              <div><b>{profile?.full_name || 'طالب'}</b><small>{ROLE_LABEL[profile?.role || 'student']}</small></div>
            </button>
          </div>
        </header>

        {/* ===== الرئيسية ===== */}
        <section className={`student-panel${panel === 'home' ? ' active' : ''}`} data-panel="home">
          <ReferralSurveyPrompt studentId={user.id} />
          <ExamPlanPromo />
          <StudentSubjectCovers courses={subjectCourses} current="quantitative" />
          <StudentPointsWidget />
          {pendingCheckout && !reminderDismissed && (
            <div className="payment-reminder">
              <span className="payment-reminder-icon">
                <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></svg>
              </span>
              <div className="payment-reminder-copy">
                <b>تبقّت خطوة واحدة لتفتح كل الدروس</b>
                <small>اشتراكك لسه ما اكتملش — كمّله وابدأ من حيث توقفت.</small>
              </div>
              <Link className="payment-reminder-cta" to={pendingCheckout.course_id ? `/checkout/${pendingCheckout.course_id}` : '/checkout'}>
                أكمله الآن
              </Link>
              <button
                type="button"
                className="payment-reminder-close"
                aria-label="إخفاء التذكير"
                onClick={() => {
                  sessionStorage.setItem('qm_payment_reminder_dismissed', '1')
                  setReminderDismissed(true)
                }}
              >
                <svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" /></svg>
              </button>
            </div>
          )}
          {primary ? (
            <>
              <article className="continue-card">
                <div className="continue-copy">
                  <span className="continue-label"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4" /><path d="m10 8 5 4-5 4z" /></svg> واصل من حيث توقفت</span>
                  <h2>{primary.course?.title}</h2>
                  <p>الدرس الحالي</p>
                  <h3>{primary.currentLesson?.title || 'ستبدأ قريبًا'}</h3>
                  <button className="primary-study-button" type="button" onClick={handleContinue} disabled={!primary.currentLesson}>
                    <span>أكمل الدرس</span>
                    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="m10 8 5 4-5 4z" /></svg>
                  </button>
                </div>
                <div className="course-progress" role="img" aria-label={`تقدمك في الفصل ${primary.pct} بالمئة`}>
                  <div className="progress-ring" style={{ background: `conic-gradient(#fff 0 ${primary.pct}%, rgba(255,255,255,.2) ${primary.pct}% 100%)` }}>
                    <strong>{primary.pct}<small>%</small></strong>
                    <span>تقدمك في الفصل</span>
                  </div>
                </div>
              </article>

              <section className="student-stats" aria-label="ملخص التقدم">
                <div><span className="stat-icon orange"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><path d="M12 4V2M20 12h2" /></svg></span><p><strong>{overallPct}%</strong><small>الإنجاز</small></p></div>
                <i />
                <div><span className="stat-icon purple"><svg viewBox="0 0 24 24"><path d="M4 19V5M4 19h16M7 15l4-4 3 2 5-7" /></svg></span><p><strong>{avgScore !== null ? `${avgScore}%` : '—'}</strong><small>متوسط الاختبارات</small></p></div>
                <i />
                <div><span className="stat-icon violet"><svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16" /></svg></span><p><strong>{learningDays}</strong><small>أيام التعلّم</small></p></div>
              </section>

              <div className="student-lower-grid">
                <section className="today-plan">
                  <header className="section-head">
                    <div><span className="section-icon"><svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16" /></svg></span><h2>خطوتك التالية</h2></div>
                    <small><b>{primary.completedCount}</b> من {primary.lessons.length} مكتملة</small>
                  </header>
                  <div className="plan-list">
                    {primary.lessons.length === 0 ? (
                      <p style={{ color: '#9a8fa0', fontSize: 13, textAlign: 'center', padding: '20px 0' }}>لا توجد دروس منشورة بعد في هذا الكورس</p>
                    ) : (() => {
                      // القائمة كانت بتبدأ من الدرس الحالي بالظبط، فأي درس مكتمل كان
                      // بيختفي خالص من الداشبورد والطالب يفتكر إنه اتحذف. بنرجع خطوة
                      // واحدة لورا عشان يفضل شايف آخر درس خلّصه جنب درسه الحالي.
                      const currentIdx = primary.lessons.findIndex((l: any) => l.id === primary.currentLesson?.id)
                      const startIdx = Math.max(0, (currentIdx < 0 ? 0 : currentIdx) - 1)
                      return primary.lessons.slice(startIdx, startIdx + 3)
                    })().map((lesson: any) => {
                      const done = primary.completedIds.has(lesson.id)
                      const isCurrent = primary.currentLesson?.id === lesson.id
                      return (
                        <Link
                          key={lesson.id}
                          className={`plan-item${done ? ' done' : ''}${isCurrent && !done ? ' current' : ''}`}
                          to={lesson.chapter_id
                            ? `/learn/${lesson.course_id}/${lesson.chapter_id}/${lesson.id}`
                            : `/learn/${lesson.course_id || primary.contentCourseId || primary.course.id}`}
                        >
                          <span className="plan-state">{done && <svg viewBox="0 0 24 24"><path d="m7 12 3 3 7-7" /></svg>}</span>
                          <span className="plan-copy"><b>{lesson.title}</b><small>{lesson.chapter || primary.course?.title}</small></span>
                          <span className="plan-time">{lesson.duration_minutes ? `${lesson.duration_minutes} دقيقة` : ''}</span>
                        </Link>
                      )
                    })}
                  </div>
                </section>

                <div className="student-side-stack">
                  <section className="next-test">
                    <div className="next-test-title"><span><svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="3" /><path d="M9 4V3h6v1M9 10h6M9 14h4" /></svg></span><small>الاختبار القادم</small></div>
                    {upcomingQuiz ? (
                      <>
                        <h2>{upcomingQuiz.title}</h2>
                        <p><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg> {upcomingQuiz.time_limit_minutes ? `${upcomingQuiz.time_limit_minutes} دقيقة` : upcomingQuiz.courseTitle}</p>
                        <button
                          type="button"
                          onClick={() => setPanel(upcomingQuiz.course_id === FOUNDATION_COURSE_ID ? 'learning' : 'tests')}
                          className="text-button"
                        >
                          عرض التفاصيل <svg viewBox="0 0 24 24"><path d="m14 7-5 5 5 5" /></svg>
                        </button>
                      </>
                    ) : (
                      <>
                        <h2>لا يوجد اختبار حاليًا</h2>
                        <p>أنجزت كل اختبارات كورساتك 🎉</p>
                      </>
                    )}
                  </section>
                  <section className="weekly-streak">
                    <div><b>استمرارية هذا الأسبوع</b><small>{weekActivity.filter(Boolean).length} من 7 أيام</small></div>
                    <div className="streak-days" aria-label="أيام التعلّم هذا الأسبوع">
                      {WEEK_LABELS.map((l, i) => <span key={i} className={weekActivity[i] ? 'checked' : ''}>{l}</span>)}
                    </div>
                  </section>
                </div>
              </div>
            </>
          ) : (
            <BundleShowcase bundles={bundles} chapterId={foundationChapterId} />
          )}

          <Link
            to={PRIVATE_TUTORING_PATH}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              marginTop: 18,
              padding: '18px 22px',
              borderRadius: 20,
              background: 'linear-gradient(135deg, #2d1254 0%, #5b1fa6 60%, #c72886 100%)',
              color: '#fff',
              textDecoration: 'none',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  background: 'rgba(255,255,255,0.16)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <GraduationCap size={22} aria-hidden="true" />
              </span>
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#ffe28a', marginBottom: 2 }}>
                  أول حصة مجانية قبل الاشتراك · الأحد – الأربعاء (7–8 م)
                </div>
                <strong style={{ display: 'block', fontSize: 16, fontWeight: 900 }}>
                  كورس التأسيس الفردي الخاص مع أ. علي مغربي
                </strong>
              </div>
            </div>
            <span
              style={{
                padding: '10px 18px',
                borderRadius: 12,
                background: '#ffc337',
                color: '#2d1254',
                fontWeight: 900,
                fontSize: 13,
                whiteSpace: 'nowrap',
              }}
            >
              احجز موعد مع المعلم مجانًا ←
            </span>
          </Link>
        </section>

        {/* ===== الملفات ===== */}
        <section className={`student-panel simple-view${panel === 'files' ? ' active' : ''}`} data-panel="files">
          <div className="simple-view-head">
            <div>
              <h2>الملفات</h2>
              <p>كتاب التأسيس وملفات الاختبارات والملخصات في مكان واحد.</p>
            </div>
            <span className="simple-view-icon">
              <svg viewBox="0 0 24 24"><path d="M14 3.5H7.2A2.2 2.2 0 0 0 5 5.7v12.6a2.2 2.2 0 0 0 2.2 2.2h9.6a2.2 2.2 0 0 0 2.2-2.2V8.5Zm0 0v5h5M8.8 13h6.4M8.8 16.5h4.2" /></svg>
            </span>
          </div>

          {studentFiles.length > 0 && (
            <div className="student-files-grid">
              {studentFiles.map((file: any) => {
                const href = file.storage_path ? `/lesson-files/${file.id}` : file.file_url
                return (
                  <article className="student-file-card" key={file.id}>
                    <span className="student-file-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24"><path d="M14 3.5H7.2A2.2 2.2 0 0 0 5 5.7v12.6a2.2 2.2 0 0 0 2.2 2.2h9.6a2.2 2.2 0 0 0 2.2-2.2V8.5Zm0 0v5h5M8.8 13h6.4M8.8 16.5h4.2" /></svg>
                    </span>
                    <div className="student-file-info">
                      <h3>{file.title}</h3>
                      <p>
                        {file.size_label ? file.size_label : 'ملف جاهز للتحميل'}
                        {file.isFreePreview ? ' · مجاني' : ''}
                      </p>
                    </div>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="student-file-download"
                    >
                      تحميل الملف
                    </a>
                  </article>
                )
              })}
            </div>
          )}

          {courses.length === 0 ? (
            <article className="files-locked-callout">
              <div>
                <h3>مكتبة الملفات الكاملة للمشتركين</h3>
                <p>اشترك الآن لتحميل كتاب التأسيس وملفات الاختبارات والملخصات مباشرة.</p>
              </div>
              <Link to={PRICING_PATH} className="primary-study-button compact">اشترك الآن</Link>
            </article>
          ) : studentFiles.length === 0 ? (
            <EmptyPanel text="لا توجد ملفات مرفوعة حاليًا — ستظهر هنا فور إضافتها." />
          ) : null}
        </section>

        {panel === 'plan' && (
          <ExamPlanPanel key={user.id} studentId={user.id} pricingPath={PRICING_PATH} {...examPlanData} />
        )}

        {/* ===== دورة التأسيس ===== */}
        <section className={`student-panel simple-view${panel === 'learning' ? ' active' : ''}`} data-panel="learning">
          <div className="simple-view-head"><div><h2>دورة التأسيس</h2><p>مسارك واضح؛ درس واحد في كل مرة.</p></div><span className="simple-view-icon"><svg viewBox="0 0 24 24"><path d="M4 5.2c3.2-.8 5.8-.2 8 1.6v12c-2.2-1.8-4.8-2.4-8-1.6z" /><path d="M20 5.2c-3.2-.8-5.8-.2-8 1.6v12c2.2-1.8 4.8-2.4 8-1.6z" /></svg></span></div>
          {courses.length === 0 ? (
            <BundleShowcase bundles={bundles} chapterId={foundationChapterId} only={FOUNDATION_COURSE_ID} />
          ) : (
            <div className="course-accordion-stack">
              {courses.map((c) => {
                const open = openCourseId === c.enrollment.id
                return (
                  <article className={`course-accordion${open ? ' open' : ''}`} key={c.enrollment.id}>
                    <button
                      type="button"
                      className="course-accordion-head"
                      aria-expanded={open}
                      onClick={() => setOpenCourseId(open ? '' : c.enrollment.id)}
                    >
                      <span className="course-accordion-info">
                        <small>مسارك الحالي</small>
                        <h3>{c.course?.title}</h3>
                        <p>{c.completedCount} من {c.lessons.length} درسًا مكتملًا</p>
                      </span>
                      <span className="course-accordion-chevron" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
                      </span>
                    </button>

                    {open && (
                      <div className="course-accordion-body">
                        {c.lessons.length === 0 ? (
                          <p className="course-accordion-empty">لا توجد دروس منشورة في هذا المسار بعد</p>
                        ) : (
                          // الدروس تُعرض داخل أبوابها: عنوان الباب ورقمه وعدد دروسه،
                          // والباب الذي فيه الدرس الحالي يُفتح تلقائيًا.
                          <div className="chapter-stack">
                            {groupLessonsByChapter(
                              c.lessons.filter((l: any) => l.course_id !== QUESTION_BANK_COURSE_ID),
                              chaptersById,
                            ).map((group: any) => {
                              const hasCurrent = group.lessons.some((l: any) => l.id === c.currentLesson?.id)
                              const isOpen = openChapterIds[group.key] ?? hasCurrent
                              const doneInChapter = group.lessons.filter((l: any) => lessonPct(l) === 100).length
                              return (
                                <section className={`chapter-group${isOpen ? ' open' : ''}`} key={group.key}>
                                  <button
                                    type="button"
                                    className="chapter-group-head"
                                    aria-expanded={isOpen}
                                    onClick={() => setOpenChapterIds((prev) => ({ ...prev, [group.key]: !isOpen }))}
                                  >
                                    <span className="chapter-group-title">
                                      <b>{group.title}</b>
                                      <small>{doneInChapter} من {group.lessons.length} درسًا مكتملًا</small>
                                    </span>
                                    <span className="chapter-group-chevron" aria-hidden="true">
                                      <svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
                                    </span>
                                  </button>
                                  {isOpen && (
                                    <ul className="lesson-cover-grid">
                                      {group.lessons.map((lesson: any, index: number) => {
                                        const pct = lessonPct(lesson)
                                        return (
                                          <li key={lesson.id}>
                                            <Link to={lessonPath(lesson)} className="lesson-cover-card">
                                              <span className="lesson-cover-media">
                                                {lesson.thumbnail_url ? (
                                                  <img src={lesson.thumbnail_url} alt={lesson.title} loading="lazy" />
                                                ) : (
                                                  <Play size={28} aria-hidden="true" />
                                                )}
                                                <b className="lesson-cover-num">{index + 1}</b>
                                                {pct === 100 ? (
                                                  <span className="lesson-cover-status is-done">مكتمل</span>
                                                ) : pct > 0 ? (
                                                  <span className="lesson-cover-status is-progress">قيد المتابعة</span>
                                                ) : null}
                                              </span>
                                              <span className="lesson-cover-body">
                                                <span
                                                  className="lesson-progress-ring lesson-cover-ring"
                                                  style={{ background: `conic-gradient(#7c35df 0 ${pct}%, #ece5f1 ${pct}%)` }}
                                                >
                                                  <strong>{pct}%</strong>
                                                </span>
                                                <span className="lesson-progress-info">
                                                  <b>{lesson.title}</b>
                                                  <small>الدرس {index + 1}{pct === 100 ? ' · مكتمل' : pct > 0 ? ' · قيد المتابعة' : ''}</small>
                                                </span>
                                              </span>
                                            </Link>
                                          </li>
                                        )
                                      })}
                                    </ul>
                                  )}
                                </section>
                              )
                            })}
                          </div>
                        )}
                        <Link to={c.currentLesson?.chapter_id
                          ? `/learn/${c.currentLesson.course_id}/${c.currentLesson.chapter_id}/${c.currentLesson.id}`
                          : `/learn/${c.currentLesson?.course_id || c.contentCourseId || c.course.id}`} className="primary-study-button compact">متابعة التعلّم</Link>
                      </div>
                    )}
                  </article>
                )
              })}

              {foundationQuizzes.length > 0 && (
                <section className="foundation-quizzes-box">
                  <div className="foundation-quizzes-head">
                    <h3>اختبارات دورة التأسيس</h3>
                    <span>{foundationQuizzes.length} {foundationQuizzes.length === 1 ? 'اختبار' : 'اختبارات'}</span>
                  </div>
                  <div className="quiz-catalog-grid">
                    {foundationQuizzes.map((q: any, idx: number) => (
                      <article className="quiz-catalog-card" key={q.id}>
                        <div className="quiz-catalog-top">
                          <span className="quiz-index-badge">{String(idx + 1).padStart(2, '0')}</span>
                          <span className={`quiz-status-pill${q.passed ? ' passed' : q.attemptCount > 0 ? ' tried' : ''}`}>
                            {q.passed
                              ? `مجتاز · ${q.bestPercentage ?? 100}%`
                              : q.attemptCount > 0
                                ? `أعد المحاولة · ${q.bestPercentage ?? 0}%`
                                : 'جديد'}
                          </span>
                        </div>
                        <h4>{q.title}</h4>
                        {q.description && <p className="quiz-catalog-desc">{q.description}</p>}
                        <div className="quiz-catalog-meta">
                          {q.questionCount !== null && <span>{q.questionCount} سؤال</span>}
                          {q.time_limit_minutes ? <span>{q.time_limit_minutes} دقيقة</span> : null}
                          {q.total_marks ? <span>الدرجة: {q.total_marks}</span> : null}
                        </div>
                        <div className="quiz-catalog-actions">
                          <Link to={`/quiz/${q.id}`} className="primary-study-button compact">
                            {q.attemptCount > 0 ? 'إعادة الاختبار' : 'ابدأ الاختبار'}
                          </Link>
                          {q.lastResultId && (
                            <Link to={`/quiz/${q.id}/result/${q.lastResultId}`} className="secondary-button">
                              مراجعة النتيجة
                            </Link>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </section>

        {/* ===== الأقسام الذهبية ===== */}
        <section className={`student-panel simple-view${panel === 'tests' ? ' active' : ''}`} data-panel="tests">
          <div className="simple-view-head">
            <div>
              <h2>الأقسام الذهبية</h2>
              <p>افتح القسم لمشاهدة الشرح الكامل أو حل الاختبار سؤالًا بسؤال.</p>
            </div>
            <span className="simple-view-icon"><svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="3" /><path d="M9 4V3h6v1M9 10h6M9 14h4" /></svg></span>
          </div>
          <Link to={GOLDEN_LIVE_PATH} className="student-live-cta">
            <Video size={20} aria-hidden="true" /> دورة الأقسام الذهبية المجانية على زوم
          </Link>
          <>
              {goldenQuizzes.length > 0 && (() => {
                const goldenIds = new Set(goldenQuizzes.map((q: any) => q.id))
                const goldenResults = quizResults.filter((r: any) => goldenIds.has(r.quiz_id))
                const lastGolden = goldenResults[0] || null
                const lastGoldenPct = lastGolden
                  ? Math.round((lastGolden.score / (lastGolden.total_marks || lastGolden.quizzes?.total_marks || 1)) * 100)
                  : null
                const availableCount = goldenQuizzes.filter((q: any) => !q.locked).length
                const passedCount = goldenQuizzes.filter((q: any) => q.passed).length
                return (
                  <div className="quiz-catalog-summary">
                    <div>
                      <small>الاختبارات المتاحة</small>
                      <strong>{availableCount}</strong>
                    </div>
                    <div>
                      <small>اختبارات مجتازة</small>
                      <strong>{passedCount}</strong>
                    </div>
                    <div>
                      <small>آخر نتيجة</small>
                      <strong>{lastGoldenPct !== null ? `${lastGoldenPct}%` : '—'}</strong>
                    </div>
                  </div>
                )
              })()}

              {goldenQuizzes.length > 0 ? (
                <div className="quiz-catalog-grid">
                  {goldenQuizzes.map((q: any, idx: number) => (
                    <details className="quiz-catalog-card golden-section-card" key={q.id} open={searchParams.get('section') === q.id || undefined}>
                      <summary className="golden-section-summary">
                      <span className="quiz-catalog-top">
                        <span className="quiz-index-badge">{String(idx + 1).padStart(2, '0')}</span>
                        <span className={`quiz-status-pill${q.passed ? ' passed' : q.attemptCount > 0 ? ' tried' : ''}`}>
                          {q.locked ? 'يتطلب اشتراكًا' : q.passed
                            ? `مجتاز · ${q.bestPercentage ?? 100}%`
                            : q.attemptCount > 0
                              ? `أعد المحاولة · ${q.bestPercentage ?? 0}%`
                              : 'جديد'}
                        </span>
                      </span>
                      <span className="golden-section-title"><strong>{q.title}</strong><ChevronDown size={19} aria-hidden="true" /></span>
                      {q.description && <span className="quiz-catalog-desc">{q.description}</span>}
                      <span className="quiz-catalog-meta">
                        {q.isFree && <span>مجاني</span>}
                        {q.questionCount !== null && <span>{q.questionCount} سؤال</span>}
                        {q.time_limit_minutes ? <span>{q.time_limit_minutes} دقيقة</span> : null}
                        {q.total_marks ? <span>الدرجة: {q.total_marks}</span> : null}
                      </span>
                      </summary>
                      <div className="golden-section-actions">
                        {q.locked ? (
                          <>
                            <Link to={PRICING_PATH} className="golden-section-action"><Lock size={18} aria-hidden="true" /><span>شرح {q.title}<small>يتطلب اشتراكًا</small></span></Link>
                            <Link to={PRICING_PATH} className="golden-section-action"><Lock size={18} aria-hidden="true" /><span>اختبار {q.title}<small>يتطلب اشتراكًا</small></span></Link>
                          </>
                        ) : (
                          <>
                            {q.section_video_id ? (
                              <Link to={`/golden-sections/${q.id}/explanation`} className="golden-section-action"><Video size={18} aria-hidden="true" /><span>شرح {q.title}<small>فيديو الشرح الكامل</small></span></Link>
                            ) : (
                              <button type="button" className="golden-section-action" disabled><Video size={18} aria-hidden="true" /><span>شرح {q.title}<small>الفيديو غير متاح حاليًا</small></span></button>
                            )}
                            {q.questionCount === 0 ? (
                              <button type="button" className="golden-section-action" disabled><ClipboardList size={18} aria-hidden="true" /><span>اختبار {q.title}<small>الأسئلة قيد التجهيز</small></span></button>
                            ) : (
                              <Link to={`/quiz/${q.id}`} className="golden-section-action"><ClipboardList size={18} aria-hidden="true" /><span>اختبار {q.title}<small>سؤال بسؤال</small></span></Link>
                            )}
                          </>
                        )}
                        {q.lastResultId && (
                          <Link to={`/quiz/${q.id}/result/${q.lastResultId}`} className="secondary-button">
                            مراجعة النتيجة
                          </Link>
                        )}
                      </div>
                    </details>
                  ))}
                </div>
              ) : goldenLessons.length === 0 ? (
                <EmptyPanel text="لا توجد اختبارات منشورة في الأقسام الذهبية حاليًا" />
              ) : null}

              {goldenLessons.length > 0 && (
                <section className="foundation-quizzes-box" style={{ marginTop: 22 }}>
                  <div className="foundation-quizzes-head">
                    <h3>دروس الأقسام الذهبية</h3>
                    <span>{goldenLessons.length} دروس</span>
                  </div>
                  <ul className="lesson-progress-list">
                    {goldenLessons.map((lesson: any, index: number) => {
                      const pct = lessonPct(lesson)
                      return (
                        <li key={lesson.id}>
                          <Link to={lessonPath(lesson)}>
                            <span
                              className="lesson-progress-ring"
                              style={{ background: `conic-gradient(#7c35df 0 ${pct}%, #ece5f1 ${pct}%)` }}
                            >
                              <strong>{pct}%</strong>
                            </span>
                            <span className="lesson-progress-info">
                              <b>{lesson.title}</b>
                              <small>الدرس {index + 1}{pct === 100 ? ' · مكتمل' : pct > 0 ? ' · قيد المتابعة' : ''}</small>
                            </span>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}
          </>
        </section>

        {/* ===== حسابي ===== */}
        <section className={`student-panel simple-view${panel === 'account' ? ' active' : ''}`} data-panel="account">
          <div className="simple-view-head"><div><h2>حسابي</h2><p>بياناتك الأساسية في مكان واحد.</p></div><span className="simple-view-icon"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4.5 21c.7-4.2 3.2-6.3 7.5-6.3s6.8 2.1 7.5 6.3" /></svg></span></div>
          <article className="account-card">
            <span className="account-avatar">{initial}</span>
            <div>
              <h3>{profile?.full_name}</h3>
              <p>{ROLE_LABEL[profile?.role || 'student']} {courses.length > 0 ? `· مشترك في ${courses.length} ${courses.length === 1 ? 'كورس' : 'كورسات'}` : ''}</p>
              <small>{nearestExpiry ? `اشتراكك فعّال حتى ${nearestExpiry.toLocaleDateString('ar-SA', { year: 'numeric', month: 'long', day: 'numeric' })}` : profile?.email}</small>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="secondary-button" onClick={() => navigate('/profile')}>تعديل البيانات</button>
              <button type="button" className="secondary-button" onClick={async () => { await signOut(); navigate('/') }}>تسجيل الخروج</button>
            </div>
          </article>
        </section>
      </main>

      <div className={`student-toast${toastMsg ? ' show' : ''}`} role="status" aria-live="polite">
        <span>✓</span>
        {toastMsg && <p><b>{toastMsg.title}</b><small>{toastMsg.body}</small></p>}
      </div>
    </div>
  )
}

// بطاقات الأسعار على الصفحة الرئيسية — أقصر طريق للاشتراك بدون صفحات وسيطة.
const PRICING_PATH = '/#qm-prices'

/**
 * أقصر طريق للطالب: كورس التأسيس بيفتح صفحة دروسه مباشرة (أول الدروس مجانية
 * والباقي مقفول)، وأي كورس تاني بيروح لبطاقات الأسعار عشان يشترك.
 */
function foundationLessonsPath(chapterId: string) {
  return chapterId
    ? `/learn/${FOUNDATION_COURSE_ID}/${chapterId}`
    : `/learn/${FOUNDATION_COURSE_ID}`
}

function courseEntryPath(course: any, chapterId: string) {
  if (course.id === FOUNDATION_COURSE_ID) return foundationLessonsPath(chapterId)
  if (course.id === QUESTION_BANK_COURSE_ID) return '/dashboard?tab=tests'
  return PRICING_PATH
}

function CourseCardActions({ course, chapterId }: { course: any; chapterId: string }) {
  if (course.id === FOUNDATION_COURSE_ID) {
    return (
      <>
        <Link to={foundationLessonsPath(chapterId)} className="bundle-go">ابدأ الدروس المجانية ←</Link>
        <Link to={PRICING_PATH} className="bundle-subscribe">اشترك لفتح كل الحصص</Link>
      </>
    )
  }
  if (course.id === QUESTION_BANK_COURSE_ID) {
    return (
      <>
        <Link to="/dashboard?tab=tests" className="bundle-go">ابدأ الأقسام المجانية ←</Link>
        <Link to={PRICING_PATH} className="bundle-subscribe">اشترك لفتح كل الأقسام</Link>
      </>
    )
  }
  return <Link to={PRICING_PATH} className="bundle-subscribe">اشترك الآن</Link>
}

/** الباقة الرئيسية وكورساتها — بتظهر للطالب غير المشترك بدل الشاشة الفاضية. */
function BundleShowcase({ bundles, chapterId, only }: { bundles: any[]; chapterId: string; only?: string }) {
  if (bundles.length === 0) {
    return <EmptyPanel text="لا توجد كورسات متاحة حاليًا" />
  }

  // تبويب كورس بعينه: كارت واحد كبير بدون الباقة الأم ولا خط التفرّع.
  if (only) {
    const parent = bundles.find((b: any) => b.children.some((c: any) => c.id === only))
    const course = parent?.children.find((c: any) => c.id === only)
    if (!parent || !course) return <EmptyPanel text="لا توجد كورسات متاحة حاليًا" />
    return (
      <div className="bundle-showcase">
        <article className="bundle-tree bundle-solo">
          <Link to={courseEntryPath(course, chapterId)} className="bundle-cover" aria-label={course.title}>
            {course.thumbnail_url && <img src={course.thumbnail_url} alt="" loading="lazy" />}
          </Link>
          <div className="bundle-parent-body">
            <div className="bundle-parent-row"><h2>{course.title}</h2></div>
            {BUNDLE_CHILD_NOTES[course.id] && (
              <div className="bundle-meta"><span>{BUNDLE_CHILD_NOTES[course.id]}</span></div>
            )}
            <CourseCardActions course={course} chapterId={chapterId} />
          </div>
        </article>
      </div>
    )
  }

  return (
    <div className="bundle-showcase">
      {bundles.map((bundle) => (
        <div className="bundle-tree" key={bundle.id}>
          <article className="bundle-parent">
            <Link to={PRICING_PATH} className="bundle-cover" aria-label={bundle.title}>
              {bundle.thumbnail_url && <img src={bundle.thumbnail_url} alt="" loading="lazy" />}
            </Link>
            <div className="bundle-parent-body">
              <div className="bundle-parent-row">
                <h2>{bundle.title}</h2>
                {bundle.children.length > 0 && <span className="bundle-pill">الباقة الشاملة</span>}
              </div>
              {bundle.children.length > 0 && (
                <div className="bundle-meta"><span>دورة تأسيس - بنوك أسئلة</span></div>
              )}
            </div>
          </article>

          {bundle.children.length > 0 && (
            <>
              <svg className="bundle-branch" viewBox="0 0 560 62" preserveAspectRatio="none" aria-hidden="true">
                <path d="M280 0 V20" />
                <path d="M280 20 H408 Q424 20 424 36 V62" />
                <path d="M280 20 H152 Q136 20 136 36 V62" />
                <circle cx="280" cy="20" r="5" />
              </svg>

              <div className="bundle-kids">
                {bundle.children.map((child: any) => (
                  <article className="bundle-kid" key={child.id}>
                    <Link to={courseEntryPath(child, chapterId)} className="bundle-cover" aria-label={child.title}>
                      {child.thumbnail_url && <img src={child.thumbnail_url} alt="" loading="lazy" />}
                    </Link>
                    <div className="bundle-kid-body">
                      <h3>{child.title}</h3>
                      {BUNDLE_CHILD_NOTES[child.id] && (
                        <small className="bundle-kid-note">{BUNDLE_CHILD_NOTES[child.id]}</small>
                      )}
                      <CourseCardActions course={child} chapterId={chapterId} />
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  )
}

function EmptyPanel({ text, cta }: { text: string; cta?: { label: string; to: string } }) {
  return (
    <div className="empty-panel">
      <svg viewBox="0 0 24 24"><path d="M4 5.2c3.2-.8 5.8-.2 8 1.6v12c-2.2-1.8-4.8-2.4-8-1.6z" /><path d="M20 5.2c-3.2-.8-5.8-.2-8 1.6v12c2.2-1.8 4.8-2.4 8-1.6z" /></svg>
      <p>{text}</p>
      {cta && <Link to={cta.to} className="primary-study-button primary-study-button--alternate compact" style={{ background: 'linear-gradient(135deg,#7935EB,#D946C6)', color: '#fff' }}>{cta.label}</Link>}
    </div>
  )
}
