import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Award,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  GraduationCap,
  Mail,
  Phone,
  RefreshCw,
  Users,
  Video,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Modal, Spinner, StatusBadge, avatarClass, initials } from '../../components/admin/lightKit'
import { supabase } from '../../lib/supabase'
import {
  PRIVATE_TUTORING_PATH,
  PRIVATE_TUTORING_PRICE_SAR,
  formatSlotDateParts,
  isValidMeetingUrl,
  notifyPrivateTutoringEmail,
  type PrivateTutoringBooking,
  type PrivateTutoringSlot,
} from '../../lib/privateTutoring'

type PrivateEnrollmentRow = {
  id: string
  student_id: string
  student_name: string
  student_email: string
  student_phone: string
  amount_sar: number
  status: string
  enrolled_at: string
}

type BookingFilter = 'all' | 'booked' | 'completed' | 'cancelled'

const STATUS_META: Record<
  string,
  { label: string; variant: 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  booked: { label: 'محجوز · قادم', variant: 'warning' },
  completed: { label: 'حصة مكتملة', variant: 'success' },
  cancelled: { label: 'ملغى', variant: 'neutral' },
}

export default function AdminPrivateTutoring() {
  const [bookings, setBookings] = useState<PrivateTutoringBooking[]>([])
  const [enrollments, setEnrollments] = useState<PrivateEnrollmentRow[]>([])
  const [schedule, setSchedule] = useState<PrivateTutoringSlot[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState<BookingFilter>('all')

  const [editing, setEditing] = useState<PrivateTutoringBooking | null>(null)
  const [zoomUrl, setZoomUrl] = useState('')
  const [statusVal, setStatusVal] = useState<'booked' | 'completed' | 'cancelled'>('booked')
  const [notes, setNotes] = useState('')
  const [sendEmailFlag, setSendEmailFlag] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true)
    else setLoading(true)

    try {
      const [adminRes, schedRes] = await Promise.all([
        supabase.rpc('admin_list_private_tutoring'),
        supabase.rpc('get_private_tutoring_schedule', { p_weeks: 3 }),
      ])

      if (adminRes.error) {
        toast.error('تعذّر تحميل بيانات الكورس الفردي.')
      } else {
        const payload = adminRes.data as {
          bookings?: PrivateTutoringBooking[]
          enrollments?: PrivateEnrollmentRow[]
        } | null
        setBookings(Array.isArray(payload?.bookings) ? payload!.bookings : [])
        setEnrollments(Array.isArray(payload?.enrollments) ? payload!.enrollments : [])
      }

      if (!schedRes.error && Array.isArray(schedRes.data)) {
        setSchedule(schedRes.data as PrivateTutoringSlot[])
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const bookingByDate = useMemo(() => {
    const map = new Map<string, PrivateTutoringBooking>()
    for (const b of bookings) {
      if (b.status === 'booked' || b.status === 'completed') {
        map.set(b.slot_date, b)
      }
    }
    return map
  }, [bookings])

  const filteredBookings = useMemo(() => {
    if (filter === 'all') return bookings
    return bookings.filter((b) => b.status === filter)
  }, [bookings, filter])

  function startEdit(row: PrivateTutoringBooking) {
    setEditing(row)
    setZoomUrl(row.zoom_url || '')
    setStatusVal(row.status)
    setNotes(row.teacher_notes || '')
    setSendEmailFlag(true)
  }

  async function handleCopyPublicUrl() {
    const url = `${window.location.origin}${PRIVATE_TUTORING_PATH}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success('تم نسخ رابط صفحة الكورس الفردي للطلاب ✅')
    } catch {
      toast.error('تعذّر النسخ تلقائيًا')
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!editing || saving) return

    const trimmedZoom = zoomUrl.trim()
    if (trimmedZoom && !isValidMeetingUrl(trimmedZoom)) {
      toast.error('أدخل رابط Zoom أو Google Meet صحيحًا يبدأ بـ https://')
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase.rpc('admin_update_private_tutoring_booking', {
        p_booking_id: editing.id,
        p_status: statusVal,
        p_zoom_url: trimmedZoom,
        p_teacher_notes: notes.trim(),
      })

      if (error) {
        toast.error('تعذّر حفظ التعديلات.')
        return
      }

      if (sendEmailFlag) {
        const sent = await notifyPrivateTutoringEmail('private_tutoring_update', editing.id)
        toast.success(
          sent
            ? 'تم الحفظ وإرسال إيميل المتابعة للطالب ✅'
            : 'تم الحفظ في المنصة (تعذّر إرسال الإيميل مؤقتًا).',
        )
      } else {
        toast.success('تم حفظ التعديلات بنجاح ✅')
      }

      setEditing(null)
      await load(true)
    } finally {
      setSaving(false)
    }
  }

  const upcomingCount = bookings.filter((b) => b.status === 'booked').length
  const completedCount = bookings.filter((b) => b.status === 'completed').length
  const activeEnrollments = enrollments.filter((e) => e.status === 'active')
  const totalRevenueSar = activeEnrollments.reduce((sum, e) => sum + Number(e.amount_sar || 0), 0)

  const kpis = [
    {
      label: 'حجوزات قادمة',
      value: upcomingCount,
      hint: 'بانتظار موعد الحصة المجانية',
      bg: '#f5edff',
      color: '#6d28d9',
      icon: <CalendarClock size={22} aria-hidden="true" />,
    },
    {
      label: 'حصص مجانية مكتملة',
      value: completedCount,
      hint: 'مؤهلون للاشتراك الفردي',
      bg: '#ecfdf5',
      color: '#059669',
      icon: <CheckCircle2 size={22} aria-hidden="true" />,
    },
    {
      label: `مشتركو الكورس الفردي (${PRIVATE_TUTORING_PRICE_SAR} ريال)`,
      value: activeEnrollments.length,
      hint: totalRevenueSar > 0 ? `الإجمالي: ${totalRevenueSar.toLocaleString('en-US')} ريال` : 'نشطون حاليًا',
      bg: '#fffbeb',
      color: '#d97706',
      icon: <Award size={22} aria-hidden="true" />,
    },
    {
      label: 'إجمالي الحجوزات',
      value: bookings.length,
      hint: 'منذ إطلاق الكورس الفردي',
      bg: '#fdf2f8',
      color: '#db2777',
      icon: <Users size={22} aria-hidden="true" />,
    },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Hero Banner */}
      <section
        style={{
          borderRadius: 24,
          padding: '24px 28px',
          background: 'linear-gradient(135deg, #2d1254 0%, #5b1fa6 56%, #c72886 100%)',
          color: '#fff',
          boxShadow: '0 16px 38px rgba(61, 16, 112, 0.18)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
        }}
      >
        <div style={{ maxWidth: 660 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 12px',
                borderRadius: 999,
                background: 'rgba(255, 211, 77, 0.2)',
                border: '1px solid rgba(255, 211, 77, 0.45)',
                color: '#ffe28a',
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              <GraduationCap size={15} aria-hidden="true" />
              تأسيس فردي 1 إلى 1 · {PRIVATE_TUTORING_PRICE_SAR} ريال
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 12px',
                borderRadius: 999,
                background: 'rgba(255, 255, 255, 0.14)',
                color: '#f7f1ff',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <Clock size={14} aria-hidden="true" />
              الأحد – الأربعاء · 7:00 – 8:00 م (السعودية)
            </span>
          </div>

          <h2 style={{ margin: '0 0 8px', fontSize: 24, fontWeight: 900, color: '#fff' }}>
            إدارة مواعيد الكورس الفردي الخاص مع المعلم
          </h2>

          <div
            style={{
              display: 'inline-flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 8,
              fontSize: 13.5,
              color: 'rgba(255, 255, 255, 0.9)',
              lineHeight: 1.7,
            }}
          >
            <Mail size={15} aria-hidden="true" style={{ color: '#ffe28a', flexShrink: 0 }} />
            <span>
              تصل الإشعارات تلقائيًا إلى <strong dir="ltr">mr.ali.maths1@gmail.com</strong> مع إيميل تأكيد ومتابعة تلقائي لإيميل كل طالب.
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <Link
            to={PRIVATE_TUTORING_PATH}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '11px 18px',
              borderRadius: 14,
              background: 'linear-gradient(135deg, #ffdc67 0%, #ffc337 100%)',
              color: '#2d1254',
              fontWeight: 900,
              fontSize: 14,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
              boxShadow: '0 8px 20px rgba(0,0,0,0.18)',
            }}
          >
            <ExternalLink size={16} aria-hidden="true" />
            <span>فتح صفحة الطلاب</span>
          </Link>
          <button
            type="button"
            onClick={() => void handleCopyPublicUrl()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '11px 15px',
              borderRadius: 14,
              background: 'rgba(255,255,255,0.14)',
              border: '1px solid rgba(255,255,255,0.28)',
              color: '#fff',
              fontWeight: 800,
              fontSize: 13.5,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <Copy size={15} aria-hidden="true" />
            <span>نسخ الرابط</span>
          </button>
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={refreshing}
            aria-label="تحديث البيانات"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 42,
              height: 42,
              borderRadius: 14,
              background: 'rgba(255,255,255,0.14)',
              border: '1px solid rgba(255,255,255,0.28)',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Executive KPI Grid */}
      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 16,
        }}
      >
        {kpis.map((item) => (
          <article
            key={item.label}
            className="admin-card"
            style={{
              padding: '20px 22px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontSize: 13.5, fontWeight: 800, color: '#6b5e77' }}>
                {item.label}
              </span>
              <span
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 13,
                  background: item.bg,
                  color: item.color,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {item.icon}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <strong style={{ fontSize: 32, fontWeight: 900, color: '#2b1844', lineHeight: 1 }}>
                {item.value.toLocaleString('en-US')}
              </strong>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#8f829c' }}>
                {item.hint}
              </span>
            </div>
          </article>
        ))}
      </section>

      {loading ? (
        <Spinner />
      ) : (
        <>
          {/* Live Upcoming Schedule Strip */}
          {schedule.length > 0 && (
            <section className="admin-card" style={{ padding: '20px 22px' }}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                <div>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: '#2b1844' }}>
                    حالة جدول الأسابيع القادمة (الأحد – الأربعاء)
                  </h3>
                  <p style={{ margin: '4px 0 0', fontSize: 13.5, color: '#837691' }}>
                    كل يوم من 7:00 إلى 8:00 مساءً بتوقيت السعودية — اضغط على أي يوم محجوز لإضافة رابط زوم أو ملاحظة.
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 800 }}>
                  <span style={{ padding: '4px 10px', borderRadius: 999, background: '#ecfdf5', color: '#047857' }}>
                    متاح: {schedule.filter((s) => !s.is_booked).length}
                  </span>
                  <span style={{ padding: '4px 10px', borderRadius: 999, background: '#f5edff', color: '#6d28d9' }}>
                    محجوز: {schedule.filter((s) => s.is_booked).length}
                  </span>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))',
                  gap: 10,
                }}
              >
                {schedule.slice(0, 12).map((slot) => {
                  const info = formatSlotDateParts(slot.slot_date)
                  const bookedRow = bookingByDate.get(slot.slot_date)
                  return (
                    <button
                      key={slot.slot_date}
                      type="button"
                      disabled={!bookedRow}
                      onClick={() => bookedRow && startEdit(bookedRow)}
                      style={{
                        textAlign: 'right',
                        padding: '12px 14px',
                        borderRadius: 15,
                        border: slot.is_booked ? '1.5px solid #c4b5fd' : '1px solid #e7e1ef',
                        background: slot.is_booked ? '#faf5ff' : '#ffffff',
                        cursor: bookedRow ? 'pointer' : 'default',
                        transition: 'transform .18s ease, box-shadow .18s ease',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                        <strong style={{ fontSize: 14, fontWeight: 900, color: '#2b1844' }}>{info.weekday}</strong>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: slot.is_booked ? '#7c3aed' : '#ecfdf5',
                            color: slot.is_booked ? '#fff' : '#059669',
                          }}
                        >
                          {slot.is_booked ? 'محجوز' : 'متاح'}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#5f526b' }}>
                        {info.dayNumber} {info.monthName}
                      </div>
                      <div style={{ fontSize: 11.5, color: '#8f829c', marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {bookedRow ? bookedRow.student_name : '7:00 – 8:00 م'}
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {/* Bookings Table Card */}
          <article className="admin-card data-card" data-searchable>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                paddingBottom: 16,
                marginBottom: 14,
                borderBottom: '1px solid #f0eaf7',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: '#2b1844' }}>
                  حجوزات الحصة المجانية الأولى
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: '#8b7e98' }}>
                  تابع الطلبات وأضف رابط اللقاء ليصل للطالب تلقائيًا عبر إيميله وداخل حسابه.
                </p>
              </div>

              <div className="segmented" role="group" aria-label="تصفية الحجوزات">
                {(
                  [
                    ['all', `الكل (${bookings.length})`],
                    ['booked', `قادم (${upcomingCount})`],
                    ['completed', `مكتملة (${completedCount})`],
                    ['cancelled', `ملغى (${bookings.filter((b) => b.status === 'cancelled').length})`],
                  ] as Array<[BookingFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={filter === key ? 'active' : ''}
                    onClick={() => setFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredBookings.length === 0 ? (
              <div
                style={{
                  padding: '38px 20px',
                  textAlign: 'center',
                  borderRadius: 16,
                  background: '#faf8fd',
                  border: '1px dashed #e2d8ee',
                }}
              >
                <span
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 16,
                    background: '#f1e7ff',
                    color: '#7c3aed',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 10,
                  }}
                >
                  <Calendar size={24} aria-hidden="true" />
                </span>
                <p style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 900, color: '#2b1844' }}>
                  {filter === 'all' ? 'لا توجد حجوزات للحصة المجانية بعد' : 'لا توجد حجوزات في هذا التصنيف'}
                </p>
                <p style={{ margin: 0, fontSize: 13.5, color: '#837691' }}>
                  بمجرد حجز أي طالب من صفحة الكورس الفردي سيظهر هنا فورًا ويصلك إشعار على mr.ali.maths1@gmail.com.
                </p>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>الطالب</th>
                      <th>التواصل</th>
                      <th>الموعد (7–8 م السعودية)</th>
                      <th>الحالة</th>
                      <th>رابط اللقاء</th>
                      <th>الاشتراك ({PRIVATE_TUTORING_PRICE_SAR})</th>
                      <th>إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBookings.map((b, idx) => {
                      const st = STATUS_META[b.status] || { label: b.status, variant: 'neutral' as const }
                      return (
                        <tr key={b.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <span className={`avatar-fallback ${avatarClass(idx)}`} style={{ width: 34, height: 34, borderRadius: 10, fontSize: 14 }}>
                                {initials(b.student_name)}
                              </span>
                              <strong style={{ color: '#2b1844' }}>{b.student_name || 'طالب'}</strong>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontSize: 13, fontWeight: 700, color: '#3b2d4d' }}>{b.student_email}</div>
                            {b.student_phone && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#7a6c88', marginTop: 2 }} dir="ltr">
                                <Phone size={12} aria-hidden="true" />
                                <span>{b.student_phone}</span>
                              </div>
                            )}
                          </td>
                          <td>
                            <strong style={{ color: '#3b225c' }}>{formatSlotDateParts(b.slot_date).fullArabic}</strong>
                          </td>
                          <td>
                            <StatusBadge variant={st.variant}>{st.label}</StatusBadge>
                          </td>
                          <td>
                            {b.zoom_url ? (
                              <StatusBadge variant="success">مضاف</StatusBadge>
                            ) : (
                              <StatusBadge variant="neutral">بانتظار الإضافة</StatusBadge>
                            )}
                          </td>
                          <td>
                            {b.is_enrolled ? (
                              <StatusBadge variant="success">مشترك</StatusBadge>
                            ) : (
                              <StatusBadge variant="neutral">بعد الحصة</StatusBadge>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="row-action"
                              onClick={() => startEdit(b)}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}
                            >
                              <Video size={14} aria-hidden="true" />
                              <span>إدارة / رابط اللقاء</span>
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </article>

          {/* Paid Private Students Card */}
          <article className="admin-card data-card" data-searchable>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                paddingBottom: 16,
                marginBottom: 14,
                borderBottom: '1px solid #f0eaf7',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: '#2b1844' }}>
                  الطلاب المشتركون في الكورس الفردي الخاص ({PRIVATE_TUTORING_PRICE_SAR} ريال)
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: '#8b7e98' }}>
                  يتم تفعيلهم وإضافتهم هنا تلقائيًا فور تأكيد السداد عبر بوابة الدفع.
                </p>
              </div>
              <span style={{ padding: '6px 14px', borderRadius: 999, background: '#fffbeb', border: '1px solid #fde68a', color: '#b45309', fontSize: 13, fontWeight: 900 }}>
                {activeEnrollments.length} مشترك نشط
              </span>
            </div>

            {enrollments.length === 0 ? (
              <div
                style={{
                  padding: '34px 20px',
                  textAlign: 'center',
                  borderRadius: 16,
                  background: '#faf8fd',
                  border: '1px dashed #e2d8ee',
                }}
              >
                <span
                  style={{
                    width: 50,
                    height: 50,
                    borderRadius: 16,
                    background: '#fffbeb',
                    color: '#d97706',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 10,
                  }}
                >
                  <Award size={24} aria-hidden="true" />
                </span>
                <p style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 900, color: '#2b1844' }}>
                  لا يوجد مشتركون مدفوعون في الكورس الفردي بعد
                </p>
                <p style={{ margin: 0, fontSize: 13.5, color: '#837691' }}>
                  بعد حضور الطالب للحصة المجانية وسداد {PRIVATE_TUTORING_PRICE_SAR} ريال سيظهر هنا تلقائيًا مع بيانات التواصل.
                </p>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>الطالب</th>
                      <th>البريد الإلكتروني</th>
                      <th>الجوال</th>
                      <th>المبلغ</th>
                      <th>تاريخ الاشتراك</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enrollments.map((e, idx) => (
                      <tr key={e.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span className={`avatar-fallback ${avatarClass(idx)}`} style={{ width: 34, height: 34, borderRadius: 10, fontSize: 14 }}>
                              {initials(e.student_name)}
                            </span>
                            <strong style={{ color: '#2b1844' }}>{e.student_name || 'طالب'}</strong>
                          </div>
                        </td>
                        <td>{e.student_email}</td>
                        <td dir="ltr">{e.student_phone || '—'}</td>
                        <td><strong>{Number(e.amount_sar).toLocaleString('en-US')} ريال</strong></td>
                        <td>{new Date(e.enrolled_at).toLocaleDateString('ar-SA')}</td>
                        <td>
                          <StatusBadge variant={e.status === 'active' ? 'success' : 'neutral'}>
                            {e.status === 'active' ? 'نشط' : e.status}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        </>
      )}

      {/* Manage Booking Modal */}
      {editing && (
        <Modal
          title={`إدارة موعد: ${editing.student_name || 'طالب'} (${formatSlotDateParts(editing.slot_date).fullArabic})`}
          onClose={() => !saving && setEditing(null)}
          wide
        >
          <form className="admin-form" onSubmit={handleSave}>
            <div className="form-grid">
              <label>
                حالة الحجز
                <select
                  value={statusVal}
                  onChange={(e) => setStatusVal(e.target.value as 'booked' | 'completed' | 'cancelled')}
                >
                  <option value="booked">محجوز (قادم)</option>
                  <option value="completed">حصة مكتملة</option>
                  <option value="cancelled">ملغى (فتح اليوم لطالب آخر)</option>
                </select>
              </label>
              <label>
                رابط اللقاء (Zoom أو Google Meet)
                <input
                  type="url"
                  dir="ltr"
                  placeholder="https://us02web.zoom.us/j/..."
                  value={zoomUrl}
                  onChange={(e) => setZoomUrl(e.target.value)}
                />
              </label>
            </div>
            <label>
              ملاحظة متابعة للطالب (تظهر له في حسابه وفي إيميل المتابعة)
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: أهلاً بك، جهّز ورقة وقلم وسنبدأ بتحديد مستواك في الجبر والهندسة."
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={sendEmailFlag}
                onChange={(e) => setSendEmailFlag(e.target.checked)}
              />
              <span>إرسال إيميل متابعة فوري للطالب ({editing.student_email})</span>
            </label>
            <div className="form-row">
              <button className="primary-admin" type="submit" disabled={saving}>
                {saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
              <button className="row-action" type="button" disabled={saving} onClick={() => setEditing(null)}>
                إلغاء
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
