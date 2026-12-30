import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Lock,
  PlayCircle,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { VERBAL_DASHBOARD_PATH } from '../components/StudentSubjectCovers'
import CurrencySymbol from '../components/CurrencySymbol'
import type { CourseSubject } from '../types'
import { isVerbalGolden, groupVerbalQuizzes, verbalComprehensiveModelNumber } from '../lib/verbalQuizGroups'

type OutlineCourse = {
  id: string
  title: string
  description: string
  thumbnail_url?: string | null
  subject: CourseSubject
  price: number
  currency: string
}

type OutlineChild = {
  id: string
  title: string
  description?: string | null
  thumbnail_url?: string | null
  subject: CourseSubject
  order_index: number
}

type OutlineChapter = {
  id: string
  course_id: string
  title: string
  order_index: number
}

type OutlineLesson = {
  id: string
  course_id: string
  chapter_id: string | null
  chapter: string | null
  title: string
  order_index: number
  duration_minutes: number | null
  thumbnail_url?: string | null
  is_free_preview: boolean
}

type OutlineQuiz = {
  id: string
  course_id: string
  lesson_id: string | null
  title: string
  is_free?: boolean
}

type CourseOutline = {
  course: OutlineCourse
  children: OutlineChild[]
  chapters: OutlineChapter[]
  lessons: OutlineLesson[]
  quizzes: OutlineQuiz[]
}

const VERBAL_SYLLABUS_PREVIEW = [
  { title: 'التناظر اللفظي', desc: 'تأسيس العلاقات اللفظية وأسرار استبعاد الخيارات الخاطئة بسرعة.' },
  { title: 'إكمال الجمل', desc: 'استراتيجيات فهم السياق واختيار الكلمات الأدق دون حيرة.' },
  { title: 'الخطأ السياقي', desc: 'اكتشاف الكلمة المخالفة للمعنى بخطوات واضحة ومضمونة.' },
  { title: 'استيعاب المقروء والارتباط والاختلاف', desc: 'قراءة ذكية للقطع وحل تدريبات واختبارات محاكاة شاملة.' },
]

