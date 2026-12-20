import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, Crown, Flame, Medal, Trophy } from 'lucide-react'
import {
  fetchStudentPointsSummary,
  STUDENT_POINTS_PATH,
  type StudentPointsSummary,
} from '../lib/studentPoints'

export function StudentPointsPill({ compact = false }: { compact?: boolean }) {
  const [points, setPoints] = useState<number | null>(null)
  const [isStar, setIsStar] = useState(false)

  useEffect(() => {
    let alive = true
    void fetchStudentPointsSummary().then((res) => {
      if (!alive || !res) return
      setPoints(res.total_points)
      setIsStar(res.is_star)
    })
    return () => {
      alive = false
    }
  }, [])

  return (
    <Link
      to={STUDENT_POINTS_PATH}
      aria-label="نقاطي ولوحة المتصدرين"
      title="نقاطي ولوحة المتصدرين"
      className={`inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-gradient-to-l from-amber-50 to-amber-100/90 font-black text-amber-900 shadow-sm transition hover:brightness-95 ${
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-sm'
      }`}
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-white shadow-sm">
        {isStar ? <Crown size={14} aria-hidden="true" /> : <Trophy size={14} aria-hidden="true" />}
      </span>
      <span dir="ltr" className="tabular-nums">
        {points === null ? '—' : points.toLocaleString('en')}
      </span>
      {!compact && <span className="hidden sm:inline">نقطة</span>}
    </Link>
  )
}

function rankBadgeClass(rank: number) {
  if (rank === 1) return 'bg-gradient-to-br from-amber-300 to-amber-500 text-[#2B124C] shadow-sm'
  if (rank === 2) return 'bg-gradient-to-br from-slate-200 to-slate-400 text-slate-900'
  if (rank === 3) return 'bg-gradient-to-br from-orange-300 to-orange-500 text-white'
  return 'bg-purple-100 text-brand-purple'
}

export default function StudentPointsWidget({ className = '' }: { className?: string }) {
  const [summary, setSummary] = useState<StudentPointsSummary | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let alive = true
    void fetchStudentPointsSummary().then((res) => {
      if (!alive) return
      setSummary(res)
      setLoaded(true)
    })
    return () => {
      alive = false
    }
  }, [])

  if (!loaded || !summary) return null

  const nextRemaining = Math.max(0, summary.next_level_points - summary.total_points)

  return (
    <section
      aria-label="نقاطي ولوحة المتصدرين"
      className={`my-5 overflow-hidden rounded-3xl border border-purple-200/80 bg-white shadow-sm ${className}`}
    >
      {/* Golden Trophy Points Header */}
      <div className="bg-gradient-to-l from-[#2B0F54] via-[#4C1D95] to-[#6D28D9] p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#260D48] shadow-md">
              {summary.is_star ? <Crown size={26} aria-hidden="true" /> : <Trophy size={26} aria-hidden="true" />}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-black text-amber-200 ring-1 ring-amber-300/40">
                  {summary.level_label}
                </span>
                {summary.streak_days > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-400/20 px-2.5 py-0.5 text-xs font-extrabold text-orange-200">
                    <Flame size={13} aria-hidden="true" /> {summary.streak_days} {summary.streak_days === 1 ? 'يوم' : 'أيام'}
                  </span>
                )}
              </div>
              <p className="mt-1 text-2xl font-black leading-tight">
                {summary.total_points.toLocaleString('en')}{' '}
                <span className="text-sm font-bold text-purple-100/85">نقطة تفوّق</span>
              </p>
            </div>
          </div>

          <Link
            to={STUDENT_POINTS_PATH}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-[#260D48] shadow-sm transition hover:bg-amber-300 sm:text-sm"
          >
            {summary.is_star ? 'شهادتك ومكافأتك' : 'النقاط والمكافآت'}
            <ChevronLeft size={16} aria-hidden="true" />
          </Link>
        </div>

        {/* Progress toward next level / نجم القدرات */}
        <div className="mt-4">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-purple-100/90">
            <span>
              {summary.is_star
                ? 'أنت الآن في القمة: نجم القدرات — شهادتك وتمديد 30 يوم بانتظارك!'
                : `المستوى القادم: ${summary.next_level_label} (متبقّي ${nextRemaining.toLocaleString('en')} نقطة)`}
            </span>
            <span>{summary.progress_percent}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-gradient-to-l from-amber-300 to-amber-500 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(4, summary.progress_percent))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Top 5 Weekly Leaderboard (visible in every student account) */}
      <div className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Medal size={19} className="text-amber-500" aria-hidden="true" />
            <h3 className="text-base font-black text-[#261142]">لوحة المتصدرين هذا الأسبوع</h3>
          </div>
          <span className="rounded-full bg-purple-50 px-2.5 py-1 text-xs font-extrabold text-brand-purple">
            أوائل 5 طلاب
          </span>
        </div>

        {summary.leaderboard_top5.length === 0 ? (
          <p className="rounded-2xl bg-purple-50/70 p-4 text-center text-sm font-bold text-gray-600">
            كن أول متصدّر هذا الأسبوع! أكمل درسًا أو اختبارًا لتجمع أول نقاطك.
          </p>
        ) : (
          <ol className="grid gap-2">
            {summary.leaderboard_top5.map((row) => (
              <li
                key={`${row.rank}-${row.display_name}`}
                className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 transition ${
                  row.is_me
                    ? 'border-amber-300 bg-amber-50/80'
                    : 'border-purple-100 bg-[#FAF7FE]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-black ${rankBadgeClass(
                      row.rank,
                    )}`}
                  >
                    {row.rank === 1 ? <Crown size={16} aria-hidden="true" /> : row.rank}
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
                    {row.weekly_points > 0 ? 'هذا الأسبوع' : 'الإجمالي'}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-purple-50/70 px-3.5 py-2.5 text-xs font-bold text-[#3C1E6B]">
          <span>
            {summary.my_weekly_rank && summary.my_weekly_rank <= 5
              ? `أنت في المركز #${summary.my_weekly_rank} هذا الأسبوع — استمر في الصدارة!`
              : summary.my_weekly_rank
                ? `ترتيبك الحالي #${summary.my_weekly_rank} · يفصلك ${summary.points_to_top5.toLocaleString('en')} نقطة عن قائمة الـ 5 الأوائل`
                : 'ابدأ درسًا أو اختبارًا اليوم لتظهر في الترتيب الأسبوعي!'}
          </span>
          <Link to={STUDENT_POINTS_PATH} className="font-black text-brand-purple hover:underline">
            التفاصيل ←
          </Link>
        </div>
      </div>
    </section>
  )
}
