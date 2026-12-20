import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Crown, Flame, Medal, TrendingUp, Trophy } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import StarCertificateCard from '../components/StarCertificateCard'
import {
  fetchStudentPointsSummary,
  POINTS_EARNING_RULES,
  POINTS_LEVELS,
  type StudentPointsSummary,
} from '../lib/studentPoints'

function formatEventDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('ar-SA', { month: 'short', day: 'numeric' })
  } catch {
    return ''
  }
}

export default function StudentPoints() {
  const { user, profile, loading } = useAuth()
  const [summary, setSummary] = useState<StudentPointsSummary | null>(null)
  const [fetching, setFetching] = useState(true)

  const load = useCallback(async () => {
    setFetching(true)
    const data = await fetchStudentPointsSummary()
    setSummary(data)
    setFetching(false)
  }, [])

  useEffect(() => {
    if (user && profile?.role === 'student') {
      void load()
    }
  }, [user?.id, profile?.role, load])

  if (!loading && !user) return <Navigate to="/login?returnTo=%2Fdashboard%2Fpoints" replace />
  if (!loading && profile && profile.role !== 'student') return <Navigate to="/admin" replace />

  return (
    <section dir="rtl" className="min-h-screen bg-[#F7F3FC] px-4 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-black text-brand-purple shadow-sm hover:bg-purple-50"
          >
            <ArrowRight size={18} aria-hidden="true" /> العودة إلى لوحة الطالب
          </Link>
        </div>

        {loading || fetching ? (
          <div className="flex min-h-[260px] items-center justify-center rounded-3xl bg-white p-10 shadow-sm">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-pink border-t-transparent" />
          </div>
        ) : !summary ? (
          <div className="rounded-3xl bg-white p-8 text-center shadow-sm">
            <Trophy size={42} className="mx-auto text-amber-500" />
            <h1 className="mt-3 text-xl font-black text-[#261142]">نظام النقاط والمتصدرين</h1>
            <p className="mt-2 text-sm text-gray-600">جاري تجهيز رصيدك من النقاط. أعد المحاولة بعد لحظات.</p>
            <button type="button" onClick={() => void load()} className="btn-primary mt-4">
              تحديث
            </button>
          </div>
        ) : (
          <>
            {/* Hero */}
            <header className="overflow-hidden rounded-3xl bg-gradient-to-l from-[#240B47] via-[#4C1D95] to-[#7C3AED] p-6 text-white shadow-xl sm:p-8 print:hidden">
              <div className="flex flex-wrap items-center justify-between gap-5">
                <div className="flex items-center gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#260D48] shadow-lg">
                    {summary.is_star ? <Crown size={34} /> : <Trophy size={34} />}
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300/20 px-3 py-1 text-xs font-black text-amber-200 ring-1 ring-amber-300/40">
                      {summary.level_label}
                    </span>
                    <h1 className="mt-1.5 text-3xl font-black sm:text-4xl">
                      {summary.total_points.toLocaleString('en')}{' '}
                      <span className="text-base font-bold text-purple-100/85">نقطة</span>
                    </h1>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <div className="rounded-2xl bg-white/10 px-4 py-3 text-center backdrop-blur-sm">
                    <p className="text-xs font-bold text-purple-100/80">نقاط الأسبوع</p>
                    <p className="mt-0.5 text-xl font-black text-amber-300 tabular-nums">
                      {summary.weekly_points.toLocaleString('en')}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/10 px-4 py-3 text-center backdrop-blur-sm">
                    <p className="flex items-center justify-center gap-1 text-xs font-bold text-purple-100/80">
                      <Flame size={14} className="text-orange-300" /> سلسلة الالتزام
                    </p>
                    <p className="mt-0.5 text-xl font-black text-white tabular-nums">
                      {summary.streak_days} {summary.streak_days === 1 ? 'يوم' : 'أيام'}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/10 px-4 py-3 text-center backdrop-blur-sm">
                    <p className="text-xs font-bold text-purple-100/80">الترتيب</p>
                    <p className="mt-0.5 text-xl font-black text-emerald-300 tabular-nums">
                      {summary.my_weekly_rank ? `#${summary.my_weekly_rank}` : '—'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6">
                <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs font-bold text-purple-100 sm:text-sm">
                  <span>
                    {summary.is_star
                      ? 'مبروك! وصلت إلى أعلى مستوى: نجم القدرات'
                      : `المستوى القادم: ${summary.next_level_label} — متبقّي ${Math.max(0, summary.next_level_points - summary.total_points).toLocaleString('en')} نقطة`}
                  </span>
                  <span>{summary.progress_percent}%</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-amber-300 to-amber-500 transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(4, summary.progress_percent))}%` }}
                  />
                </div>
              </div>
            </header>

            {/* Star Rewards & Certificate */}
            <StarCertificateCard summary={summary} onRewardClaimed={() => void load()} />

            {/* Top 5 Weekly Leaderboard + Levels */}
            <div className="grid gap-6 lg:grid-cols-2 print:hidden">
              <article className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Medal size={21} className="text-amber-500" />
                    <h2 className="text-lg font-black text-[#261142]">لوحة المتصدرين · أوائل 5 طلاب</h2>
                  </div>
                  <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-black text-amber-700">
                    هذا الأسبوع
                  </span>
                </div>

                {summary.leaderboard_top5.length === 0 ? (
                  <p className="rounded-2xl bg-purple-50 p-6 text-center text-sm font-bold text-gray-600">
                    لم تُسجَّل نقاط بعد هذا الأسبوع — ابدأ الآن لتتصدّر القائمة!
                  </p>
                ) : (
                  <ol className="space-y-2.5">
                    {summary.leaderboard_top5.map((row) => (
                      <li
                        key={`${row.rank}-${row.display_name}`}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                          row.is_me ? 'border-amber-300 bg-amber-50/80' : 'border-purple-100 bg-[#FAF7FE]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black ${
                              row.rank === 1
                                ? 'bg-gradient-to-br from-amber-300 to-amber-500 text-[#260D48]'
                                : row.rank === 2
                                  ? 'bg-slate-200 text-slate-800'
                                  : row.rank === 3
                                    ? 'bg-orange-300 text-white'
                                    : 'bg-purple-100 text-brand-purple'
                            }`}
                          >
                            {row.rank === 1 ? <Crown size={18} /> : row.rank}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-black text-[#261142]">
                              {row.display_name} {row.is_me && <span className="text-xs text-brand-purple">(أنت)</span>}
                            </p>
                            <p className="text-xs font-bold text-gray-500">{row.level_label}</p>
                          </div>
                        </div>
                        <div className="shrink-0 text-left">
                          <p className="text-sm font-black text-brand-purple tabular-nums">
                            {(row.weekly_points > 0 ? row.weekly_points : row.total_points).toLocaleString('en')} نقطة
                          </p>
                          <p className="text-[11px] font-bold text-gray-500">
                            إجمالي {row.total_points.toLocaleString('en')}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}

                {(!summary.my_weekly_rank || summary.my_weekly_rank > 5) && (
                  <p className="mt-4 rounded-2xl bg-purple-50 p-3 text-center text-xs font-extrabold text-brand-purple">
                    {summary.my_weekly_rank
                      ? `ترتيبك الحالي #${summary.my_weekly_rank} — يفصلك ${summary.points_to_top5.toLocaleString('en')} نقطة لدخول قائمة الـ 5 الأوائل!`
                      : 'ابدأ أول نشاط اليوم لتدخل السباق الأسبوعي!'}
                  </p>
                )}
              </article>

              <article className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm sm:p-6">
                <div className="mb-4 flex items-center gap-2">
                  <TrendingUp size={21} className="text-brand-purple" />
                  <h2 className="text-lg font-black text-[#261142]">مستويات التحفيز الخمسة</h2>
                </div>
                <ol className="space-y-2.5">
                  {POINTS_LEVELS.map((lvl) => {
                    const reached = summary.total_points >= lvl.minPoints
                    const isCurrent = summary.level_key === lvl.key
                    return (
                      <li
                        key={lvl.key}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                          isCurrent
                            ? 'border-brand-purple bg-purple-50/80'
                            : reached
                              ? 'border-emerald-200 bg-emerald-50/50'
                              : 'border-gray-100 bg-gray-50/60'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              lvl.key === 'star'
                                ? 'bg-amber-400 text-[#260D48]'
                                : reached
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-gray-200 text-gray-500'
                            }`}
                          >
                            {lvl.key === 'star' ? (
                              <Crown size={18} />
                            ) : reached ? (
                              <CheckCircle2 size={18} />
                            ) : (
                              <Trophy size={16} />
                            )}
                          </span>
                          <div>
                            <p className="text-sm font-black text-[#261142]">
                              {lvl.label} {isCurrent && <span className="text-xs text-brand-purple">· مستواك الحالي</span>}
                            </p>
                            <p className="text-xs font-bold text-gray-500">{lvl.rangeLabel}</p>
                          </div>
                        </div>
                        {lvl.key === 'star' && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-800">
                            شهادة + 30 يوم
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ol>
              </article>
            </div>

            {/* How to earn + Recent points history */}
            <div className="grid gap-6 lg:grid-cols-2 print:hidden">
              <article className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm sm:p-6">
                <h2 className="mb-4 text-lg font-black text-[#261142]">كيف تجمع النقاط ؟</h2>
                <ul className="space-y-2.5">
                  {POINTS_EARNING_RULES.map((rule) => (
                    <li
                      key={rule.title}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-purple-100/80 bg-[#FAF7FE] p-3.5"
                    >
                      <div>
                        <p className="text-sm font-black text-[#261142]">{rule.title}</p>
                        <p className="text-xs font-semibold text-gray-500">{rule.note}</p>
                      </div>
                      <span className="shrink-0 rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-black text-amber-800">
                        {rule.points}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>

              <article className="rounded-3xl border border-purple-100 bg-white p-5 shadow-sm sm:p-6">
                <h2 className="mb-4 text-lg font-black text-[#261142]">أحدث النقاط المكتسبة</h2>
                {summary.recent_events.length === 0 ? (
                  <p className="rounded-2xl bg-purple-50 p-6 text-center text-sm font-bold text-gray-600">
                    ستظهر هنا كل نقاطك تلقائيًا فور إتمام أول درس أو اختبار.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {summary.recent_events.map((ev) => (
                      <li
                        key={ev.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-purple-100/80 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#261142]">{ev.label_ar}</p>
                          <p className="text-xs text-gray-500">{formatEventDate(ev.created_at)}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700" dir="ltr">
                          +{ev.points}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
