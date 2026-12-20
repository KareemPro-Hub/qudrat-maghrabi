import { useState } from 'react'
import { Award, CheckCircle2, Crown, Download, Gift, Lock, Printer, Trophy } from 'lucide-react'
import toast from 'react-hot-toast'
import { claimStarPointsReward, STAR_THRESHOLD, type StudentPointsSummary } from '../lib/studentPoints'

function formatSaudiDate(iso?: string | null) {
  const date = iso ? new Date(iso) : new Date()
  try {
    return date.toLocaleDateString('ar-SA', { year: 'numeric', month: 'long', day: 'numeric' })
  } catch {
    return date.toLocaleDateString('ar')
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

async function downloadCertificatePng(studentName: string, totalPoints: number, achievedAt?: string | null) {
  const width = 1600
  const height = 1130
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // Luxury royal purple-to-navy backdrop
  const bg = ctx.createLinearGradient(0, 0, width, height)
  bg.addColorStop(0, '#1D0A38')
  bg.addColorStop(0.55, '#33125E')
  bg.addColorStop(1, '#1B0A33')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // Soft golden ambient glow
  const glow = ctx.createRadialGradient(width / 2, 320, 40, width / 2, 320, 620)
  glow.addColorStop(0, 'rgba(245, 189, 58, 0.22)')
  glow.addColorStop(1, 'rgba(245, 189, 58, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, height)

  // Outer & inner golden borders
  const goldGrad = ctx.createLinearGradient(80, 80, width - 80, height - 80)
  goldGrad.addColorStop(0, '#FBE29D')
  goldGrad.addColorStop(0.5, '#E3A72B')
  goldGrad.addColorStop(1, '#FBE29D')

  drawRoundedRect(ctx, 56, 56, width - 112, height - 112, 34)
  ctx.strokeStyle = goldGrad
  ctx.lineWidth = 6
  ctx.stroke()

  drawRoundedRect(ctx, 82, 82, width - 164, height - 164, 24)
  ctx.strokeStyle = 'rgba(251, 226, 157, 0.4)'
  ctx.lineWidth = 2
  ctx.stroke()

  // Golden medal emblem circle (no cross shapes)
  ctx.save()
  ctx.beginPath()
  ctx.arc(width / 2, 200, 62, 0, Math.PI * 2)
  const badgeGrad = ctx.createLinearGradient(width / 2 - 62, 138, width / 2 + 62, 262)
  badgeGrad.addColorStop(0, '#FFE394')
  badgeGrad.addColorStop(1, '#D49116')
  ctx.fillStyle = badgeGrad
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'
  ctx.stroke()

  // Simple cup silhouette inside medal
  ctx.fillStyle = '#2B104E'
  ctx.beginPath()
  ctx.moveTo(width / 2 - 24, 176)
  ctx.lineTo(width / 2 + 24, 176)
  ctx.quadraticCurveTo(width / 2 + 22, 214, width / 2, 218)
  ctx.quadraticCurveTo(width / 2 - 22, 214, width / 2 - 24, 176)
  ctx.fill()
  ctx.fillRect(width / 2 - 5, 216, 10, 14)
  ctx.fillRect(width / 2 - 18, 228, 36, 8)
  ctx.restore()

  ctx.textAlign = 'center'
  ctx.direction = 'rtl'

  // Platform header
  ctx.fillStyle = '#FBE29D'
  ctx.font = '800 32px Almarai, Tahoma, sans-serif'
  ctx.fillText('منصة قدرات المغربي', width / 2, 316)

  // Title
  ctx.fillStyle = '#FFFFFF'
  ctx.font = '900 66px Almarai, Tahoma, sans-serif'
  ctx.fillText('شهادة تميّز — نجم القدرات', width / 2, 412)

  // Subtitle
  ctx.fillStyle = 'rgba(255, 255, 255, 0.84)'
  ctx.font = '600 30px Almarai, Tahoma, sans-serif'
  ctx.fillText('تشهد منصة قدرات المغربي بأن الطالب المتميّز', width / 2, 492)

  // Student Name Plate
  drawRoundedRect(ctx, 280, 535, width - 560, 128, 24)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(251, 226, 157, 0.5)'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = '#FFE394'
  ctx.font = '900 58px Almarai, Tahoma, sans-serif'
  ctx.fillText(studentName, width / 2, 618)

  // Achievement Body
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.font = '700 30px Almarai, Tahoma, sans-serif'
  ctx.fillText(
    `قد حقّق لقب «نجم القدرات» بجدارة بعد تجاوزه ${totalPoints.toLocaleString('en')} نقطة تفوّق`,
    width / 2,
    740,
  )
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)'
  ctx.font = '600 26px Almarai, Tahoma, sans-serif'
  ctx.fillText(
    'نظير التزامه في المذاكرة، اجتيازه للاختبارات، وتميّزه المستمر نحو الدرجة الكاملة بإذن الله',
    width / 2,
    794,
  )

  // Footer details
  ctx.strokeStyle = 'rgba(251, 226, 157, 0.3)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(220, 880)
  ctx.lineTo(width - 220, 880)
  ctx.stroke()

  ctx.fillStyle = '#FBE29D'
  ctx.font = '800 26px Almarai, Tahoma, sans-serif'
  ctx.fillText('الأستاذ علي المغربي', width - 410, 945)
  ctx.fillStyle = 'rgba(255,255,255,0.72)'
  ctx.font = '600 22px Almarai, Tahoma, sans-serif'
  ctx.fillText('مؤسس منصة قدرات المغربي', width - 410, 986)

  ctx.fillStyle = '#FBE29D'
  ctx.font = '800 26px Almarai, Tahoma, sans-serif'
  ctx.fillText(formatSaudiDate(achievedAt), 410, 945)
  ctx.fillStyle = 'rgba(255,255,255,0.72)'
  ctx.font = '600 22px Almarai, Tahoma, sans-serif'
  ctx.fillText('تاريخ الاستحقاق', 410, 986)

  const link = document.createElement('a')
  link.download = `شهادة-نجم-القدرات-${studentName.replace(/\s+/g, '-')}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}

export default function StarCertificateCard({
  summary,
  onRewardClaimed,
}: {
  summary: StudentPointsSummary
  onRewardClaimed: () => void
}) {
  const [claiming, setClaiming] = useState(false)
  const [downloading, setDownloading] = useState(false)

  const remaining = Math.max(0, (summary.star_threshold || STAR_THRESHOLD) - summary.total_points)

  async function handleClaim() {
    if (claiming) return
    setClaiming(true)
    const result = await claimStarPointsReward()
    setClaiming(false)
    if (result.success) {
      toast.success(result.message)
      onRewardClaimed()
    } else {
      toast(result.message)
    }
  }

  async function handleDownload() {
    if (downloading) return
    setDownloading(true)
    try {
      await downloadCertificatePng(summary.student_name, summary.total_points, summary.star_achieved_at)
      toast.success('تم تحميل شهادة نجم القدرات بنجاح')
    } catch {
      toast.error('تعذّر تحميل الشهادة. جرّب زر الطباعة.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section className="rounded-3xl border border-amber-200 bg-gradient-to-br from-[#230E43] via-[#341463] to-[#1A0933] p-5 text-white shadow-xl sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#260E49] shadow-lg">
            <Crown size={26} aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-extrabold text-amber-300">مكافأة القمة · 3,000 نقطة</p>
            <h2 className="text-xl font-black sm:text-2xl">مكافآت «نجم القدرات»</h2>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-black ${
            summary.is_star
              ? 'bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-300/40'
              : 'bg-white/10 text-amber-200 ring-1 ring-white/15'
          }`}
        >
          {summary.is_star ? <CheckCircle2 size={15} /> : <Lock size={14} />}
          {summary.is_star
            ? 'مفتوحة لك الآن'
            : `متبقّي ${remaining.toLocaleString('en')} نقطة`}
        </span>
      </div>

      {/* Reward 1: 30-day free subscription extension */}
      <div className="mt-5 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
              <Gift size={22} aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-base font-black text-white">تمديد مجاني 30 يوم على اشتراكك</h3>
              <p className="mt-1 text-sm text-purple-100/80">
                {summary.star_reward_claimed
                  ? summary.star_reward_extended_until
                    ? `تم تفعيل مكافأتك ومدّ الاشتراك حتى ${formatSaudiDate(summary.star_reward_extended_until)}`
                    : 'تم تفعيل مكافأة التمديد المجاني 30 يوم بنجاح.'
                  : 'عند وصولك لمستوى نجم القدرات (3,000 نقطة) تحصل على تمديد 30 يوم مجانًا لاشتراكك الفعّال.'}
              </p>
            </div>
          </div>

          {summary.star_reward_claimed ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/25 px-4 py-2.5 text-sm font-black text-emerald-200">
              <CheckCircle2 size={17} /> تم التفعيل
            </span>
          ) : (
            <button
              type="button"
              disabled={!summary.is_star || claiming}
              onClick={handleClaim}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-black transition ${
                summary.is_star
                  ? 'bg-gradient-to-l from-amber-300 to-amber-500 text-[#230E43] shadow-lg hover:brightness-105'
                  : 'cursor-not-allowed bg-white/10 text-white/50'
              }`}
            >
              <Gift size={17} />
              {claiming ? 'جاري التفعيل…' : 'فعّل التمديد المجاني 30 يوم'}
            </button>
          )}
        </div>
      </div>

      {/* Reward 2: Printable & downloadable "شهادة نجم القدرات" */}
      <div className="mt-5 overflow-hidden rounded-2xl border-2 border-amber-300/60 bg-gradient-to-b from-[#2A1152] to-[#1A0835] p-5 text-center shadow-inner sm:p-7">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-amber-200 to-amber-500 text-[#250D48] shadow-md">
          <Trophy size={28} aria-hidden="true" />
        </div>
        <p className="mt-3 text-xs font-extrabold tracking-wide text-amber-300">منصة قدرات المغربي</p>
        <h3 className="mt-1 text-xl font-black text-white sm:text-2xl">شهادة تميّز — نجم القدرات</h3>
        <p className="mt-2 text-sm text-purple-100/80">تُمنح هذه الشهادة للطالب المتميّز</p>
        <div className="mx-auto mt-3 max-w-md rounded-xl border border-amber-300/40 bg-white/10 px-4 py-3">
          <p className="text-lg font-black text-amber-200 sm:text-2xl">{summary.student_name}</p>
        </div>
        <p className="mx-auto mt-3 max-w-xl text-xs leading-relaxed text-purple-100/75 sm:text-sm">
          {summary.is_star
            ? `تقديرًا لوصوله إلى ${summary.total_points.toLocaleString('en')} نقطة تفوّق وحصوله على لقب «نجم القدرات» بتاريخ ${formatSaudiDate(summary.star_achieved_at)}.`
            : `تُفتح هذه الشهادة الرسمية باسمك فور وصولك إلى 3,000 نقطة تفوّق في المنصة والتطبيق.`}
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3 print:hidden">
          <button
            type="button"
            disabled={!summary.is_star || downloading}
            onClick={handleDownload}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-black transition ${
              summary.is_star
                ? 'bg-gradient-to-l from-amber-300 to-amber-500 text-[#230E43] shadow-lg hover:brightness-105'
                : 'cursor-not-allowed bg-white/10 text-white/50'
            }`}
          >
            <Download size={17} />
            {downloading ? 'جاري التجهيز…' : 'تحميل الشهادة (صورة عالية الجودة)'}
          </button>
          <button
            type="button"
            disabled={!summary.is_star}
            onClick={() => window.print()}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition ${
              summary.is_star
                ? 'border-amber-300/50 bg-white/10 text-amber-100 hover:bg-white/15'
                : 'cursor-not-allowed border-white/10 bg-white/5 text-white/40'
            }`}
          >
            <Printer size={17} /> طباعة الشهادة
          </button>
        </div>
        {!summary.is_star && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-amber-200/80">
            <Award size={14} /> واصل حل الدروس والاختبارات لتفتح شهادتك ومكافأة 30 يوم مجانًا
          </p>
        )}
      </div>
    </section>
  )
}
