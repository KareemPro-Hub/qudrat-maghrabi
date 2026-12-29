import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Users, HelpCircle, CheckCircle2, BadgePercent } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { WEB_PLANS_BY_CODE } from '../lib/subscriptionPlans'
import { PRIVATE_TUTORING_PATH, PRIVATE_TUTORING_PRICE_SAR } from '../lib/privateTutoring'
import CurrencySymbol from '../components/CurrencySymbol'
import { Course } from '../types'

const COMBO_COVER_PATH = '/courses/combo-bundle-cover.webp'

const COURSE_CARD_DESCRIPTIONS = {
  quantitative:
    'من الصفر إلى أعلى درجة في الكمي — تأسيس ممتع وطرق حل سريعة تخليك تقفل في الاختبار.',
  verbal:
    'من الصفر إلى أعلى درجة في اللفظي — شرح مبسّط لكل المهارات وتدريب مكثّف يختصر عليك شهور المذاكرة.',
  combo:
    'وفّر وقتك وميزانيتك — احصل على بابا الكمي وبابا اللفظي معًا لمدة 6 أشهر في مسار واحد متكامل يوصلك لأعلى درجة.',
}

const QUESTION_BANK_LABELS = {
  quantitative: '2000 بنك سؤال',
  verbal: 'أكثر من 1000 بنك سؤال',
  combo: 'أكثر من 3000 بنك سؤال',
}

function subjectRank(course: Course) {
  return course.subject === 'verbal' ? 1 : 0
}

function CoursePriceDisplay({
  oldPrice,
  price,
  durationMonths,
  accentClass,
}: {
  oldPrice: number
  price: number
  durationMonths: number
  accentClass: string
}) {
  return (
    <div className="flex flex-col items-start leading-none">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="relative inline-flex items-center gap-0.5 text-[18px] font-black text-slate-600">
          <span>{oldPrice}</span>
          <CurrencySymbol currency="SAR" className="text-[14px]" />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-1 top-1/2 h-[2px] -translate-y-1/2 -rotate-6 rounded-full bg-amber-400"
          />
        </span>
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-500">
          {durationMonths} أشهر
        </span>
      </div>
      <div className={`inline-flex items-baseline gap-1 font-black ${accentClass}`}>
        <span className="text-[28px] leading-none tracking-tight">{price}</span>
        <CurrencySymbol currency="SAR" className="text-lg" />
      </div>
    </div>
  )
}

