import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
  Video,
} from 'lucide-react'
import toast from 'react-hot-toast'
import CurrencySymbol from '../components/CurrencySymbol'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import {
  PRIVATE_TUTORING_PATH,
  PRIVATE_TUTORING_PLAN_CODE,
  PRIVATE_TUTORING_PRICE_SAR,
  formatSlotDateParts,
  groupSlotsByWeek,
  isValidMeetingUrl,
  notifyPrivateTutoringEmail,
  type PrivateTutoringSlot,
  type PrivateTutoringStatus,
} from '../lib/privateTutoring'

function mapBookingError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('slot_already_booked')) {
    return 'عذرًا، هذا الموعد تم حجزه للتو من طالب آخر. اختر يومًا آخر متاحًا.'
  }
  if (lower.includes('already_booked_trial')) {
    return 'لديك بالفعل حجز سابق للحصة المجانية الأولى.'
  }
  if (lower.includes('invalid_slot_day') || lower.includes('invalid_slot_date')) {
    return 'هذا الموعد غير متاح حاليًا. اختر موعدًا متاحًا من الأحد إلى الأربعاء.'
  }
  if (lower.includes('student_account_required')) {
    return 'الحجز متاح من حساب الطالب فقط.'
  }
  return 'تعذّر إتمام الحجز حاليًا. حاول مرة أخرى بعد قليل.'
}

