import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { SectionToolbar, Spinner } from '../../components/admin/lightKit'
import { supabase } from '../../lib/supabase'
import {
  PRIVATE_TUTORING_PATH,
  formatSlotDateParts,
  isValidMeetingUrl,
  notifyPrivateTutoringEmail,
  type PrivateTutoringBooking,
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

const STATUS_LABELS: Record<string, string> = {
  booked: 'محجوز (قادم)',
  completed: 'مكتملة',
  cancelled: 'ملغى',
}

export default function AdminPrivateTutoring() {
  const [bookings, setBookings] = useState<PrivateTutoringBooking[]>([])
  const [enrollments, setEnrollments] = useState<PrivateEnrollmentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<PrivateTutoringBooking | null>(null)
  const [zoomUrl, setZoomUrl] = useState('')
  const [statusVal, setStatusVal] = useState<'booked' | 'completed' | 'cancelled'>('booked')
  const [notes, setNotes] = useState('')
  const [sendEmailFlag, setSendEmailFlag] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.rpc('admin_list_private_tutoring')
    if (error) {
      toast.error('تعذّر تحميل بيانات الكورس الفردي.')
      setLoading(false)
      return
    }
    const payload = data as { bookings?: PrivateTutoringBooking[]; enrollments?: PrivateEnrollmentRow[] } | null
    setBookings(Array.isArray(payload?.bookings) ? payload!.bookings : [])
    setEnrollments(Array.isArray(payload?.enrollments) ? payload!.enrollments : [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function startEdit(row: PrivateTutoringBooking) {
    setEditing(row)
    setZoomUrl(row.zoom_url || '')
    setStatusVal(row.status)
    setNotes(row.teacher_notes || '')
    setSendEmailFlag(true)
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!editing || saving) return

    const trimmedZoom = zoomUrl.trim()
    if (trimmedZoom && !isValidMeetingUrl(trimmedZoom)) {
      toast.error('الرجاء إدخال رابط Zoom أو Google Meet صحيح يبدأ بـ https://')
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
        if (sent) {
          toast.success('تم الحفظ وإرسال إيميل المتابعة للطالب ✅')
        } else {
          toast.success('تم الحفظ داخل المنصة (تعذّر إرسال الإيميل مؤقتًا).')
        }
      } else {
        toast.success('تم حفظ التعديلات بنجاح ✅')
      }

      setEditing(null)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const upcomingCount = bookings.filter((b) => b.status === 'booked').length
  const completedCount = bookings.filter((b) => b.status === 'completed').length
  const activeEnrollmentsCount = enrollments.filter((e) => e.status === 'active').length

  return (
    <>
      <SectionToolbar
        title="الكورس الفردي الخاص مع المعلم"
        subtitle="جدول الحصص المجانية (الأحد – الأربعاء · 7:00 – 8:00 م بتوقيت السعودية) وإشعارات البريد تصل تلقائيًا إلى mr.ali.maths1@gmail.com وإلى إيميل الطالب."
        action={
          <Link to={PRIVATE_TUTORING_PATH} className="row-action">
            فتح صفحة الكورس للطلاب
          </Link>
        }
      />

      <div className="kpi-grid" style={{ marginBottom: 18 }}>
        <article className="admin-card kpi-card">
          <span>حجوزات قادمة</span>
          <strong>{upcomingCount}</strong>
        </article>
        <article className="admin-card kpi-card">
          <span>حصص مجانية مكتملة</span>
          <strong>{completedCount}</strong>
        </article>
        <article className="admin-card kpi-card">
          <span>مشتركو الكورس الفردي (2500 ريال)</span>
          <strong>{activeEnrollmentsCount}</strong>
        </article>
        <article className="admin-card kpi-card">
          <span>إجمالي الحجوزات</span>
          <strong>{bookings.length}</strong>
        </article>
      </div>

      {editing && (
        <section className="admin-card p-5" style={{ marginBottom: 18 }}>
          <form className="admin-form" onSubmit={handleSave}>
            <h3>إدارة موعد الطالب: {editing.student_name} ({formatSlotDateParts(editing.slot_date).fullArabic})</h3>
            <div className="form-grid">
              <label>
                حالة الحجز
                <select
                  value={statusVal}
                  onChange={(e) => setStatusVal(e.target.value as 'booked' | 'completed' | 'cancelled')}
                >
                  <option value="booked">محجوز (قادم)</option>
                  <option value="completed">مكتملة</option>
                  <option value="cancelled">ملغى (إتاحة اليوم لطالب آخر)</option>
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
              ملاحظة متابعة للطالب (تظهر له في حسابه وفي الإيميل)
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: أهلاً بك، جهّز ورقة وقلم وسنبدأ بتحديد مستواك في الجبر والهندسة."
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={sendEmailFlag}
                onChange={(e) => setSendEmailFlag(e.target.checked)}
              />
              إرسال إيميل متابعة فوري للطالب ({editing.student_email})
            </label>
            <div className="form-row">
              <button className="primary-admin" type="submit" disabled={saving}>
                {saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
              <button className="row-action" type="button" onClick={() => setEditing(null)}>
                إلغاء
              </button>
            </div>
          </form>
        </section>
      )}

      {loading ? (
        <Spinner />
      ) : (
        <>
          <article className="admin-card data-card" data-searchable style={{ marginBottom: 20 }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #eee', fontWeight: 800 }}>
              حجوزات الحصة المجانية الأولى
            </div>
            {bookings.length === 0 ? (
              <p style={{ padding: 18, color: '#6b7280' }}>لا توجد حجوزات حتى الآن.</p>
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
                      <th>الاشتراك (2500)</th>
                      <th>إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bookings.map((b) => (
                      <tr key={b.id}>
                        <td><strong>{b.student_name || 'طالب'}</strong></td>
                        <td>
                          <div>{b.student_email}</div>
                          {b.student_phone && <small dir="ltr">{b.student_phone}</small>}
                        </td>
                        <td>{formatSlotDateParts(b.slot_date).fullArabic}</td>
                        <td>{STATUS_LABELS[b.status] || b.status}</td>
                        <td>{b.zoom_url ? 'مضاف ✅' : 'لم يُضف بعد'}</td>
                        <td>{b.is_enrolled ? 'مشترك ✅' : 'بعد الحصة'}</td>
                        <td>
                          <button type="button" className="row-action" onClick={() => startEdit(b)}>
                            إدارة / رابط اللقاء
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>

          <article className="admin-card data-card" data-searchable>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #eee', fontWeight: 800 }}>
              الطلاب المشتركون في الكورس الفردي الخاص (2500 ريال)
            </div>
            {enrollments.length === 0 ? (
              <p style={{ padding: 18, color: '#6b7280' }}>لا يوجد مشتركون مدفوعون في الكورس الفردي حتى الآن.</p>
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
                    {enrollments.map((e) => (
                      <tr key={e.id}>
                        <td><strong>{e.student_name || 'طالب'}</strong></td>
                        <td>{e.student_email}</td>
                        <td dir="ltr">{e.student_phone || '—'}</td>
                        <td>{e.amount_sar} ريال</td>
                        <td>{new Date(e.enrolled_at).toLocaleDateString('ar-SA')}</td>
                        <td>{e.status === 'active' ? 'نشط ✅' : e.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        </>
      )}
    </>
  )
}
