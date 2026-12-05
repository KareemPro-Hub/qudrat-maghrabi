import { ArrowLeft, Bell } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { EXAM_PLAN_PATH } from '../lib/examPlan'
import { supabase } from '../lib/supabase'
import '../styles/student-notifications.css'

type StudentNotice = { id: string; title: string; body: string; is_read: boolean; feature_key: string | null }

export default function StudentNotifications({ studentId }: { studentId: string }) {
  const [notices, setNotices] = useState<StudentNotice[] | null>(null)
  const [error, setError] = useState(false)
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const unread = notices?.some((notice) => !notice.is_read)

  useEffect(() => {
    let cancelled = false
    void supabase.from('notifications').select('id, title, body, is_read, feature_key')
      .eq('user_id', studentId).order('created_at', { ascending: false }).limit(12)
      .then(({ data, error: fetchError }) => {
        if (cancelled) return
        setError(Boolean(fetchError))
        setNotices(data ?? [])
      })
    return () => { cancelled = true }
  }, [studentId])

  useEffect(() => {
    if (!open) return
    const unreadIds = notices?.filter((notice) => !notice.is_read).map((notice) => notice.id)
    if (!unreadIds?.length) return
    void supabase.from('notifications').update({ is_read: true })
      .eq('user_id', studentId).in('id', unreadIds)
      .then(({ error: updateError }) => {
        if (updateError) return
        const readIds = new Set(unreadIds)
        setNotices((current) => current?.map((notice) => (
          readIds.has(notice.id) ? { ...notice, is_read: true } : notice
        )) ?? null)
      })
  }, [open, notices, studentId])

  useEffect(() => {
    if (!open) return
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div className="student-notifications" ref={container}>
      <button ref={trigger} className="notification-button" type="button" aria-label="الإشعارات"
        aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        <Bell aria-hidden="true" />
        {unread && <i aria-hidden="true" />}
      </button>
      <section id={panelId} className="student-notifications__panel" aria-label="الإشعارات" hidden={!open}>
        <h2>الإشعارات</h2>
        {error ? <p role="alert">تعذّر تحميل الإشعارات.</p> : !notices ? (
          <p role="status">جارٍ تحميل الإشعارات…</p>
        ) : notices.length === 0 ? <p>لا توجد إشعارات.</p> : (
          <ul>
            {notices.map((notice) => (
              <li key={notice.id}>
                <h3>{notice.title}</h3>
                <p>{notice.body}</p>
                {notice.feature_key === 'exam_plan_ready' && (
                  <Link to={EXAM_PLAN_PATH} onClick={() => setOpen(false)}>
                    افتح خطة اختبارك <ArrowLeft aria-hidden="true" />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