export default function PrivateTutoring() {
  const { user, profile, loading: authLoading } = useAuth()
  const navigate = useNavigate()

  const [slots, setSlots] = useState<PrivateTutoringSlot[]>([])
  const [status, setStatus] = useState<PrivateTutoringStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedSlot, setSelectedSlot] = useState<PrivateTutoringSlot | null>(null)
  const [phoneInput, setPhoneInput] = useState('')
  const [bookingBusy, setBookingBusy] = useState(false)

  const isStudent = Boolean(user && profile?.role === 'student')

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [schedRes, statusRes] = await Promise.all([
        supabase.rpc('get_private_tutoring_schedule', { p_weeks: 4 }),
        user
          ? supabase.rpc('get_my_private_tutoring_status')
          : Promise.resolve({ data: null, error: null }),
      ])

      if (!schedRes.error && Array.isArray(schedRes.data)) {
        setSlots(schedRes.data as PrivateTutoringSlot[])
      }
      if (!statusRes.error && statusRes.data) {
        setStatus(statusRes.data as PrivateTutoringStatus)
      } else if (!user) {
        setStatus(null)
      }
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (!authLoading) {
      void loadData()
    }
  }, [authLoading, loadData])

  useEffect(() => {
    if (profile?.phone && !phoneInput) {
      setPhoneInput(profile.phone)
    }
  }, [profile?.phone])

  const weeks = useMemo(() => groupSlotsByWeek(slots), [slots])

  function handleSelectSlot(slot: PrivateTutoringSlot) {
    if (slot.is_booked || status?.has_booked) return
    if (!user) {
      navigate(`/login?returnTo=${encodeURIComponent(PRIVATE_TUTORING_PATH)}`)
      return
    }
    if (!isStudent) {
      toast.error('حجز الحصة المجانية متاح من حساب الطالب فقط.')
      return
    }
    setSelectedSlot(slot)
  }

  async function handleConfirmBooking() {
    if (!selectedSlot || bookingBusy) return
    if (!user) {
      navigate(`/login?returnTo=${encodeURIComponent(PRIVATE_TUTORING_PATH)}`)
      return
    }

    setBookingBusy(true)
    try {
      const { data, error } = await supabase.rpc('book_private_tutoring_trial', {
        p_slot_date: selectedSlot.slot_date,
        p_phone: phoneInput.trim() || null,
      })

      if (error) {
        toast.error(mapBookingError(error.message || ''))
        await loadData()
        return
      }

      const bookingId = typeof (data as { id?: unknown } | null)?.id === 'string'
        ? (data as { id: string }).id
        : ''

      if (bookingId) {
        void notifyPrivateTutoringEmail('private_tutoring_booking', bookingId)
      }

      toast.success('تم تأكيد حجز حصتك المجانية وإرسال التفاصيل على بريدك الإلكتروني ✅')
      setSelectedSlot(null)
      await loadData()
    } finally {
      setBookingBusy(false)
    }
  }

  const booking = status?.booking || null
  const bookingDateInfo = booking ? formatSlotDateParts(booking.slot_date) : null
  const meetingUrl = booking?.zoom_url && isValidMeetingUrl(booking.zoom_url) ? booking.zoom_url.trim() : ''

  return (
    <div className="min-h-screen bg-[#faf7ff] pb-20" dir="rtl">
      {/* Hero Banner */}
      <section
        className="relative overflow-hidden py-14 text-white"
        style={{ background: 'linear-gradient(135deg, #2d1254 0%, #5b1fa6 55%, #c72886 100%)' }}
      >
        <div className="max-w-5xl mx-auto px-4 relative z-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 border border-white/25 px-4 py-1.5 text-xs font-extrabold text-amber-200 mb-5">
            <GraduationCap size={16} />
            <span>كورس فردي خاص 1 إلى 1 مع أ. علي مغربي</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 items-center">
            <div className="lg:col-span-3">
              <h1 className="text-3xl sm:text-4xl font-black leading-tight mb-4">
                كورس التأسيس الفردي الخاص مع المعلم
              </h1>
              <p className="text-white/90 text-base sm:text-lg leading-relaxed mb-6">
                تأسيس فردي مباشر مصمّم لمستواك ونقاط ضعفك خطوة بخطوة مع أ. علي مغربي.
                ابدأ الآن بحجز <strong>أول حصة مجانية</strong> قبل الاشتراك، وتابع كل تفاصيل دورتك مباشرة عبر المنصة وبريدك الإلكتروني.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                {!user ? (
                  <Link
                    to={`/login?returnTo=${encodeURIComponent(PRIVATE_TUTORING_PATH)}`}
                    className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#2d1254] font-black px-6 py-3.5 shadow-lg transition"
                  >
                    <Calendar size={18} />
                    <span>سجّل واحجز موعد مع المعلم مجانًا</span>
                    <ArrowLeft size={17} />
                  </Link>
                ) : !status?.has_booked ? (
                  <a
                    href="#private-schedule"
                    className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#2d1254] font-black px-6 py-3.5 shadow-lg transition"
                  >
                    <Calendar size={18} />
                    <span>احجز موعد مع المعلم مجانًا</span>
                    <ArrowLeft size={17} />
                  </a>
                ) : status?.is_enrolled ? (
                  <span className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 text-white font-black px-5 py-3">
                    <CheckCircle2 size={18} />
                    <span>أنت مشترك في الكورس الفردي الخاص</span>
                  </span>
                ) : (
                  <Link
                    to={`/checkout?plan=${PRIVATE_TUTORING_PLAN_CODE}`}
                    className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#2d1254] font-black px-6 py-3.5 shadow-lg transition"
                  >
                    <span>اشترك الآن في الكورس الفردي الخاص ({PRIVATE_TUTORING_PRICE_SAR} ريال)</span>
                    <ArrowLeft size={17} />
                  </Link>
                )}
              </div>
            </div>

            <div className="lg:col-span-2">
              <div className="rounded-3xl bg-white/10 backdrop-blur-md border border-white/20 p-6 shadow-2xl">
                <div className="flex items-center justify-between mb-3">
                  <span className="rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-100 text-xs font-black px-3 py-1">
                    أول حصة مجانية قبل الاشتراك
                  </span>
                  <span className="text-xs font-bold text-white/80">تأسيس فردي</span>
                </div>
                <div className="flex items-baseline gap-1.5 mb-4">
                  <span className="text-4xl font-black text-amber-300">{PRIVATE_TUTORING_PRICE_SAR}</span>
                  <CurrencySymbol currency="SAR" className="text-xl text-amber-200" />
                  <span className="text-xs text-white/75 mr-1">للكورس الفردي الكامل</span>
                </div>
                <ul className="space-y-2.5 text-sm text-white/90">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 size={16} className="text-amber-300 shrink-0 mt-1" />
                    <span>أول حصة تجريبية مجانية بالكامل مع المعلم قبل الدفع</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 size={16} className="text-amber-300 shrink-0 mt-1" />
                    <span>مواعيد مخصّصة للمنصة: الأحد إلى الأربعاء (7:00 – 8:00 م بتوقيت السعودية)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 size={16} className="text-amber-300 shrink-0 mt-1" />
                    <span>تأكيد فوري ومتابعة مستمرة عبر بريدك الإلكتروني المسجّل</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 size={16} className="text-amber-300 shrink-0 mt-1" />
                    <span>عند الاشتراك يُفتح لك كامل محتوى «بابا الكمي» على المنصة</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 mt-10 space-y-8">
        {/* 3 Steps strip */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              step: '1',
              title: 'سجّل حسابك في المنصة',
              desc: 'ادخل بحسابك أو أنشئ حسابًا جديدًا لتظهر لك المواعيد المتاحة وتصلك رسائل المتابعة على إيميلك.',
              done: Boolean(user),
            },
            {
              step: '2',
              title: 'احجز الحصة المجانية الأولى',
              desc: 'اختر اليوم المناسب من جدول الأحد إلى الأربعاء (7:00 – 8:00 م بتوقيت السعودية).',
              done: Boolean(status?.has_booked),
            },
            {
              step: '3',
              title: 'اشترك بعد الحصة المجانية',
              desc: `بعد الحصة المجانية، فعّل اشتراكك في الكورس الفردي الخاص (${PRIVATE_TUTORING_PRICE_SAR} ريال) بنفس آلية السداد الآمنة.`,
              done: Boolean(status?.is_enrolled),
            },
          ].map((item) => (
            <div
              key={item.step}
              className={`rounded-2xl border p-5 bg-white shadow-sm transition ${
                item.done ? 'border-emerald-200 bg-emerald-50/40' : 'border-purple-100'
              }`}
            >
              <div className="flex items-center gap-3 mb-2">
                <span
                  className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-sm ${
                    item.done ? 'bg-emerald-500 text-white' : 'bg-purple-100 text-brand-purple'
                  }`}
                >
                  {item.done ? '✓' : item.step}
                </span>
                <h2 className="font-black text-brand-navy text-base">{item.title}</h2>
              </div>
              <p className="text-sm text-gray-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </section>

        {/* Active Booking Summary (when student already booked) */}
        {booking && bookingDateInfo && (
          <section className="rounded-3xl border-2 border-purple-200 bg-white p-6 sm:p-7 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-2xl bg-purple-100 text-brand-purple flex items-center justify-center">
                  <UserCheck size={22} />
                </span>
                <div>
                  <span className="inline-block text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-3 py-0.5 mb-1">
                    {booking.status === 'completed' ? 'اكتملت الحصة المجانية' : 'تم تأكيد حجز حصتك المجانية'}
                  </span>
                  <h2 className="text-xl font-black text-brand-navy">موعدك مع أ. علي مغربي</h2>
                </div>
              </div>
              <div className="text-xs font-bold text-gray-500 flex items-center gap-1.5">
                <Mail size={14} className="text-brand-purple" />
                <span>تصل المتابعة إلى: {booking.student_email || user?.email}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
              <div className="rounded-2xl bg-[#faf7ff] border border-purple-100 p-4">
                <div className="text-xs text-gray-500 mb-1">اليوم والتاريخ</div>
                <div className="font-black text-brand-navy">{bookingDateInfo.fullArabic}</div>
              </div>
              <div className="rounded-2xl bg-[#faf7ff] border border-purple-100 p-4">
                <div className="text-xs text-gray-500 mb-1">الوقت (بتوقيت السعودية)</div>
                <div className="font-black text-brand-navy">7:00 م – 8:00 م</div>
              </div>
              <div className="rounded-2xl bg-[#faf7ff] border border-purple-100 p-4">
                <div className="text-xs text-gray-500 mb-1">حالة اللقاء</div>
                <div className="font-black text-brand-purple">
                  {meetingUrl ? 'رابط اللقاء جاهز للانضمام' : 'سيصلك رابط اللقاء قبل الموعد'}
                </div>
              </div>
            </div>

            {booking.teacher_notes && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 mb-5 text-sm text-amber-950">
                <strong className="block mb-1">ملاحظة المعلم:</strong>
                <p className="leading-relaxed">{booking.teacher_notes}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {meetingUrl && (
                <a
                  href={meetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-2xl bg-brand-purple hover:bg-purple-800 text-white font-black px-5 py-3 transition"
                >
                  <Video size={18} />
                  <span>الدخول إلى الحصة المباشرة</span>
                </a>
              )}
              {!status?.is_enrolled && (
                <Link
                  to={`/checkout?plan=${PRIVATE_TUTORING_PLAN_CODE}`}
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-l from-[#ff8008] to-[#e91e8c] text-white font-black px-6 py-3 shadow-md hover:opacity-95 transition"
                >
                  <span>اشترك الآن في الكورس الفردي الخاص — {PRIVATE_TUTORING_PRICE_SAR} ريال</span>
                  <ArrowLeft size={17} />
                </Link>
              )}
            </div>
          </section>
        )}

        {/* Schedule Section */}
        <section id="private-schedule" className="rounded-3xl border border-purple-100 bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-black text-brand-navy mb-1">
                جدول مواعيد الحصة المجانية مع المعلم
              </h2>
              <p className="text-sm text-gray-500">
                المواعيد المخصّصة للمنصة من <strong>الأحد إلى الأربعاء</strong> يوميًا من الساعة <strong>7:00 إلى 8:00 مساءً بتوقيت السعودية</strong>.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-3 py-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                متاح للحجز
              </span>
              <span className="inline-flex items-center gap-1.5 text-gray-500 bg-gray-100 border border-gray-200 rounded-full px-3 py-1">
                <span className="w-2 h-2 rounded-full bg-gray-400" />
                محجوز
              </span>
            </div>
          </div>

          {!user && (
            <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-bold text-amber-950">
                سجّل دخولك أو أنشئ حسابًا مجانيًا أولًا لتتمكن من حجز الموعد المناسب واستلام تأكيد الحجز على إيميلك.
              </p>
              <Link
                to={`/login?returnTo=${encodeURIComponent(PRIVATE_TUTORING_PATH)}`}
                className="rounded-xl bg-brand-navy text-white text-xs font-black px-4 py-2.5 hover:opacity-90 transition"
              >
                تسجيل الدخول / إنشاء حساب
              </Link>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex justify-center">
              <div className="w-10 h-10 rounded-full border-4 border-brand-pink border-t-transparent animate-spin" />
            </div>
          ) : weeks.length === 0 ? (
            <div className="py-10 text-center text-gray-500 font-bold">
              لا توجد مواعيد متاحة حاليًا. حاول مرة أخرى بعد قليل.
            </div>
          ) : (
            <div className="space-y-6">
              {weeks.map((week) => (
                <div key={week.weekKey}>
                  <h3 className="text-sm font-black text-brand-purple mb-3 flex items-center gap-2">
                    <Calendar size={15} />
                    <span>{week.label}</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {week.slots.map((slot) => {
                      const info = formatSlotDateParts(slot.slot_date)
                      const isSelected = selectedSlot?.slot_date === slot.slot_date
                      const disabled = slot.is_booked || Boolean(status?.has_booked)

                      return (
                        <button
                          key={slot.slot_date}
                          type="button"
                          disabled={disabled && !slot.is_mine}
                          onClick={() => handleSelectSlot(slot)}
                          className={`text-right rounded-2xl border p-4 transition-all ${
                            slot.is_mine
                              ? 'border-brand-purple bg-purple-50 ring-2 ring-brand-purple/25'
                              : slot.is_booked
                                ? 'border-gray-200 bg-gray-100/90 text-gray-400 cursor-not-allowed'
                                : isSelected
                                  ? 'border-brand-pink bg-pink-50/60 ring-2 ring-brand-pink/30 shadow-sm'
                                  : status?.has_booked
                                    ? 'border-gray-100 bg-gray-50 text-gray-400 cursor-not-allowed'
                                    : 'border-purple-100 bg-white hover:border-brand-purple hover:shadow-md cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className={`font-black text-base ${slot.is_booked && !slot.is_mine ? 'text-gray-400' : 'text-brand-navy'}`}>
                              {info.weekday}
                            </span>
                            {slot.is_mine ? (
                              <span className="rounded-full bg-brand-purple text-white text-[11px] font-black px-2.5 py-0.5">
                                موعدك
                              </span>
                            ) : slot.is_booked ? (
                              <span className="rounded-full bg-gray-200 text-gray-600 text-[11px] font-black px-2.5 py-0.5">
                                محجوز
                              </span>
                            ) : (
                              <span className="rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-black px-2.5 py-0.5">
                                متاح
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-bold text-gray-600 mb-2">
                            {info.dayNumber} {info.monthName}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs font-bold text-gray-500">
                            <Clock size={13} />
                            <span>{slot.start_time_label} – {slot.end_time_label} (السعودية)</span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Confirmation box when a slot is selected */}
          {selectedSlot && !status?.has_booked && (
            <div className="mt-8 rounded-2xl border-2 border-brand-purple bg-[#fbf7ff] p-5 sm:p-6">
              <h3 className="text-lg font-black text-brand-navy mb-2">
                تأكيد حجز الحصة المجانية
              </h3>
              <p className="text-sm text-gray-600 mb-4 leading-relaxed">
                أنت على وشك حجز الحصة المجانية الأولى يوم{' '}
                <strong className="text-brand-purple">{formatSlotDateParts(selectedSlot.slot_date).fullArabic}</strong>{' '}
                من الساعة <strong>7:00 إلى 8:00 مساءً بتوقيت السعودية</strong>.
                سيتم إرسال تأكيد الحجز ومتابعة دورتك إلى إيميلك المسجّل ({user?.email}).
              </p>

              <div className="max-w-md mb-4">
                <label className="block text-xs font-bold text-brand-navy mb-1.5">
                  رقم الجوال / الواتساب للتواصل (اختياري)
                </label>
                <div className="relative">
                  <Phone size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="tel"
                    dir="ltr"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="05XXXXXXXX"
                    className="w-full h-11 rounded-xl border border-purple-200 bg-white pr-10 pl-3 text-sm font-bold text-left outline-none focus:border-brand-purple"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={bookingBusy}
                  onClick={() => void handleConfirmBooking()}
                  className="rounded-xl bg-gradient-to-l from-brand-purple to-brand-pink text-white font-black px-6 py-3 text-sm shadow-md hover:opacity-95 disabled:opacity-60 transition"
                >
                  {bookingBusy ? 'جاري تأكيد الحجز...' : 'تأكيد حجز الموعد المجاني'}
                </button>
                <button
                  type="button"
                  disabled={bookingBusy}
                  onClick={() => setSelectedSlot(null)}
                  className="rounded-xl border border-gray-200 bg-white text-gray-600 font-bold px-5 py-3 text-sm hover:bg-gray-50 transition"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Paid Enrollment Section (Unlocked after free trial booking) */}
        <section className="rounded-3xl border border-purple-100 bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-black text-brand-purple bg-purple-50 rounded-full px-3 py-1">
                <ShieldCheck size={14} />
                <span>الاشتراك في كورس التأسيس الفردي الخاص</span>
              </div>
              <h2 className="text-2xl font-black text-brand-navy">
                سعر الكورس الفردي الخاص: {PRIVATE_TUTORING_PRICE_SAR} <CurrencySymbol currency="SAR" className="text-lg" />
              </h2>
              <p className="text-sm text-gray-600 leading-relaxed">
                يُتاح الدفع والاشتراك عبر المنصة بنفس بوابة السداد الآمنة (Paymob) مباشرةً <strong>بعد حجز الحصة المجانية الأولى</strong>، ويشمل اشتراكك متابعة فردية كاملة مع أ. علي مغربي بالإضافة إلى فتح كامل محتوى «بابا الكمي» في حسابك.
              </p>
            </div>

            <div className="shrink-0">
              {status?.is_enrolled ? (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-5 py-4 text-emerald-800 font-black text-sm flex items-center gap-2">
                  <CheckCircle2 size={18} />
                  <span>تم تفعيل اشتراكك في الكورس الفردي</span>
                </div>
              ) : status?.can_enroll ? (
                <Link
                  to={`/checkout?plan=${PRIVATE_TUTORING_PLAN_CODE}`}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#ff8008] to-[#e91e8c] text-white font-black px-7 py-4 text-base shadow-lg hover:opacity-95 transition"
                >
                  <span>اشترك الآن ({PRIVATE_TUTORING_PRICE_SAR} ريال)</span>
                  <ArrowLeft size={18} />
                </Link>
              ) : (
                <div className="rounded-2xl bg-gray-50 border border-gray-200 px-5 py-4 text-gray-600 text-xs font-bold flex items-center gap-2.5 max-w-xs">
                  <Lock size={16} className="text-brand-purple shrink-0" />
                  <span>احجز الحصة المجانية الأولى من الجدول أعلاه أولًا، وسيُفتح لك زر الاشتراك فورًا بعدها.</span>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
