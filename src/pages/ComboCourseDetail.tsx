import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Lock,
  PlayCircle,
  BadgePercent,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { VERBAL_DASHBOARD_PATH } from '../components/StudentSubjectCovers'
import CurrencySymbol from '../components/CurrencySymbol'
import { WEB_PLANS_BY_CODE } from '../lib/subscriptionPlans'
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

const TRACK_DESCRIPTIONS = {
  quantitative:
    'من الصفر إلى أعلى درجة في الكمي — تأسيس ممتع وطرق حل سريعة تخليك تقفل في الاختبار.',
  verbal:
    'من الصفر إلى أعلى درجة في اللفظي — شرح مبسّط لكل المهارات وتدريب مكثّف يختصر عليك شهور المذاكرة.',
}

export default function ComboCourseDetail() {
  const { user, profile } = useAuth()
  const [quantOutline, setQuantOutline] = useState<CourseOutline | null>(null)
  const [verbalOutline, setVerbalOutline] = useState<CourseOutline | null>(null)
  const [enrolledCourseIds, setEnrolledCourseIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({})

  useEffect(() => {
    const previousTitle = document.title
    document.title = 'الباكدج الشامل — بابا الكمي وبابا اللفظي معًا | قدرات المغربي'
    return () => {
      document.title = previousTitle
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)

    const nowIso = new Date().toISOString()

    async function loadComboData() {
      const [rootsRes, thumbRes, enrollRes] = await Promise.all([
        supabase
          .from('courses')
          .select('id, subject, order_index')
          .eq('is_published', true)
          .is('parent_course_id', null)
          .order('order_index', { ascending: true }),
        supabase.from('lesson_public_outline').select('id, thumbnail_url'),
        user && profile?.role === 'student'
          ? supabase
              .from('enrollments')
              .select('course_id')
              .eq('student_id', user.id)
              .eq('payment_status', 'paid')
              .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
          : Promise.resolve({ data: [] as { course_id: string }[] }),
      ])

      const roots = (rootsRes.data || []) as { id: string; subject: CourseSubject; order_index: number }[]
      const quantRoot = roots.find((c) => c.subject !== 'verbal')
      const verbalRoot = roots.find((c) => c.subject === 'verbal')

      const [quantRes, verbalRes] = await Promise.all([
        quantRoot
          ? supabase.rpc('get_course_public_outline', { p_course_id: quantRoot.id })
          : Promise.resolve({ data: null }),
        verbalRoot
          ? supabase.rpc('get_course_public_outline', { p_course_id: verbalRoot.id })
          : Promise.resolve({ data: null }),
      ])

      if (cancelled) return

      const thumbByLessonId: Record<string, string | null> = {}
      ;(thumbRes.data || []).forEach((row: any) => {
        if (row?.id && row?.thumbnail_url) {
          thumbByLessonId[row.id] = row.thumbnail_url
        }
      })

      const enrichOutline = (raw: CourseOutline | null): CourseOutline | null => {
        if (!raw) return null
        return {
          ...raw,
          lessons: raw.lessons.map((lesson) => ({
            ...lesson,
            thumbnail_url: lesson.thumbnail_url || thumbByLessonId[lesson.id] || null,
          })),
        }
      }

      const enrichedQuant = enrichOutline(quantRes.data as CourseOutline | null)
      const enrichedVerbal = enrichOutline(verbalRes.data as CourseOutline | null)

      setQuantOutline(enrichedQuant)
      setVerbalOutline(enrichedVerbal)
      setEnrolledCourseIds(new Set((enrollRes.data || []).map((row: any) => row.course_id)))

      const initialOpen: Record<string, boolean> = {}
      if (enrichedQuant) {
        const firstQuantTarget = enrichedQuant.children[0]?.id || enrichedQuant.course.id
        initialOpen[firstQuantTarget] = true
        if (enrichedQuant.chapters.length > 0) {
          initialOpen[`ch:${enrichedQuant.chapters[0].id}`] = true
        }
      }
      setOpenSections(initialOpen)
      setLoading(false)
    }

    loadComboData()
    return () => { cancelled = true }
  }, [user?.id, profile?.role])

  const outlines = useMemo(
    () => [quantOutline, verbalOutline].filter((item): item is CourseOutline => item !== null),
    [quantOutline, verbalOutline]
  )

  const sections = useMemo(() => {
    return outlines.flatMap((outline) => {
      const targets: {
        id: string
        title: string
        subject: CourseSubject
        parentTitle: string
        isSubscribed: boolean
      }[] =
        outline.children.length > 0
          ? outline.children.map((c) => ({
              id: c.id,
              title: c.title,
              subject: c.subject,
              parentTitle: outline.course.title,
              isSubscribed:
                enrolledCourseIds.has(outline.course.id) || enrolledCourseIds.has(c.id),
            }))
          : [
              {
                id: outline.course.id,
                title: outline.course.title,
                subject: outline.course.subject,
                parentTitle: outline.course.title,
                isSubscribed: enrolledCourseIds.has(outline.course.id),
              },
            ]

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
        const unassignedLessons = lessons.filter(
          (l) => !l.chapter_id || !chapters.some((ch) => ch.id === l.chapter_id)
        )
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
          standaloneQuizGroups:
            section.subject === 'verbal'
              ? groupVerbalQuizzes(standaloneQuizzes)
              : [{ title: null, quizzes: standaloneQuizzes }].filter((group) => group.quizzes.length > 0),
          lessonQuizzesByLesson,
        }
      })
    })
  }, [outlines, enrolledCourseIds])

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

  if (outlines.length === 0) {
    return (
      <div className="min-h-screen py-20 text-center px-4">
        <BookOpen size={48} className="mx-auto mb-4 text-gray-300" />
        <h1 className="text-2xl font-black text-brand-navy mb-2">الباكدج غير متاح حاليًا</h1>
        <p className="text-gray-500 mb-6">تصفّح الكورسات المتاحة على المنصة.</p>
        <Link to="/courses" className="btn-primary py-3 px-6 inline-flex items-center gap-2">
          <ArrowRight size={16} />
          العودة للكورسات
        </Link>
      </div>
    )
  }

  const comboPlan = WEB_PLANS_BY_CODE.combo_6m
  const quantSubscribed = quantOutline
    ? [quantOutline.course.id, ...quantOutline.children.map((c) => c.id)].some((cid) =>
        enrolledCourseIds.has(cid)
      )
    : false
  const verbalSubscribed = verbalOutline
    ? [verbalOutline.course.id, ...verbalOutline.children.map((c) => c.id)].some((cid) =>
        enrolledCourseIds.has(cid)
      )
    : false
  const subscribedAll = Boolean(quantOutline && verbalOutline && quantSubscribed && verbalSubscribed)
  const totalFreePreviews = outlines.reduce(
    (sum, item) => sum + item.lessons.filter((l) => l.is_free_preview).length,
    0
  )

  return (
    <div className="min-h-screen py-10 bg-gray-50/70" dir="rtl">
      <div className="max-w-5xl mx-auto px-4">
        <div className="mb-6">
          <Link to="/courses" className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-purple hover:underline">
            <ArrowRight size={16} />
            العودة إلى جميع الكورسات
          </Link>
        </div>

        {/* Hero Section matching Quant/Verbal detail pages */}
        <section className="bg-white rounded-3xl shadow-sm border border-purple-100/80 overflow-hidden mb-8">
          <div className="bg-gradient-to-b from-purple-50/70 via-white to-pink-50/30 px-5 pt-7 pb-6 sm:px-7">
            {/* Centered framed root title */}
            <div className="flex flex-col items-center">
              <span className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-l from-brand-purple to-brand-pink px-3.5 py-1 text-xs font-black text-white shadow-sm">
                <BadgePercent size={14} />
                الأكثر توفيرًا · كمي + لفظي معًا
              </span>
              <div className="inline-flex items-center justify-center rounded-2xl bg-gradient-to-l from-brand-purple via-brand-pink to-[#ff7d3a] p-[2px] shadow-md shadow-purple-200/70">
                <div className="rounded-[14px] bg-white px-8 py-2">
                  <h1 className="text-2xl sm:text-3xl font-black leading-[1.55] py-1 bg-gradient-to-l from-brand-purple via-brand-pink to-[#ff6a2b] bg-clip-text text-transparent">
                    {comboPlan.cardTitle}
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
                  <linearGradient id="comboBranchGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#D946C6" />
                    <stop offset="50%" stopColor="#8B1DF2" />
                    <stop offset="100%" stopColor="#ff6a2b" />
                  </linearGradient>
                </defs>
                <path
                  d="M 500 0 L 500 22"
                  fill="none"
                  stroke="url(#comboBranchGrad)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path
                  d="M 500 22 Q 500 32 512 32 L 738 32 Q 750 32 750 42 L 750 52"
                  fill="none"
                  stroke="url(#comboBranchGrad)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path
                  d="M 500 22 Q 500 32 488 32 L 262 32 Q 250 32 250 42 L 250 52"
                  fill="none"
                  stroke="url(#comboBranchGrad)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx="750" cy="52" r="4.5" fill="#8B1DF2" />
                <circle cx="250" cy="52" r="4.5" fill="#D946C6" />
              </svg>

              {/* Mobile vertical connector */}
              <div className="md:hidden flex flex-col items-center py-1">
                <span className="w-0.5 h-5 bg-gradient-to-b from-brand-purple to-brand-pink rounded-full" />
                <span className="w-2 h-2 rounded-full bg-brand-pink" />
              </div>
            </div>

            {/* Two included courses side by side: بابا الكمي + بابا اللفظي */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {outlines.map((item) => {
                const isVerbal = item.course.subject === 'verbal'
                const chaptersCount = item.chapters.length
                const lessonsCount = item.lessons.length
                const freeCount = item.lessons.filter((l) => l.is_free_preview).length

                return (
                  <Link
                    key={item.course.id}
                    to={`/courses/${item.course.id}`}
                    className="group bg-white rounded-2xl border border-purple-100/90 shadow-sm hover:shadow-md hover:border-purple-200 transition-all overflow-hidden flex flex-col"
                  >
                    <div className="w-full aspect-video overflow-hidden">
                      {item.course.thumbnail_url ? (
                        <img
                          src={item.course.thumbnail_url}
                          alt={item.course.title}
                          className="w-full h-full object-cover block group-hover:scale-[1.02] transition-transform duration-300"
                        />
                      ) : (
                        <div className="gradient-bg w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center">
                          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            {isVerbal ? 'القسم اللفظي' : 'القسم الكمي'}
                          </span>
                          <span className="text-white font-black text-2xl">{item.course.title}</span>
                        </div>
                      )}
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                              isVerbal ? 'bg-pink-50 text-brand-pink' : 'bg-purple-50 text-brand-purple'
                            }`}
                          >
                            {isVerbal ? 'القسم اللفظي' : 'القسم الكمي'}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-brand-purple group-hover:underline">
                            استعرض التفاصيل
                            <ArrowLeft size={13} />
                          </span>
                        </div>
                        <h2 className="text-lg font-black text-brand-navy mb-1.5">{item.course.title}</h2>
                        <p className="text-xs text-gray-500 leading-relaxed mb-3">
                          {isVerbal ? TRACK_DESCRIPTIONS.verbal : TRACK_DESCRIPTIONS.quantitative}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-gray-500 pt-2.5 border-t border-gray-100">
                        {chaptersCount > 0 && (
                          <span className="flex items-center gap-1">
                            <BookOpen size={13} className={isVerbal ? 'text-brand-pink' : 'text-brand-purple'} />
                            {chaptersCount} أبواب
                          </span>
                        )}
                        {lessonsCount > 0 && (
                          <span className="flex items-center gap-1">
                            <PlayCircle size={13} className={isVerbal ? 'text-brand-pink' : 'text-brand-purple'} />
                            {lessonsCount} درس
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <ClipboardList size={13} className={isVerbal ? 'text-brand-purple' : 'text-brand-pink'} />
                          {isVerbal ? 'أكثر من 1000 بنك سؤال' : '2000 بنك سؤال'}
                        </span>
                        {freeCount > 0 && (
                          <span className="flex items-center gap-1 text-green-600">
                            <CheckCircle2 size={13} />
                            {freeCount} حصص مجانية
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                )
              })}
            </div>
          </div>

          {/* Clean centered Payment Box underneath */}
          <div className="p-6 sm:p-7 border-t border-gray-100 bg-white">
            <div className="max-w-xl mx-auto">
              {subscribedAll ? (
                <div className="space-y-3 text-center">
                  <div className="inline-flex items-center gap-2 text-sm font-black text-green-700 bg-green-50 px-4 py-2 rounded-full">
                    <CheckCircle2 size={16} />
                    أنت مشترك بالفعل في الباكدج الشامل (الكمي + اللفظي)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Link to="/dashboard" className="btn-primary py-3 text-center block text-sm">
                      ابدأ دراسة الكمي ←
                    </Link>
                    <Link to={VERBAL_DASHBOARD_PATH} className="btn-primary py-3 text-center block text-sm">
                      ابدأ دراسة اللفظي ←
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between flex-wrap gap-2">
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <span className="text-3xl font-black text-[#ff6a2b] inline-flex items-center gap-1">
                        {comboPlan.priceSar} <CurrencySymbol currency="SAR" />
                      </span>
                      <span className="relative inline-flex items-center gap-0.5 text-base font-black text-slate-500">
                        <span>300</span>
                        <CurrencySymbol currency="SAR" className="text-xs" />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -inset-x-1 top-1/2 h-[2px] -translate-y-1/2 -rotate-6 rounded-full bg-amber-400"
                        />
                      </span>
                      <span className="text-sm font-bold text-gray-500">({comboPlan.durationMonths} أشهر)</span>
                    </div>
                    <span className="rounded-full bg-green-50 text-green-700 px-3 py-1 text-xs font-black">
                      وفّر 39 ريال عن الاشتراك المنفصل
                    </span>
                  </div>
                  <Link to="/checkout?plan=combo_6m" className="btn-primary w-full py-3.5 text-center block text-base">
                    اشترك الآن في الباكدج الشامل
                  </Link>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Combined Curriculum Preview */}
        <section className="space-y-5">
          <div>
            <h2 className="text-2xl font-black text-brand-navy">محتويات الباكدج الشامل</h2>
            <p className="text-sm text-gray-500 mt-1">
              {subscribedAll ? (
                'جميع دروس واختبارات الكمي واللفظي مفتوحة لك في حسابك.'
              ) : totalFreePreviews > 0 ? (
                <>
                  <strong className="font-black text-brand-navy">جرّب أول {totalFreePreviews} حصص مجانًا الآن</strong> — وشاهد أسلوب الشرح بنفسك، وباقي منهج الكمي واللفظي يفتح لك فورًا بعد الاشتراك.
                </>
              ) : (
                <>
                  <strong className="font-black text-brand-navy">استعرض منهج الكمي واللفظي كاملًا الآن</strong> — وفور اشتراكك تنفتح لك جميع الدروس والاختبارات تلقائيًا خلال ثوانٍ.
                </>
              )}
            </p>
          </div>

          {sections.map((section) => {
            const isSectionOpen = Boolean(openSections[section.id])
            const isVerbalSection = section.subject === 'verbal'

            return (
              <div key={section.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="w-full px-6 py-5 flex items-center justify-between gap-4 text-right hover:bg-purple-50/30 transition"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                          isVerbalSection ? 'bg-pink-50 text-brand-pink' : 'bg-purple-50 text-brand-purple'
                        }`}
                      >
                        {isVerbalSection ? 'القسم اللفظي' : 'القسم الكمي'}
                      </span>
                    </div>
                    <h3 className="text-lg sm:text-xl font-black text-brand-navy">{section.title}</h3>
                    <p className="text-xs sm:text-sm text-gray-500 mt-1">
                      {section.lessonsCount > 0 ? `${section.lessonsCount} درس` : ''}
                      {section.lessonsCount > 0 &&
                      (section.title.includes('تأسيس') ||
                        section.title.includes('الذهبية') ||
                        isVerbalSection ||
                        section.quizzesCount > 0)
                        ? ' · '
                        : ''}
                      {section.title.includes('تأسيس')
                        ? '310 سؤال'
                        : section.title.includes('الذهبية')
                          ? '1100 سؤال'
                          : isVerbalSection
                            ? 'أكثر من 1000 بنك سؤال'
                            : section.quizzesCount > 0
                              ? `${section.quizzesCount} اختبار وتدريب`
                              : ''}
                    </p>
                  </div>
                  <span className="w-9 h-9 rounded-xl bg-purple-50 text-brand-purple flex items-center justify-center shrink-0">
                    {isSectionOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </span>
                </button>

                {isSectionOpen && (
                  <div className="border-t border-gray-100 p-4 sm:p-6 space-y-4">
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
                              <BookOpen size={16} className={isVerbalSection ? 'text-brand-pink shrink-0' : 'text-brand-purple shrink-0'} />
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
                                const canOpen = section.isSubscribed || lesson.is_free_preview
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
                                          {section.isSubscribed ? 'مشاهدة' : 'معاينة مجانية'}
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
                            const canOpenQuiz = section.isSubscribed || Boolean(quiz.is_free)
                            return (
                            <li key={quiz.id} className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${canOpenQuiz ? (section.isSubscribed ? 'bg-purple-50 text-brand-purple' : 'bg-emerald-50 text-emerald-600') : 'bg-gray-100 text-gray-400'}`}>
                                  {canOpenQuiz ? <ClipboardList size={16} /> : <Lock size={15} />}
                                </span>
                                <span className="font-bold text-brand-navy text-sm truncate">
                                  {group.title ? quiz.title : `${idx + 1}. ${quiz.title}`}
                                </span>
                              </div>
                              {canOpenQuiz ? (
                                <Link
                                  to={`/quiz/${quiz.id}`}
                                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-black transition ${section.isSubscribed ? 'bg-purple-50 text-brand-purple hover:bg-purple-100' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}`}
                                >
                                  {section.isSubscribed ? 'ابدأ الاختبار' : 'جرّب مجانًا'}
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
          })}
        </section>
      </div>
    </div>
  )
}