export default function Courses() {
  const { user, profile } = useAuth()
  const [courses, setCourses] = useState<Course[]>([])
  const [childCountByParent, setChildCountByParent] = useState<Record<string, number>>({})
  const [activeCourseIds, setActiveCourseIds] = useState<Set<string>>(new Set())
  const [registeredStudentsCount, setRegisteredStudentsCount] = useState<number | null>(null)
  const [comboCoverMissing, setComboCoverMissing] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const nowIso = new Date().toISOString()

    async function loadCourses() {
      const [coursesRes, statsRes, enrollRes, studentsCountRes] = await Promise.all([
        supabase
          .from('courses')
          .select('*')
          .eq('is_published', true)
          .order('order_index', { ascending: true }),
        supabase.from('course_public_stats').select('course_id, lessons_count, enrolled_count'),
        user && profile?.role === 'student'
          ? supabase
              .from('enrollments')
              .select('course_id')
              .eq('student_id', user.id)
              .eq('payment_status', 'paid')
              .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
          : Promise.resolve({ data: [] as { course_id: string }[] }),
        supabase.rpc('get_public_registered_students_count'),
      ])

      const statsByCourse: Record<string, { lessons_count: number; enrolled_count: number }> = {}
      const rawStats = statsRes.data || []

      if (rawStats.length > 0) {
        rawStats.forEach((s: any) => {
          statsByCourse[s.course_id] = {
            lessons_count: Number(s.lessons_count) || 0,
            enrolled_count: Number(s.enrolled_count) || 0,
          }
        })
      } else if (user) {
        const rpcRes = await supabase.rpc('get_course_stats')
        ;(rpcRes.data || []).forEach((s: any) => {
          statsByCourse[s.course_id] = {
            lessons_count: Number(s.lessons_count) || 0,
            enrolled_count: Number(s.enrolled_count) || 0,
          }
        })
      }

      const merged = (coursesRes.data || []).map((c: any) => ({
        ...c,
        lessons_count: statsByCourse[c.id]?.lessons_count ?? 0,
        enrolled_count: statsByCourse[c.id]?.enrolled_count ?? 0,
      }))

      const childCounts: Record<string, number> = {}
      // دروس الباقة منشورة تحت الكورسات الفرعية، فبنجمع دروس الكورسات
      // اللي جواها عشان الرقم يعبّر عن اللي الطالب هياخده فعلًا.
      const childLessons: Record<string, number> = {}
      const maxChildEnrolled: Record<string, number> = {}
      merged.forEach((c: any) => {
        if (c.parent_course_id) {
          childCounts[c.parent_course_id] = (childCounts[c.parent_course_id] || 0) + 1
          childLessons[c.parent_course_id] = (childLessons[c.parent_course_id] || 0) + (c.lessons_count || 0)
          maxChildEnrolled[c.parent_course_id] = Math.max(
            maxChildEnrolled[c.parent_course_id] || 0,
            c.enrolled_count || 0
          )
        }
      })

      // الكورسات الفرعية بتظهر جوه صفحة الكورس الأب بتاعها، مش كبلاطة مستقلة هنا
      // الترتيب: الكمي أولًا (على اليمين في RTL) ثم اللفظي ثانيًا
      let rootCourses: Course[] = merged
        .filter((c: any) => !c.parent_course_id)
        .map((c: any) => ({
          ...c,
          lessons_count: (c.lessons_count || 0) + (childLessons[c.id] || 0),
          enrolled_count: Math.max(c.enrolled_count || 0, maxChildEnrolled[c.id] || 0),
        }))
        .sort((a: any, b: any) => {
          const rankDiff = subjectRank(a) - subjectRank(b)
          if (rankDiff !== 0) return rankDiff
          return (a.order_index ?? 0) - (b.order_index ?? 0)
        })

      // احتياطي لجلب عدد الدروس الحقيقي للزوار في حال تعذّر قراءة course_public_stats
      const coursesNeedingLessonCount = rootCourses.filter((c) => (c.lessons_count || 0) === 0)
      if (coursesNeedingLessonCount.length > 0) {
        const outlineResults = await Promise.all(
          coursesNeedingLessonCount.map((c) =>
            supabase.rpc('get_course_public_outline', { p_course_id: c.id })
          )
        )
        const outlineLessonsByCourse: Record<string, number> = {}
        coursesNeedingLessonCount.forEach((c, idx) => {
          const outline = outlineResults[idx]?.data as { lessons?: unknown[] } | null
          if (outline && Array.isArray(outline.lessons)) {
            outlineLessonsByCourse[c.id] = outline.lessons.length
          }
        })
        rootCourses = rootCourses.map((c) => ({
          ...c,
          lessons_count: outlineLessonsByCourse[c.id] ?? c.lessons_count ?? 0,
        }))
      }

      if (cancelled) return
      const parsedStudentsCount =
        typeof studentsCountRes.data === 'number' && !studentsCountRes.error
          ? studentsCountRes.data
          : null
      setRegisteredStudentsCount(parsedStudentsCount)
      setChildCountByParent(childCounts)
      setActiveCourseIds(new Set((enrollRes.data || []).map((row: any) => row.course_id)))
      setCourses(rootCourses)
      setLoading(false)
    }

    loadCourses()
    return () => {
      cancelled = true
    }
  }, [user?.id, profile?.role])

  function targetLinkFor(course: Course) {
    return `/courses/${course.id}`
  }

  const comboPlan = WEB_PLANS_BY_CODE.combo_6m
  const hasQuantAndVerbal =
    courses.some((course) => course.subject !== 'verbal') &&
    courses.some((course) => course.subject === 'verbal')
  const subscribedAll =
    hasQuantAndVerbal && courses.every((course) => activeCourseIds.has(course.id))
  const totalLessons = courses.reduce((sum, course) => sum + (course.lessons_count || 0), 0)
  const totalEnrolled = courses.reduce((sum, course) => sum + (course.enrolled_count || 0), 0)
  const comboStudentsCount = registeredStudentsCount ?? totalEnrolled

  return (
    <div className="min-h-screen py-10">
      <div className="max-w-6xl mx-auto px-4">

        {/* Header */}
        <div className="text-center mb-10">
          <h1 className="section-title">ابدأ صح .. واختصر شهور التشتت</h1>
          <p className="section-subtitle">كمي، لفظي، أو الباقة الشاملة — كل ما تحتاجه لتدخل الاختبار وأنت واثق</p>
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-12 h-12 rounded-full border-4 border-brand-pink border-t-transparent animate-spin" />
          </div>
        ) : courses.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <BookOpen size={48} className="mx-auto mb-4 text-gray-200" />
            <p className="font-bold text-lg">لا توجد كورسات منشورة حاليًا</p>
            <p className="text-sm mt-2">تابعنا قريبًا لإطلاق الكورسات</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {courses.map((course) => {
              const isSubscribed = activeCourseIds.has(course.id)
              const isFreeStandalone = course.price <= 0 && !childCountByParent[course.id]
              const isVerbal = course.subject === 'verbal'
              const displayStudentsCount = !isVerbal
                ? (registeredStudentsCount ?? course.enrolled_count ?? 0)
                : (course.enrolled_count ?? 0)
              const showStudentCount = displayStudentsCount > 0
              return (
              <Link key={course.id} to={targetLinkFor(course)} className="card !p-4 hover:shadow-brand-lg transition-all duration-300 flex flex-col cursor-pointer">
                {/* Thumbnail */}
                <div className="rounded-xl mb-3.5 relative overflow-hidden" style={{ aspectRatio: '16/9' }}>
                  {(course as any).thumbnail_url ? (
                    <img src={(course as any).thumbnail_url} alt={course.title} className="w-full h-full object-cover bg-black" />
                  ) : (
                    <div className="gradient-bg w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center">
                      <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        {isVerbal ? 'القسم اللفظي' : 'القسم الكمي'}
                      </span>
                      <span className="text-white font-black text-xl">{course.title}</span>
                      <span className="text-white/85 text-[11px] font-bold">اشتراك لمدة 6 أشهر</span>
                    </div>
                  )}
                </div>

                <div className="flex-1">
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${isVerbal ? 'bg-pink-50 text-brand-pink' : 'bg-purple-50 text-brand-purple'}`}>
                      {isVerbal ? 'القسم اللفظي' : 'القسم الكمي'}
                    </span>
                  </div>
                  <h3 className="text-lg font-black text-brand-navy mb-1.5">{course.title}</h3>
                  <p className="text-gray-500 text-xs mb-3 leading-relaxed">
                    {isVerbal
                      ? COURSE_CARD_DESCRIPTIONS.verbal
                      : COURSE_CARD_DESCRIPTIONS.quantitative}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-gray-500 font-semibold mb-3.5">
                    <span className="flex items-center gap-1">
                      <BookOpen size={13} className={isVerbal ? 'text-brand-pink' : 'text-brand-purple'} />
                      {(course.lessons_count || 0).toLocaleString('en-US')} درس
                    </span>
                    {showStudentCount && (
                      <span className="flex items-center gap-1">
                        <Users size={13} className={isVerbal ? 'text-brand-pink' : 'text-brand-purple'} />
                        {displayStudentsCount.toLocaleString('en-US')} طالب
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <HelpCircle size={13} className={isVerbal ? 'text-brand-pink' : 'text-brand-purple'} />
                      {isVerbal ? QUESTION_BANK_LABELS.verbal : QUESTION_BANK_LABELS.quantitative}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-gray-100">
                  {isSubscribed ? (
                    <>
                      <div className="text-xs font-black text-green-600 bg-green-50 px-3 py-1.5 rounded-full flex items-center gap-1">
                        <CheckCircle2 size={13} />
                        مشترك حاليًا
                      </div>
                      <span className="btn-primary py-1.5 px-4 text-xs">
                        ابدأ الدراسة
                      </span>
                    </>
                  ) : isFreeStandalone ? (
                    <>
                      <div className="text-xs font-black text-green-600 bg-green-50 px-3 py-1.5 rounded-full">مجاني</div>
                      <span className="btn-primary py-1.5 px-4 text-xs">
                        ابدأ الآن
                      </span>
                    </>
                  ) : (
                    <>
                      <CoursePriceDisplay
                        oldPrice={200}
                        price={WEB_PLANS_BY_CODE[isVerbal ? 'verbal_6m' : 'quant_6m'].priceSar}
                        durationMonths={WEB_PLANS_BY_CODE[isVerbal ? 'verbal_6m' : 'quant_6m'].durationMonths}
                        accentClass={isVerbal ? 'text-brand-pink' : 'text-brand-purple'}
                      />
                      <span className="btn-primary py-1.5 px-4 text-xs">
                        استعرض المحتوى
                      </span>
                    </>
                  )}
                </div>
              </Link>
              )
            })}

            {hasQuantAndVerbal && (
              <Link
                to="/courses/combo"
                className="card !p-4 ring-2 ring-brand-pink/35 hover:shadow-brand-lg transition-all duration-300 flex flex-col cursor-pointer"
              >
                <div className="rounded-xl mb-3.5 relative overflow-hidden" style={{ aspectRatio: '16/9' }}>
                  {!comboCoverMissing ? (
                    <img
                      src={COMBO_COVER_PATH}
                      alt={comboPlan.cardTitle}
                      onError={() => setComboCoverMissing(true)}
                      className="w-full h-full object-cover bg-black"
                    />
                  ) : (
                    <div className="gradient-bg w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center">
                      <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        كمي + لفظي
                      </span>
                      <span className="text-white font-black text-xl">الدورة الشاملة</span>
                      <span className="text-white/85 text-[11px] font-bold">اشتراك لمدة 6 أشهر</span>
                    </div>
                  )}
                </div>

                <div className="flex-1">
                  <div className="mb-1.5 flex items-center gap-1.5 flex-wrap">
                    <span className="rounded-full bg-gradient-to-l from-brand-purple to-brand-pink px-2.5 py-0.5 text-[11px] font-black text-white inline-flex items-center gap-1">
                      <BadgePercent size={12} />
                      الأكثر توفيرًا
                    </span>
                    <span className="rounded-full bg-purple-50 px-2.5 py-0.5 text-[11px] font-black text-brand-purple">
                      كمي + لفظي
                    </span>
                  </div>
                  <h3 className="text-lg font-black text-brand-navy mb-1.5">{comboPlan.cardTitle}</h3>
                  <p className="text-gray-500 text-xs mb-3 leading-relaxed">
                    {COURSE_CARD_DESCRIPTIONS.combo}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-gray-500 font-semibold mb-3.5">
                    <span className="flex items-center gap-1">
                      <BookOpen size={13} className="text-[#ff6a2b]" />
                      {totalLessons.toLocaleString('en-US')} درس
                    </span>
                    {comboStudentsCount > 0 && (
                      <span className="flex items-center gap-1">
                        <Users size={13} className="text-[#ff6a2b]" />
                        {comboStudentsCount.toLocaleString('en-US')} طالب
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <HelpCircle size={13} className="text-[#ff6a2b]" />
                      {QUESTION_BANK_LABELS.combo}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-gray-100">
                  {subscribedAll ? (
                    <>
                      <div className="text-xs font-black text-green-600 bg-green-50 px-3 py-1.5 rounded-full flex items-center gap-1">
                        <CheckCircle2 size={13} />
                        مشترك حاليًا
                      </div>
                      <span className="btn-primary py-1.5 px-4 text-xs">
                        ابدأ الدراسة
                      </span>
                    </>
                  ) : (
                    <>
                      <CoursePriceDisplay
                        oldPrice={300}
                        price={comboPlan.priceSar}
                        durationMonths={comboPlan.durationMonths}
                        accentClass="text-[#ff6a2b]"
                      />
                      <span className="btn-primary py-1.5 px-4 text-xs">
                        استعرض المحتوى
                      </span>
                    </>
                  )}
                </div>
              </Link>
            )}
          </div>
        )}

        {/* بارتيشن الكورس الفردي الخاص مع المعلم */}
        <section
          className="mt-8 rounded-3xl p-6 sm:p-8 text-white shadow-brand-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
          style={{ background: 'linear-gradient(135deg, #2d1254 0%, #5b1fa6 60%, #c72886 100%)' }}
        >
          <div className="max-w-2xl">
            <span className="inline-block rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-black px-3 py-1 mb-2.5">
              أول حصة مجانية قبل الاشتراك · تأسيس فردي 1 إلى 1
            </span>
            <h2 className="text-2xl font-black mb-2">كورس التأسيس الفردي الخاص مع المعلم</h2>
            <p className="text-white/90 text-sm leading-relaxed">
              تأسيس فردي مباشر مع أ. علي مغربي بسعر {PRIVATE_TUTORING_PRICE_SAR} <CurrencySymbol currency="SAR" className="text-xs" />.
              احجز حصتك المجانية الأولى الآن من جدول الأحد إلى الأربعاء (7:00 – 8:00 م بتوقيت السعودية)، واشترك بعد الحصة المجانية مباشرة من المنصة.
            </p>
          </div>
          <Link
            to={PRIVATE_TUTORING_PATH}
            className="shrink-0 rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#2d1254] font-black px-6 py-3.5 text-sm shadow-lg transition"
          >
            احجز موعد مع المعلم مجانًا ←
          </Link>
        </section>
      </div>
    </div>
  )
}
