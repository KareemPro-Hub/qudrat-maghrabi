import { useEffect, useState, type FormEvent } from 'react'
import toast from 'react-hot-toast'
import { SectionToolbar } from '../../components/admin/lightKit'
import { fetchMaintenanceMode, fetchPlatformDetails, savePlatformDetails, setMaintenanceMode, type PlatformDetails } from '../../lib/platformSettings'

export default function AdminSettings() {
  const [form, setForm] = useState<PlatformDetails | null>(null)
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [maintenance, setMaintenance] = useState<boolean | null>(null)
  const [savingMaintenance, setSavingMaintenance] = useState(false)

  useEffect(() => {
    let alive = true
    void fetchPlatformDetails().then(({ data, error }) => {
      if (!alive) return
      if (error || !data) setError(true)
      else setForm(data)
    })
    void fetchMaintenanceMode().then(value => { if (alive) setMaintenance(value) })
    return () => { alive = false }
  }, [])

  async function toggleMaintenance(enabled: boolean) {
    if (savingMaintenance) return
    setSavingMaintenance(true)
    try {
      const { error } = await setMaintenanceMode(enabled)
      if (error) throw error
      setMaintenance(enabled)
      toast.success(enabled ? 'تم تفعيل وضع الصيانة' : 'تم إيقاف وضع الصيانة')
    } catch {
      toast.error('تعذّر تغيير وضع الصيانة. حاول مرة أخرى')
    } finally {
      setSavingMaintenance(false)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form || saving) return
    setSaving(true)
    try {
      const { data, error } = await savePlatformDetails({
        site_name: form.site_name.trim(),
        site_description: form.site_description.trim(),
        support_email: form.support_email.trim(),
        support_whatsapp: form.support_whatsapp.trim().replace(/[+\s()-]/g, ''),
      })
      if (error || !data) throw error
      setForm(data)
      toast.success('تم حفظ إعدادات المنصة بنجاح')
    } catch {
      toast.error('تعذّر حفظ الإعدادات. راجع البيانات وحاول مرة أخرى')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <SectionToolbar title="إعدادات المنصة" subtitle="بيانات الدعم العامة ووضع الصيانة."
        action={<button className="primary-admin" form="platform-details" disabled={!form || saving}>{saving ? 'جاري الحفظ…' : 'حفظ التغييرات'}</button>} />
      <article className="admin-card settings-form">
        <header className="card-head"><div><h3>بيانات المنصة</h3><p>تظهر في صفحة التواصل وأسفل الموقع.</p></div></header>
        {error && <p role="alert">تعذّر تحميل الإعدادات. حدّث الصفحة للمحاولة مرة أخرى.</p>}
        {!form && !error && <p role="status">جاري تحميل الإعدادات…</p>}
        {form && (
          <form className="admin-form" id="platform-details" onSubmit={save}>
            <div className="form-grid">
              <label>اسم المنصة<input required maxLength={80} value={form.site_name} onChange={e => setForm({ ...form, site_name: e.target.value })} /></label>
              <label>البريد الإلكتروني<input type="email" required maxLength={254} value={form.support_email} onChange={e => setForm({ ...form, support_email: e.target.value })} dir="ltr" /></label>
              <label>رقم واتساب الدولي<input type="tel" required maxLength={18} value={form.support_whatsapp} onChange={e => setForm({ ...form, support_whatsapp: e.target.value })} dir="ltr" /></label>
            </div>
            <label>وصف مختصر<textarea required rows={4} maxLength={300} value={form.site_description} onChange={e => setForm({ ...form, site_description: e.target.value })} /></label>
          </form>
        )}
        <div className="setting-switches">
          <label>
            <span><b>وضع الصيانة</b><small>إيقاف الموقع مؤقتًا أمام الطلاب والزوار.</small></span>
            <span className="switch"><input type="checkbox" checked={maintenance === true} disabled={maintenance === null || savingMaintenance}
              onChange={e => void toggleMaintenance(e.target.checked)} /><i /></span>
          </label>
        </div>
      </article>
    </>
  )
}
