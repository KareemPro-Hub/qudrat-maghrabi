import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Users, Star, CheckCircle2, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { WEB_PLANS_BY_CODE } from '../lib/subscriptionPlans'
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
  const [comboCoverMissing, setComboCoverMissing] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const nowIso = new Date().toISOString()
    Promise.all([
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
    ]).then(([coursesRes, statsRes, enrollRes]) => {
      const statsByCourse: Record<string, { lessons_count: number; enrolled_count: number }> = {}
      ;(statsRes.data || []).forEach((s: any) => {
        statsByCourse[s.course_id] = { lessons_count: s.lessons_count, enrolled_count: s.enrolled_count }
      })
      const merged = (coursesRes.data || []).map((c: any) => ({
        ...c,
        lessons_count: statsByCourse[c.id]?.lessons_count ?? 0,
        enrolled_count: statsByCourse[c.id]?.enrolled_count ?? 0,
      }))
      const childCounts: Record<string, number> = {}
      // دروس الباقة منشورة تحت الكورسات الفرعية، فـ lessons_count بتاع الباقة
      // نفسها بيرجع صفر وكارت الباقة كان مكتوب عليه "0 درس". بنجمع دروس
      // الكورسات اللي جواها عشان الرقم يعبّر عن اللي الطالب هياخده فعلًا.
      const childLessons: Record<string, number> = {}
      merged.forEach((c: any) => {
        if (c.parent_course_id) {
          childCounts[c.parent_course_id] = (childCounts[c.parent_course_id] || 0) + 1
          childLessons[c.parent_course_id] = (childLessons[c.parent_course_id] || 0) + (c.lessons_count || 0)
        }
      })
      setChildCountByParent(childCounts)
      setActiveCourseIds(new Set((enrollRes.data || []).map((row: any) => row.course_id)))
      // الكورسات الفرعية بتظهر جوه صفحة الكورس الأب بتاعها، مش كبلاطة مستقلة هنا
      // الترتيب: الكمي أولًا (على اليمين في RTL) ثم اللفظي ثانيًا
      const rootCourses = merged
        .filter((c: any) => !c.parent_course_id)
        .map((c: any) => ({
          ...c,
          lessons_count: (c.lessons_count || 0) + (childLessons[c.id] || 0),
        }))
        .sort((a: any, b: any) => {
          const rankDiff = subjectRank(a) - subjectRank(b)
          if (rankDiff !== 0) return rankDiff
          return (a.order_index ?? 0) - (b.order_index ?? 0)
        })
      setCourses(rootCourses)
      setLoading(false)
    })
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
              return (
              <Link key={course.id} to={targetLinkFor(course)} className="card !p-4 hover:shadow-brand-lg transition-all duration-300 flex flex-col cursor-pointer">
                {/* Thumbnail */}
                <div className="rounded-xl mb-3.5 relative overflow-hidden" style={{ aspectRatio: '16/9' }}>
                  {(course as any).thumbnail_url ? (
                    <img src={(course as any).thumbnail_url} alt={course.title} className="w-full h-full object-cover bg-black" />
                  ) : (
                    <div className="gradient-bg w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center">
                      <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        {course.subject === 'verbal' ? 'القسم اللفظي' : 'القسم الكمي'}
                      </span>
                      <span className="text-white font-black text-xl">{course.title}</span>
                      <span className="text-white/85 text-[11px] font-bold">اشتراك لمدة 6 أشهر</span>
                    </div>
                  )}
                </div>

                <div className="flex-1">
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${course.subject === 'verbal' ? 'bg-pink-50 text-brand-pink' : 'bg-purple-50 text-brand-purple'}`}>
                      {course.subject === 'verbal' ? 'القسم اللفظي' : 'القسم الكمي'}
                    </span>
                  </div>
                  <h3 className="text-lg font-black text-brand-navy mb-1.5">{course.title}</h3>
                  <p className="text-gray-500 text-xs mb-3 leading-relaxed">
                    {course.subject === 'verbal'
                      ? COURSE_CARD_DESCRIPTIONS.verbal
                      : COURSE_CARD_DESCRIPTIONS.quantitative}
                  </p>

                  <div className="flex items-center gap-3 text-xs text-gray-400 mb-3.5">
                    <span className="flex items-center gap-1"><BookOpen size={13} /> {course.lessons_count} درس</span>
                    <span className="flex items-center gap-1"><Users size={13} /> {course.enrolled_count?.toLocaleString('ar')} طالب</span>
                    <span className="flex items-center gap-1"><Star size={13} fill="#D946C6" color="#D946C6" /> ٤.٩</span>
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
                        price={WEB_PLANS_BY_CODE[course.subject === 'verbal' ? 'verbal_6m' : 'quant_6m'].priceSar}
                        durationMonths={WEB_PLANS_BY_CODE[course.subject === 'verbal' ? 'verbal_6m' : 'quant_6m'].durationMonths}
                        accentClass={course.subject === 'verbal' ? 'text-brand-pink' : 'text-brand-purple'}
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
                to={subscribedAll ? '/dashboard' : '/checkout?plan=combo_6m'}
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
                      <Sparkles size={11} />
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

                  <div className="flex items-center gap-3 text-xs text-gray-400 mb-3.5">
                    <span className="flex items-center gap-1"><BookOpen size={13} /> {totalLessons} درس</span>
                    <span className="flex items-center gap-1"><Users size={13} /> {totalEnrolled.toLocaleString('ar')} طالب</span>
                    <span className="flex items-center gap-1"><Star size={13} fill="#D946C6" color="#D946C6" /> ٤.٩</span>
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
                        اشترك الآن
                      </span>
                    </>
                  )}
                </div>
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
