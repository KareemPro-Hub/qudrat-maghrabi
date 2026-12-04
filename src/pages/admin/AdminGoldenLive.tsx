import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { SectionToolbar, Spinner } from '../../components/admin/lightKit'
import { supabase } from '../../lib/supabase'
import AdminGoldenLiveRegistrations from './AdminGoldenLiveRegistrations'
import { GOLDEN_LIVE_PATH, GOLDEN_LIVE_REGISTRATIONS_ADMIN_PATH, formatGoldenSessionTime, isZoomJoinUrl, type GoldenLiveSession } from '../../lib/goldenSections'

const emptyForm = { title: '', starts_at: '', ends_at: '', zoom_url: '', is_published: false }

// datetime-local represents Saudi time, regardless of the admin's device timezone.
function toRiyadhInput(value: string | null) {
  return value ? new Date(Date.parse(value) + 3 * 60 * 60 * 1000).toISOString().slice(0, 16) : ''
}

export default function AdminGoldenLive() {
  const [searchParams] = useSearchParams()
  return searchParams.get('view') === 'registrations'
    ? <AdminGoldenLiveRegistrations />
    : <AdminGoldenLiveSchedule />
}

function AdminGoldenLiveSchedule() {
  const formRef = useRef<HTMLFormElement>(null)
  const [sessions, setSessions] = useState<GoldenLiveSession[]>([])
  const [form, setForm] = useState(emptyForm)
  const [editing, setEditing] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('golden_live_sessions').select('*').order('starts_at').order('id')
    setLoadError(Boolean(error))
    if (!error) setSessions(data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => { void load() }, [load])

  function reset() {
    setEditing(null)
    setForm(emptyForm)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const title = form.title.trim()
    const zoomUrl = form.zoom_url.trim()
    const startsAt = new Date(`${form.starts_at}:00+03:00`)
    const endsAt = form.ends_at ? new Date(`${form.ends_at}:00+03:00`) : null
    if (!title || (zoomUrl && !isZoomJoinUrl(zoomUrl))) {
      toast.error('أضف عنوانًا، وتحقق من أن رابط الانضمام يستخدم zoom.us إن أضفته.')
      return
    }
    if (!Number.isFinite(startsAt.getTime()) || (endsAt && (!Number.isFinite(endsAt.getTime()) || endsAt <= startsAt))) {
      toast.error('اختر توقيت نهاية بعد بداية الحصة.')
      return
    }
    setSaving(true)
    const row = { title, zoom_url: zoomUrl, starts_at: startsAt.toISOString(), ends_at: endsAt?.toISOString() ?? null, is_published: form.is_published }
    const { data, error } = editing
      ? await supabase.from('golden_live_sessions').update(row).eq('id', editing).select('id').single()
      : await supabase.from('golden_live_sessions').insert(row).select('id').single()
    setSaving(false)
    if (error || !data) toast.error('تعذّر حفظ الحصة.')
    else {
      toast.success('تم حفظ الحصة')
      reset()
      await load()
    }
  }

  const awaitingLinks = sessions.filter(session => session.is_published &&
    Date.parse(session.starts_at) >= Date.now() && !isZoomJoinUrl(session.zoom_url)).length

  return (
    <>
      <SectionToolbar title="حصص دورة الأقسام الذهبية" subtitle="المواعيد بتوقيت السعودية. أضف رابط زوم من «تعديل الحصة» ليظهر للطلاب المسجلين."
        action={<div className="golden-live-admin-actions">
          <Link to={GOLDEN_LIVE_REGISTRATIONS_ADMIN_PATH} className="row-action">الطلاب المسجّلون</Link>
          <Link to={GOLDEN_LIVE_PATH} className="row-action">صفحة التسجيل للطلاب</Link>
        </div>} />
      {awaitingLinks > 0 && (
        <div className="admin-card p-4" role="status">
          <strong>{awaitingLinks} من الحصص القادمة تحتاج رابط زوم.</strong>
          <p>افتح «تعديل الحصة» وأضف رابط الانضمام قبل موعدها.</p>
        </div>
      )}
      <section className="admin-card p-5">
        <form ref={formRef} className="admin-form scroll-mt-28" onSubmit={save}>
          <h3>{editing ? 'تعديل الحصة' : 'إضافة حصة'}</h3>
          <label>عنوان الحصة<input required maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <div className="form-grid">
            <label>البداية<input required type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} /></label>
            <label>النهاية (اختياري)<input type="datetime-local" value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} /></label>
          </div>
          <label>رابط انضمام الطلاب إلى زوم (يمكن إضافته لاحقًا)<input type="url" dir="ltr" maxLength={2048} value={form.zoom_url} onChange={(e) => setForm({ ...form, zoom_url: e.target.value })} /></label>
          <label><input type="checkbox" checked={form.is_published} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} /> إظهار الحصة للطلاب المسجلين</label>
          <div className="form-row">
            <button className="primary-admin" type="submit" disabled={saving}>{saving ? 'جاري الحفظ…' : 'حفظ الحصة'}</button>
            {editing && <button className="row-action" type="button" onClick={reset}>إلغاء</button>}
          </div>
        </form>
      </section>
      {loading ? <Spinner /> : loadError ? (
        <button className="row-action" type="button" onClick={() => void load()}>تعذّر تحميل الحصص. حاول مرة أخرى</button>
      ) : sessions.length === 0 ? <p>لم تُضَف حصص بعد.</p> : (
        <article className="admin-card data-card" data-searchable>
          <div className="table-wrap">
            <table>
              <thead><tr><th>الحصة</th><th>الموعد</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
              <tbody>
                {sessions.map((session) => (
                  <tr key={session.id}>
                    <td>{session.title}</td>
                    <td>{formatGoldenSessionTime(session.starts_at)}</td>
                    <td>{session.is_published ? (isZoomJoinUrl(session.zoom_url) ? 'منشورة' : 'منشورة · بانتظار رابط زوم') : 'مسودة'}</td>
                    <td><button type="button" className="row-action" disabled={saving} onClick={() => {
                      setEditing(session.id)
                      setForm({
                        title: session.title, zoom_url: session.zoom_url, is_published: session.is_published,
                        starts_at: toRiyadhInput(session.starts_at), ends_at: toRiyadhInput(session.ends_at),
                      })
                      formRef.current?.scrollIntoView({ block: 'start' })
                    }}>تعديل الحصة</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}
    </>
  )
}