export default function CourseDetail() {
  const { id } = useParams<{ id: string }>()
  const { user, profile } = useAuth()
  const [outline, setOutline] = useState<CourseOutline | null>(null)
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!id) return
    let cancelled = false
    setLoading(true)

    const nowIso = new Date().toISOString()
    Promise.all([
      supabase.rpc('get_course_public_outline', { p_course_id: id }),
      supabase.from('lesson_public_outline').select('id, thumbnail_url'),
      user && profile?.role === 'student'
        ? supabase
            .from('enrollments')
            .select('course_id')
            .eq('student_id', user.id)
            .eq('payment_status', 'paid')
            .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        : Promise.resolve({ data: [] as { course_id: string }[] }),
    ]).then(([outlineRes, thumbRes, enrollRes]) => {
      if (cancelled) return
      const rawData = outlineRes.data as CourseOutline | null
      const thumbByLessonId: Record<string, string | null> = {}
      ;(thumbRes.data || []).forEach((row: any) => {
        if (row?.id && row?.thumbnail_url) {
          thumbByLessonId[row.id] = row.thumbnail_url
        }
      })
      const data: CourseOutline | null = rawData
        ? {
            ...rawData,
            lessons: rawData.lessons.map((lesson) => ({
              ...lesson,
              thumbnail_url: lesson.thumbnail_url || thumbByLessonId[lesson.id] || null,
            })),
          }
        : null
      setOutline(data)
      if (data) {
        const enrolledSet = new Set((enrollRes.data || []).map((row: any) => row.course_id))
        const targetIds = [data.course.id, ...data.children.map((c) => c.id)]
        setIsSubscribed(targetIds.some((cid) => enrolledSet.has(cid)))

        const initialOpen: Record<string, boolean> = {}
        if (data.children.length > 0) {
          data.children.forEach((child, idx) => { initialOpen[child.id] = idx === 0 })
        }
        if (data.chapters.length > 0) {
          initialOpen[`ch:${data.chapters[0].id}`] = true
        }
        setOpenSections(initialOpen)
      }
      setLoading(false)
    })

    return () => { cancelled = true }
  }, [id, user?.id, profile?.role])

  const sections = useMemo(() => {
    if (!outline) return []
    const targets: { id: string; title: string; subject: CourseSubject; description?: string | null }[] =
      outline.children.length > 0
        ? outline.children.map((c) => ({ id: c.id, title: c.title, subject: c.subject, description: c.description }))
        : [{ id: outline.course.id, title: outline.course.title, subject: outline.course.subject, description: outline.course.description }]

    return targets.map((section) => {
      const chapters = outline.chapters.filter((ch) => ch.course_id === section.id)
      const lessons = outline.lessons.filter((l) => l.course_id === section.id)
      const quizzes = outline.quizzes.filter((q) => q.course_id === section.id)
      const lessonQuizzesByLesson = new Map<string, OutlineQuiz[]>()
      const standaloneQuizzes: OutlineQuiz[] = []
      quizzes.forEach((q) => {
        if (q.lesson_id) {
          const list = lessonQuizzesByLesson.get(q.lesson_id) || []
          list.push(q)
          lessonQuizzesByLesson.set(q.lesson_id, list)
        } else if (!isVerbalGolden(q) && verbalComprehensiveModelNumber(q) === null) {
          standaloneQuizzes.push(q)
        }
      })

      const chapterGroups = chapters.map((ch) => ({
        id: ch.id,
        title: ch.title,
        lessons: lessons.filter((l) => l.chapter_id === ch.id),
      }))
      const unassignedLessons = lessons.filter((l) => !l.chapter_id || !chapters.some((ch) => ch.id === l.chapter_id))
      if (unassignedLessons.length > 0) {
        chapterGroups.push({
          id: `unassigned-${section.id}`,
          title: chapters.length > 0 ? 'دروس إضافية' : 'الدروس',
          lessons: unassignedLessons,
        })
      }

      return {
        ...section,
        chapterGroups,
        lessonsCount: lessons.length,
        quizzesCount: quizzes.length,
        standaloneQuizGroups: section.subject === 'verbal'
          ? groupVerbalQuizzes(standaloneQuizzes)
          : [{ title: null, quizzes: standaloneQuizzes }].filter((group) => group.quizzes.length > 0),
        lessonQuizzesByLesson,
      }
    })
  }, [outline])

  function toggleSection(key: string) {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-12 h-12 rounded-full border-4 border-brand-pink border-t-transparent animate-spin" />
      </div>
    )
  }

  if (!outline) {
    return (
      <div className="min-h-screen py-20 text-center px-4">
        <BookOpen size={48} className="mx-auto mb-4 text-gray-300" />
        <h1 className="text-2xl font-black text-brand-navy mb-2">الكورس غير موجود</h1>
        <p className="text-gray-500 mb-6">تأكد من الرابط أو تصفّح الكورسات المتاحة على المنصة.</p>
        <Link to="/courses" className="btn-primary py-3 px-6 inline-flex items-center gap-2">
          <ArrowRight size={16} />
          العودة للكورسات
        </Link>
      </div>
    )
  }

  const { course } = outline
  const isVerbal = course.subject === 'verbal'
  const planCode = isVerbal ? 'verbal_6m' : 'quant_6m'
  const totalLessons = outline.lessons.length
  const totalQuizzes = outline.quizzes.length
  const freePreviewCount = outline.lessons.filter((l) => l.is_free_preview).length
  const studyPath = isVerbal ? VERBAL_DASHBOARD_PATH : '/dashboard'
  const checkoutPath = `/checkout?plan=${planCode}`
  const comboCheckoutPath = '/checkout?plan=combo_6m'

  return (
    <div className="min-h-screen py-10 bg-gray-50/70" dir="rtl">
      <div className="max-w-5xl mx-auto px-4">
        <div className="mb-6">
          <Link to="/courses" className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-purple hover:underline">
            <ArrowRight size={16} />
            العودة إلى جميع الكورسات
          </Link>
        </div>

        {/* Hero Card */}
        {outline.children.length > 0 ? (
          <section className="bg-white rounded-3xl shadow-sm border border-purple-100/80 overflow-hidden mb-8">
            <div className="bg-gradient-to-b from-purple-50/70 via-white to-pink-50/30 px-5 pt-7 pb-6 sm:px-7">
              {/* Centered framed root title */}
              <div className="flex flex-col items-center">
                <div className="inline-flex items-center justify-center rounded-2xl bg-gradient-to-l from-brand-purple via-brand-pink to-[#ff7d3a] p-[2px] shadow-md shadow-purple-200/70">
                  <div className="rounded-[14px] bg-white px-8 py-2">
                    <h1 className="text-2xl sm:text-3xl font-black leading-[1.55] py-1 bg-gradient-to-l from-brand-purple to-brand-pink bg-clip-text text-transparent">
                      {course.title}
                    </h1>
                  </div>
                </div>

                {/* Desktop 2-branch tree connector (lands dead-center on both cards) */}
                <svg
                  viewBox="0 0 1000 56"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="hidden md:block w-full h-12 overflow-visible"
                >
                  <defs>
                    <linearGradient id="courseBranchGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#D946C6" />
                      <stop offset="50%" stopColor="#8B1DF2" />
                      <stop offset="100%" stopColor="#D946C6" />
                    </linearGradient>
                  </defs>
                  {/* Trunk from title */}
                  <path
                    d="M 500 0 L 500 22"
                    fill="none"
                    stroke="url(#courseBranchGrad)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  {/* Right branch (in RTL: first card at 75%) */}
                  <path
                    d="M 500 22 Q 500 32 512 32 L 738 32 Q 750 32 750 42 L 750 52"
                    fill="none"
                    stroke="url(#courseBranchGrad)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  {/* Left branch (in RTL: second card at 25%) */}
                  <path
                    d="M 500 22 Q 500 32 488 32 L 262 32 Q 250 32 250 42 L 250 52"
                    fill="none"
                    stroke="url(#courseBranchGrad)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  {/* Endpoint dots */}
                  <circle cx="750" cy="52" r="4.5" fill="#8B1DF2" />
                  <circle cx="250" cy="52" r="4.5" fill="#D946C6" />
                </svg>

                {/* Mobile vertical connector */}
                <div className="md:hidden flex flex-col items-center py-1">
                  <span className="w-0.5 h-5 bg-gradient-to-b from-brand-purple to-brand-pink rounded-full" />
                  <span className="w-2 h-2 rounded-full bg-brand-pink" />
                </div>
              </div>

              {/* Two sub-course cards side by side */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {outline.children.map((child) => {
                  const childSection = sections.find((s) => s.id === child.id)
                  const childChaptersCount = outline.chapters.filter((ch) => ch.course_id === child.id).length
                  const childLessonsCount = childSection?.lessonsCount ?? 0
                  const childQuizzesCount = childSection?.quizzesCount ?? 0

                  return (
                    <div
                      key={child.id}
                      className="bg-white rounded-2xl border border-purple-100/90 shadow-sm overflow-hidden flex flex-col"
                    >
                      <div className="w-full aspect-video overflow-hidden">
                        {child.thumbnail_url ? (
                          <img
                            src={child.thumbnail_url}
                            alt={child.title}
                            className="w-full h-full object-cover block"
                          />
                        ) : (
                          <div className="gradient-bg w-full h-full flex flex-col items-center justify-center gap-1 px-4 text-center">
                            <span className="text-white font-black text-xl">{child.title}</span>
                          </div>
                        )}
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <div>
                          <h2 className="text-base sm:text-lg font-black text-brand-navy mb-2">{child.title}</h2>
                          {child.description ? (
                            <p className="text-xs text-gray-500 leading-relaxed mb-3 line-clamp-2">{child.description}</p>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-gray-500 pt-2 border-t border-gray-100">
                          {childChaptersCount > 0 && (
                            <span className="flex items-center gap-1">
                              <BookOpen size={13} className="text-brand-purple" />
                              {childChaptersCount} أبواب
                            </span>
                          )}
                          {childLessonsCount > 0 && (
                            <span className="flex items-center gap-1">
                              <PlayCircle size={13} className="text-brand-purple" />
                              {childLessonsCount} درس
                            </span>
                          )}
                          {child.title.includes('تأسيس') ? (
                            <>
                              <span className="flex items-center gap-1">
                                <ClipboardList size={13} className="text-brand-pink" />
                                310 سؤال
                              </span>
                              <span className="flex items-center gap-1 text-green-600">
                                <CheckCircle2 size={13} />
                                3 حصص مجانية
                              </span>
                            </>
                          ) : child.title.includes('الذهبية') ? (
                            <span className="flex items-center gap-1">
                              <ClipboardList size={13} className="text-brand-pink" />
                              1100 سؤال
                            </span>
                          ) : childQuizzesCount > 0 ? (
                            <span className="flex items-center gap-1">
                              <ClipboardList size={13} className="text-brand-pink" />
                              {childQuizzesCount} اختبار وتدريب
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Clean centered Payment Box underneath */}
            <div className="p-6 sm:p-7 border-t border-gray-100 bg-white">
              <div className="max-w-xl mx-auto">
                {isSubscribed ? (
                  <div className="space-y-3 text-center">
                    <div className="inline-flex items-center gap-2 text-sm font-black text-green-700 bg-green-50 px-4 py-2 rounded-full">
                      <CheckCircle2 size={16} />
                      أنت مشترك بالفعل في هذا الكورس
                    </div>
                    <Link to={studyPath} className="btn-primary w-full py-3.5 text-center block text-base">
                      ابدأ الدراسة الآن ←
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-black text-brand-navy inline-flex items-center gap-1">
                        119 <CurrencySymbol currency="SAR" />
                      </span>
                      <span className="text-sm font-bold text-gray-500">(6 أشهر)</span>
                    </div>
                    <Link to={checkoutPath} className="btn-primary w-full py-3.5 text-center block text-base">
                      اشترك الآن في {course.title}
                    </Link>
                    <Link
                      to={comboCheckoutPath}
                      className="w-full py-2.5 px-4 rounded-xl border border-purple-200 bg-purple-50/70 text-brand-purple font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 hover:bg-purple-100/70 transition text-center"
                    >
                      أو احصل على الباكدج الشامل (الكمي + اللفظي) بـ 199 ريال ووفّر 39 ريال
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </section>
        ) : (
          <section className="bg-white rounded-3xl shadow-sm border border-purple-100/80 overflow-hidden mb-8">
            <div className="bg-gradient-to-b from-pink-50/70 via-white to-purple-50/30 px-5 pt-7 pb-6 sm:px-7">
              {/* Centered framed root title */}
              <div className="flex flex-col items-center">
                <div className="inline-flex items-center justify-center rounded-2xl bg-gradient-to-l from-brand-purple via-brand-pink to-[#ff7d3a] p-[2px] shadow-md shadow-pink-200/70">
                  <div className="rounded-[14px] bg-white px-8 py-2">
                    <h1 className="text-2xl sm:text-3xl font-black leading-[1.55] py-1 bg-gradient-to-l from-brand-pink to-brand-purple bg-clip-text text-transparent">
                      {course.title}
                    </h1>
                  </div>
                </div>

                {/* Clean vertical connector */}
                <div className="flex flex-col items-center py-1.5">
                  <span className="w-0.5 h-7 bg-gradient-to-b from-brand-purple to-brand-pink rounded-full" />
                  <span className="w-2.5 h-2.5 rounded-full bg-brand-pink" />
                </div>
              </div>

              {/* Centered course card matching Quant style */}
              <div className="max-w-xl mx-auto bg-white rounded-2xl border border-pink-100/90 shadow-sm overflow-hidden flex flex-col">
                <div className="w-full aspect-video overflow-hidden">
                  {course.thumbnail_url ? (
                    <img
                      src={course.thumbnail_url}
                      alt={course.title}
                      className="w-full h-full object-cover block"
                    />
                  ) : (
                    <div className="gradient-bg w-full h-full flex flex-col items-center justify-center gap-2 px-6 text-center">
                      <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold text-white">
                        {isVerbal ? 'القسم اللفظي' : 'القسم الكمي'}
                      </span>
                      <span className="text-white font-black text-3xl">{course.title}</span>
                    </div>
                  )}
                </div>
                <div className="p-4 sm:p-5">
                  <p className="text-xs sm:text-sm text-gray-500 leading-relaxed mb-3">
                    {isVerbal
                      ? 'من الصفر إلى أعلى درجة في اللفظي — شرح مبسّط لكل المهارات وتدريب مكثّف يختصر عليك شهور المذاكرة.'
                      : course.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-gray-500 pt-2.5 border-t border-gray-100">
                    {outline.chapters.length > 0 && (
                      <span className="flex items-center gap-1">
                        <BookOpen size={13} className="text-brand-pink" />
                        {outline.chapters.length} أبواب
                      </span>
                    )}
                    {totalLessons > 0 && (
                      <span className="flex items-center gap-1">
                        <PlayCircle size={13} className="text-brand-pink" />
                        {totalLessons} درس
                      </span>
                    )}
                    {isVerbal ? (
                      <span className="flex items-center gap-1">
                        <ClipboardList size={13} className="text-brand-purple" />
                        أكثر من 1000 بنك سؤال
                      </span>
                    ) : totalQuizzes > 0 ? (
                      <span className="flex items-center gap-1">
                        <ClipboardList size={13} className="text-brand-purple" />
                        {totalQuizzes} اختبار وتدريب
                      </span>
                    ) : null}
                    {freePreviewCount > 0 && (
                      <span className="flex items-center gap-1 text-green-600">
                        <CheckCircle2 size={13} />
                        {freePreviewCount} حصص مجانية
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Clean centered Payment Box underneath */}
            <div className="p-6 sm:p-7 border-t border-gray-100 bg-white">
              <div className="max-w-xl mx-auto">
                {isSubscribed ? (
                  <div className="space-y-3 text-center">
                    <div className="inline-flex items-center gap-2 text-sm font-black text-green-700 bg-green-50 px-4 py-2 rounded-full">
                      <CheckCircle2 size={16} />
                      أنت مشترك بالفعل في هذا الكورس
                    </div>
                    <Link to={studyPath} className="btn-primary w-full py-3.5 text-center block text-base">
                      ابدأ الدراسة الآن ←
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-black text-brand-navy inline-flex items-center gap-1">
                        119 <CurrencySymbol currency="SAR" />
                      </span>
                      <span className="text-sm font-bold text-gray-500">(6 أشهر)</span>
                    </div>
                    <Link to={checkoutPath} className="btn-primary w-full py-3.5 text-center block text-base">
                      اشترك الآن في {course.title}
                    </Link>
                    <Link
                      to={comboCheckoutPath}
                      className="w-full py-2.5 px-4 rounded-xl border border-purple-200 bg-purple-50/70 text-brand-purple font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 hover:bg-purple-100/70 transition text-center"
                    >
                      أو احصل على الباكدج الشامل (الكمي + اللفظي) بـ 199 ريال ووفّر 39 ريال
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Course Curriculum (Locked Preview) */}
        <section className="space-y-5">
          <div>
            <h2 className="text-2xl font-black text-brand-navy">محتويات الكورس</h2>
            <p className="text-sm text-gray-500 mt-1">
              {isSubscribed ? (
                'جميع الدروس والاختبارات مفتوحة لك في حسابك.'
              ) : freePreviewCount > 0 ? (
                <>
                  <strong className="font-black text-brand-navy">جرّب أول {freePreviewCount} حصص مجانًا الآن</strong> — وشاهد أسلوب الشرح بنفسك، وباقي المنهج يفتح لك فورًا بعد الاشتراك.
                </>
              ) : (
                <>
                  <strong className="font-black text-brand-navy">استعرض المنهج كاملًا الآن</strong> — وفور اشتراكك تنفتح لك جميع الدروس والاختبارات تلقائيًا خلال ثوانٍ.
                </>
              )}
            </p>
          </div>

          {totalLessons === 0 && totalQuizzes === 0 && isVerbal ? (
            <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-lg font-black text-brand-navy">محاور كورس «{course.title}»</h3>
                <span className="text-xs font-bold text-gray-400">تُضاف الدروس والاختبارات داخل المسار</span>
              </div>
              <div className="divide-y divide-gray-100">
                {VERBAL_SYLLABUS_PREVIEW.map((item, idx) => (
                  <div key={item.title} className="py-4 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <span className="w-8 h-8 rounded-xl bg-pink-50 text-brand-pink font-black text-sm flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div>
                        <p className="font-black text-brand-navy text-sm sm:text-base">{item.title}</p>
                        <p className="text-xs sm:text-sm text-gray-500 mt-0.5">{item.desc}</p>
                      </div>
                    </div>
                    {!isSubscribed && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-gray-400 shrink-0">
                        <Lock size={14} />
                        للمشتركين
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            sections.map((section) => {
              const isMultiSection = sections.length > 1
              const isSectionOpen = !isMultiSection || Boolean(openSections[section.id])

              return (
                <div key={section.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                  {isMultiSection && (
                    <button
                      type="button"
                      onClick={() => toggleSection(section.id)}
                      className="w-full px-6 py-5 flex items-center justify-between gap-4 text-right hover:bg-purple-50/30 transition"
                    >
                      <div>
                        <h3 className="text-lg sm:text-xl font-black text-brand-navy">{section.title}</h3>
                        <p className="text-xs sm:text-sm text-gray-500 mt-1">
                          {section.lessonsCount > 0 ? `${section.lessonsCount} درس` : ''}
                          {section.lessonsCount > 0 && (section.title.includes('تأسيس') || section.title.includes('الذهبية') || section.quizzesCount > 0) ? ' · ' : ''}
                          {section.title.includes('تأسيس')
                            ? '310 سؤال'
                            : section.title.includes('الذهبية')
                              ? '1100 سؤال'
                              : section.quizzesCount > 0
                                ? `${section.quizzesCount} اختبار وتدريب`
                                : ''}
                        </p>
                      </div>
                      <span className="w-9 h-9 rounded-xl bg-purple-50 text-brand-purple flex items-center justify-center shrink-0">
                        {isSectionOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </span>
                    </button>
                  )}

                  {isSectionOpen && (
                    <div className={isMultiSection ? 'border-t border-gray-100 p-4 sm:p-6 space-y-4' : 'p-4 sm:p-6 space-y-4'}>
                      {section.chapterGroups.map((group) => {
                        const chKey = `ch:${group.id}`
                        const chOpen = section.chapterGroups.length <= 1 || openSections[chKey] !== false
                        return (
                          <div key={group.id} className="rounded-2xl border border-gray-100 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setOpenSections((prev) => ({ ...prev, [chKey]: !chOpen }))}
                              className="w-full px-4 sm:px-5 py-3.5 bg-gray-50/80 flex items-center justify-between gap-3 text-right"
                            >
                              <div className="flex items-center gap-2.5">
                                <BookOpen size={16} className="text-brand-purple shrink-0" />
                                <span className="font-black text-brand-navy text-sm sm:text-base">{group.title}</span>
                                <span className="text-xs font-bold text-gray-400">({group.lessons.length} درس)</span>
                              </div>
                              {section.chapterGroups.length > 1 && (
                                chOpen ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />
                              )}
                            </button>

                            {chOpen && (
                              <ul className="divide-y divide-gray-100">
                                {group.lessons.map((lesson, idx) => {
                                  const canOpen = isSubscribed || lesson.is_free_preview
                                  const lessonHref = lesson.chapter_id
                                    ? `/learn/${lesson.course_id}/${lesson.chapter_id}/${lesson.id}`
                                    : `/learn/${lesson.course_id}?lesson=${lesson.id}`
                                  const linkedQuizzes = section.lessonQuizzesByLesson.get(lesson.id) || []

                                  return (
                                    <li key={lesson.id} className="px-4 sm:px-5 py-3.5 hover:bg-purple-50/20 transition">
                                      <div className="flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3.5 min-w-0">
                                          {lesson.thumbnail_url ? (
                                            canOpen ? (
                                              <Link
                                                to={lessonHref}
                                                className="relative w-24 sm:w-28 aspect-video rounded-xl overflow-hidden shrink-0 border border-purple-100 shadow-sm group"
                                              >
                                                <img
                                                  src={lesson.thumbnail_url}
                                                  alt={lesson.title}
                                                  loading="lazy"
                                                  className="w-full h-full object-cover block group-hover:scale-105 transition-transform duration-300"
                                                />
                                                <span className="absolute inset-0 bg-black/20 group-hover:bg-black/30 transition flex items-center justify-center">
                                                  <span className="w-7 h-7 rounded-full bg-white/95 text-green-600 flex items-center justify-center shadow">
                                                    <PlayCircle size={16} />
                                                  </span>
                                                </span>
                                              </Link>
                                            ) : (
                                              <div className="relative w-24 sm:w-28 aspect-video rounded-xl overflow-hidden shrink-0 border border-gray-200/80 shadow-xs">
                                                <img
                                                  src={lesson.thumbnail_url}
                                                  alt={lesson.title}
                                                  loading="lazy"
                                                  className="w-full h-full object-cover block"
                                                />
                                                <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 backdrop-blur-xs text-white flex items-center justify-center">
                                                  <Lock size={12} />
                                                </span>
                                              </div>
                                            )
                                          ) : (
                                            <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${canOpen ? 'bg-green-50 text-green-600' : 'bg-gray-100 text-gray-400'}`}>
                                              {canOpen ? <PlayCircle size={18} /> : <Lock size={15} />}
                                            </span>
                                          )}
                                          <div className="min-w-0">
                                            <p className="font-bold text-brand-navy text-sm sm:text-[15px] truncate">
                                              {idx + 1}. {lesson.title}
                                            </p>
                                            <div className="flex items-center gap-2 text-xs text-gray-400 mt-1 flex-wrap">
                                              {lesson.duration_minutes ? <span>{lesson.duration_minutes} دقيقة</span> : null}
                                              {linkedQuizzes.length > 0 && (
                                                <span>· {linkedQuizzes.length} اختبار قياس مستوى</span>
                                              )}
                                            </div>
                                          </div>
                                        </div>

                                        {canOpen ? (
                                          <Link
                                            to={lessonHref}
                                            className="shrink-0 rounded-full bg-green-50 text-green-700 px-3.5 py-1.5 text-xs font-black hover:bg-green-100 transition"
                                          >
                                            {isSubscribed ? 'مشاهدة' : 'معاينة مجانية'}
                                          </Link>
                                        ) : (
                                          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-gray-100 text-gray-500 px-3 py-1 text-xs font-bold">
                                            <Lock size={12} />
                                            مقفول
                                          </span>
                                        )}
                                      </div>
                                    </li>
                                  )
                                })}
                              </ul>
                            )}
                          </div>
                        )
                      })}

                      {section.standaloneQuizGroups.map((group) => (
                        <div key={group.title || 'general'} className="rounded-2xl border border-purple-100/80 overflow-hidden">
                          <div className="px-4 sm:px-5 py-3.5 bg-purple-50/50 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <ClipboardList size={16} className="text-brand-purple" />
                              <span className="font-black text-brand-navy text-sm sm:text-base">
                                {group.title || 'الاختبارات والتدريبات'} ({group.quizzes.length})
                              </span>
                            </div>
                          </div>
                          <ul className="divide-y divide-gray-100">
                            {group.quizzes.map((quiz, idx) => {
                              const canOpenQuiz = isSubscribed || Boolean(quiz.is_free)
                              return (
                              <li key={quiz.id} className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${canOpenQuiz ? (isSubscribed ? 'bg-purple-50 text-brand-purple' : 'bg-emerald-50 text-emerald-600') : 'bg-gray-100 text-gray-400'}`}>
                                    {canOpenQuiz ? <ClipboardList size={16} /> : <Lock size={15} />}
                                  </span>
                                  <span className="font-bold text-brand-navy text-sm truncate">
                                    {group.title ? quiz.title : `${idx + 1}. ${quiz.title}`}
                                  </span>
                                </div>
                                {canOpenQuiz ? (
                                  <Link
                                    to={`/quiz/${quiz.id}`}
                                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-black transition ${isSubscribed ? 'bg-purple-50 text-brand-purple hover:bg-purple-100' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}`}
                                  >
                                    {isSubscribed ? 'ابدأ الاختبار' : 'جرّب مجانًا'}
                                  </Link>
                                ) : (
                                  <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-gray-100 text-gray-500 px-3 py-1 text-xs font-bold">
                                    <Lock size={12} />
                                    مقفول
                                  </span>
                                )}
                              </li>
                              )
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </section>
      </div>
    </div>
  )
}
