import { useEffect, useMemo, useState } from 'react'
import { FileText, Plus, Upload, Pencil, Trash2, ExternalLink, Lock, Unlock, ShieldCheck, AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAdminScope, subjectLabel } from '../../components/admin/AdminScopeContext'
import type { CourseSubject } from '../../types'
import {
  LESSON_FILES_BUCKET,
  MAX_LESSON_FILE_BYTES,
  assertLessonFileAvailable,
  lessonFileStoragePath,
} from '../../lib/lessonFileDelivery'
import { SectionToolbar, StatusBadge, TagBadge, Spinner, EmptyState, Modal } from '../../components/admin/lightKit'

interface LessonOption {
  id: string
  title: string
  course_id: string
  is_free_preview: boolean
  order_index: number
  courses?: { title: string; subject?: CourseSubject } | null
}

interface AdminFileRow {
  id: string
  lesson_id: string
  title: string
  file_url: string
  storage_path: string | null
  size_label: string | null
  order_index: number | null
  created_at?: string
  lessons?: LessonOption | null
}

const GENERAL_SUBSCRIBERS_MODE = '__general_subscribers__'

export default function AdminFiles() {
  const { scope, ownSubject, isPlatformOwner, isOwnerVerbalReadOnly, canMutateSubject } = useAdminScope()
  const isAllView = scope === 'all'
  const [files, setFiles] = useState<AdminFileRow[]>([])
  const [lessons, setLessons] = useState<LessonOption[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<AdminFileRow | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)

  const [form, setForm] = useState({
    id: '',
    title: '',
    lessonMode: GENERAL_SUBSCRIBERS_MODE,
    lesson_id: '',
    file_url: '',
    storage_path: '',
    size_label: '',
    order_index: 0,
  })

  // أول درس مدفوع لربط ملفات المكتبة العامة للمشتركين به بأمان وفق سياسات RLS الحالية
  const defaultPaidLesson = useMemo(
    () => lessons.find((l) => !l.is_free_preview) || lessons[0] || null,
    [lessons],
  )

  useEffect(() => {
    void fetchAll()
  }, [scope, ownSubject])

  async function fetchAll() {
    setLoading(true)
    const filesQuery = supabase
      .from('lesson_files')
      .select('id, lesson_id, title, file_url, storage_path, size_label, order_index, created_at, lessons!inner(id, title, course_id, is_free_preview, order_index, courses!inner(title, subject))')
      .order('order_index', { ascending: true })
      .order('created_at', { ascending: false })
    if (scope !== 'all') filesQuery.eq('lessons.courses.subject', scope)

    const lessonsQuery = supabase
      .from('lessons')
      .select('id, title, course_id, is_free_preview, order_index, courses!inner(title, subject)')
      .eq('is_published', true)
      .order('order_index', { ascending: true })
    if (!isPlatformOwner) lessonsQuery.eq('courses.subject', ownSubject)
    else if (scope !== 'all') lessonsQuery.eq('courses.subject', scope)

    const [{ data: fileRows, error: filesError }, { data: lessonRows }] = await Promise.all([
      filesQuery,
      lessonsQuery,
    ])

    if (filesError) toast.error('تعذّر تحميل قائمة الملفات')
    setFiles((fileRows as unknown as AdminFileRow[]) || [])
    setLessons((lessonRows as unknown as LessonOption[]) || [])
    setLoading(false)
  }

  function resolveTargetLessonId(mode: string, explicitLessonId: string): string {
    if (mode === GENERAL_SUBSCRIBERS_MODE) return defaultPaidLesson?.id || ''
    return explicitLessonId || defaultPaidLesson?.id || ''
  }

  function openAdd() {
    setEditing(null)
    setForm({
      id: '',
      title: '',
      lessonMode: GENERAL_SUBSCRIBERS_MODE,
      lesson_id: defaultPaidLesson?.id || '',
      file_url: '',
      storage_path: '',
      size_label: '',
      order_index: files.length + 1,
    })
    setShowModal(true)
  }

  function openEdit(row: AdminFileRow) {
    setEditing(row)
    const isDefaultPaid = defaultPaidLesson?.id === row.lesson_id
    setForm({
      id: row.id,
      title: row.title || '',
      lessonMode: isDefaultPaid ? GENERAL_SUBSCRIBERS_MODE : 'specific',
      lesson_id: row.lesson_id,
      file_url: row.file_url || '',
      storage_path: row.storage_path || '',
      size_label: row.size_label || '',
      order_index: row.order_index || 0,
    })
    setShowModal(true)
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > MAX_LESSON_FILE_BYTES) {
      toast.error('حجم الملف يجب ألا يتجاوز 50 ميجابايت')
      e.target.value = ''
      return
    }
    const targetLessonId = resolveTargetLessonId(form.lessonMode, form.lesson_id)
    if (!targetLessonId) {
      toast.error('يجب وجود درس منشور واحد على الأقل قبل رفع الملفات')
      e.target.value = ''
      return
    }

    setUploading(true)
    try {
      const storage = supabase.storage.from(LESSON_FILES_BUCKET)
      const path = lessonFileStoragePath(targetLessonId, file.name)
      const { error } = await storage.upload(path, file, {
        contentType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream'),
        upsert: false,
      })
      if (error) throw new Error('فشل رفع الملف. تحقق من اتصالك وصلاحية إدارة المحتوى ثم حاول مجددًا.')

      const { data, error: signError } = await storage.createSignedUrl(path, 60)
      if (signError || !data) throw new Error('تعذّر التحقق من تنزيل الملف. حاول مجددًا.')
      await assertLessonFileAvailable(data.signedUrl)

      const fileId = form.id || editing?.id || crypto.randomUUID()
      const sizeLabel = file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`
      const cleanDefaultTitle = file.name.replace(/\.[^.]+$/, '')

      setForm((prev) => ({
        ...prev,
        id: fileId,
        title: prev.title.trim() ? prev.title : cleanDefaultTitle,
        storage_path: path,
        file_url: `${window.location.origin}/lesson-files/${fileId}`,
        size_label: sizeLabel,
      }))
      toast.success('تم رفع الملف والتحقق من جاهزية تنزيله ✅')
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'فشل رفع الملف')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!form.title.trim()) return toast.error('اسم الملف مطلوب')
    if (!form.file_url.trim()) return toast.error('ارفع الملف أولًا قبل الحفظ')
    const targetLessonId = resolveTargetLessonId(form.lessonMode, form.lesson_id)
    if (!targetLessonId) return toast.error('اختر نطاق الملف أولًا')

    setSaving(true)
    try {
      const payload = {
        lesson_id: targetLessonId,
        title: form.title.trim(),
        file_url: form.file_url.trim(),
        storage_path: form.storage_path || null,
        size_label: form.size_label.trim() || null,
        order_index: Number(form.order_index) || 0,
      }

      if (editing) {
        const { error } = await supabase.from('lesson_files').update(payload).eq('id', editing.id)
        if (error) throw new Error('تعذّر تعديل الملف')
        // حذف الملف القديم من التخزين لو تم استبداله بملف جديد
        if (editing.storage_path && editing.storage_path !== payload.storage_path) {
          await supabase.storage.from(LESSON_FILES_BUCKET).remove([editing.storage_path])
        }
        toast.success('تم تحديث الملف ✅')
      } else {
        const id = form.id || crypto.randomUUID()
        const { error } = await supabase.from('lesson_files').insert({ id, ...payload })
        if (error) throw new Error('تعذّر حفظ الملف')
        toast.success('تمت إضافة الملف بنجاح ✅')
      }

      setShowModal(false)
      await fetchAll()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'حدث خطأ أثناء الحفظ')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(row: AdminFileRow) {
    if (!confirm(`حذف الملف «${row.title}» نهائيًا؟`)) return
    const { error } = await supabase.from('lesson_files').delete().eq('id', row.id)
    if (error) {
      toast.error('تعذّر حذف الملف')
      return
    }
    if (row.storage_path) {
      await supabase.storage.from(LESSON_FILES_BUCKET).remove([row.storage_path])
    }
    toast.success('تم حذف الملف')
    await fetchAll()
  }

  const selectedLesson = lessons.find((l) => l.id === resolveTargetLessonId(form.lessonMode, form.lesson_id))

  return (
    <div data-searchable>
      <SectionToolbar
        title={isOwnerVerbalReadOnly ? 'ملفات قسم اللفظي (مشاهدة)' : 'مكتبة ملفات الطلاب'}
        subtitle={isOwnerVerbalReadOnly ? 'استعراض ومعاينة الملفات المرفوعة في قسم اللفظي فقط.' : 'ارفع كتاب التأسيس وملفات الاختبارات والملخصات لتظهر للطلاب مباشرة في قسم «الملفات».'}
        action={!isOwnerVerbalReadOnly ? (
          <button type="button" className="primary-admin" onClick={openAdd}>
            <Plus size={18} />
            رفع ملف جديد
          </button>
        ) : undefined}
      />

      {loading ? (
        <Spinner />
      ) : files.length === 0 ? (
        <EmptyState
          text={isOwnerVerbalReadOnly ? 'لا توجد ملفات مرفوعة في قسم اللفظي بعد.' : 'لا توجد ملفات مرفوعة بعد — اضغط على «رفع ملف جديد» لإضافة كتاب التأسيس أو ملفات الاختبارات للطلاب.'}
          action={!isOwnerVerbalReadOnly ? (
            <button type="button" className="primary-admin" onClick={openAdd}>
              <Plus size={18} />
              رفع أول ملف
            </button>
          ) : undefined}
        />
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>الملف</th>
                <th>الصلاحية</th>
                <th>حالة التخزين</th>
                <th>الحجم</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {files.map((row) => {
                const isFree = Boolean(row.lessons?.is_free_preview)
                const isPrivateStorage = Boolean(row.storage_path)
                const downloadHref = isPrivateStorage ? `/lesson-files/${row.id}` : row.file_url
                return (
                  <tr key={row.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <FileText size={18} style={{ color: '#7833dc', flexShrink: 0 }} />
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 800, color: '#2b193d' }}>{row.title}</span>
                            {isAllView && <TagBadge variant={row.lessons?.courses?.subject === 'verbal' ? 'orange' : 'purple'}>{subjectLabel(row.lessons?.courses?.subject)}</TagBadge>}
                          </div>
                          {row.lessons?.title && (
                            <div style={{ fontSize: 12, color: '#8a7d91', marginTop: 2 }}>
                              {row.lessons.courses?.title ? `${row.lessons.courses.title} · ` : ''}
                              {row.lessons.title}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>
                      {isFree ? (
                        <StatusBadge variant="warning">
                          <Unlock size={13} style={{ marginLeft: 4 }} />
                          معاينة مجانية
                        </StatusBadge>
                      ) : (
                        <StatusBadge variant="success">
                          <Lock size={13} style={{ marginLeft: 4 }} />
                          للمشتركين فقط
                        </StatusBadge>
                      )}
                    </td>
                    <td>
                      {isPrivateStorage ? (
                        <TagBadge variant="purple">
                          <ShieldCheck size={13} style={{ marginLeft: 4 }} />
                          تخزين خاص آمن
                        </TagBadge>
                      ) : (
                        <StatusBadge variant="danger">
                          <AlertTriangle size={13} style={{ marginLeft: 4 }} />
                          رابط قديم (يُفضّل إعادة الرفع)
                        </StatusBadge>
                      )}
                    </td>
                    <td>{row.size_label || '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <a
                          href={downloadHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ghost-button"
                          title="فتح / تجربة التحميل"
                          style={{ padding: '6px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <ExternalLink size={15} />
                          فتح
                        </a>
                        {canMutateSubject(row.lessons?.courses?.subject) && (
                          <>
                            <button
                              type="button"
                              className="ghost-button"
                              onClick={() => openEdit(row)}
                              title="تعديل أو استبدال الملف"
                              style={{ padding: '6px 10px' }}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="ghost-button"
                              onClick={() => handleDelete(row)}
                              title="حذف الملف"
                              style={{ padding: '6px 10px', color: '#dc2626' }}
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <Modal
          title={editing ? 'تعديل أو استبدال الملف' : 'رفع ملف جديد للطلاب'}
          onClose={() => !saving && !uploading && setShowModal(false)}
        >
          <form onSubmit={handleSave} style={{ display: 'grid', gap: 14 }}>
            <label style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>اسم الملف الظاهر للطالب *</span>
              <input
                type="text"
                className="admin-input"
                placeholder="مثال: كتاب التأسيس 2027 أو ملف اختبارات القسم الأول"
                value={form.title}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                required
              />
            </label>

            <label style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>صلاحية الوصول</span>
              <select
                className="admin-input"
                value={form.lessonMode}
                onChange={(e) => setForm((prev) => ({ ...prev, lessonMode: e.target.value }))}
              >
                <option value={GENERAL_SUBSCRIBERS_MODE}>ملفات عامة للمشتركين فقط (موصى به)</option>
                <option value="specific">ربط بدرس محدد</option>
              </select>
            </label>

            {form.lessonMode === 'specific' && (
              <label style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>اختر الدرس</span>
                <select
                  className="admin-input"
                  value={form.lesson_id}
                  onChange={(e) => setForm((prev) => ({ ...prev, lesson_id: e.target.value }))}
                >
                  {lessons.map((lesson) => (
                    <option key={lesson.id} value={lesson.id}>
                      {lesson.title} {lesson.is_free_preview ? '(معاينة مجانية)' : '(للمشتركين)'}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {selectedLesson?.is_free_preview && (
              <p style={{ margin: 0, fontSize: 13, color: '#b45309', background: '#fffbeb', padding: '10px 12px', borderRadius: 10 }}>
                تنبيه: الدرس المختار ضمن المعاينة المجانية، لذا سيكون هذا الملف متاحًا لغير المشتركين أيضًا.
              </p>
            )}

            <div style={{ display: 'grid', gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>ملف التحميل (PDF أو مستند — حتى 50 ميجابايت) *</span>
              <label
                className="ghost-button"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '14px 16px',
                  borderStyle: 'dashed',
                  cursor: uploading ? 'wait' : 'pointer',
                }}
              >
                <Upload size={18} />
                <span>{uploading ? 'جاري رفع الملف والتحقق منه…' : form.storage_path ? 'استبدال الملف المرفوع' : 'اختر ملفًا لرفعه بأمان'}</span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.zip"
                  onChange={handleUpload}
                  disabled={uploading}
                  style={{ display: 'none' }}
                />
              </label>
              {form.storage_path && (
                <small style={{ color: '#15803d', fontWeight: 700 }}>
                  ✓ تم رفع الملف على التخزين الخاص الآمن ({form.size_label || 'جاهز'})
                </small>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>الترتيب</span>
                <input
                  type="number"
                  className="admin-input"
                  value={form.order_index}
                  onChange={(e) => setForm((prev) => ({ ...prev, order_index: Number(e.target.value) }))}
                />
              </label>
              <label style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>الحجم (اختياري)</span>
                <input
                  type="text"
                  className="admin-input"
                  placeholder="مثال: 12.4 MB"
                  value={form.size_label}
                  onChange={(e) => setForm((prev) => ({ ...prev, size_label: e.target.value }))}
                />
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <button type="button" className="ghost-button" onClick={() => setShowModal(false)} disabled={saving || uploading}>
                إلغاء
              </button>
              <button type="submit" className="primary-admin" disabled={saving || uploading || !form.file_url}>
                {saving ? 'جاري الحفظ…' : editing ? 'حفظ التعديلات' : 'حفظ الملف'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
