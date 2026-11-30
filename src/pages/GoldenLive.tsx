import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Video } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { GOLDEN_LIVE_PATH, formatGoldenSessionTime, isZoomJoinUrl, type GoldenLiveSession } from '../lib/goldenSections'

const returnQuery = `?returnTo=${encodeURIComponent(GOLDEN_LIVE_PATH)}`

function LiveRegistration({ studentId }: { studentId: string }) {
  const [registered, setRegistered] = useState<boolean | null>(null)
  const [sessions, setSessions] = useState<GoldenLiveSession[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setError('')
    const registration = await supabase.from('golden_live_registrations').select('student_id').eq('student_id', studentId).maybeSingle()
    if (registration.error) {
      setError('تعذّر تحميل حالة التسجيل.')
      return
    }
    setRegistered(Boolean(registration.data))
    if (!registration.data) return
    const schedule = await supabase.from('golden_live_sessions')
      .select('id, title, starts_at, ends_at, zoom_url, is_published')
      .eq('is_published', true).order('starts_at').order('id')
    if (schedule.error) setError('تعذّر تحميل مواعيد الحصص.')
    else setSessions(schedule.data ?? [])
  }, [studentId])

  useEffect(() => { void load() }, [load])

  async function register() {
    if (saving) return
    setSaving(true)
    setError('')
    const { error: insertError } = await supabase.from('golden_live_registrations').insert({ student_id: studentId })
    if (insertError && insertError.code !== '23505') setError('تعذّر التسجيل. تقدر تحاول مرة ثانية.')
    else await load()
    setSaving(false)
  }

  if (registered === null && !error) return <p role="status">جاري تحميل حالة التسجيل…</p>
  return (
    <>
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button type="button" className="secondary-button" onClick={() => void load()}>إعادة التحميل</button>
        </div>
      )}
      {registered === false && (
        <button type="button" className="primary-study-button compact" disabled={saving} onClick={register}>
          {saving ? 'جاري التسجيل…' : 'سجّل في الدورة مجانًا'}
        </button>
      )}
      {registered && (
        <>
          <p role="status">تم تسجيلك في الدورة.</p>
          <h2>مواعيد الحصص</h2>
          {!error && sessions.length === 0 && <p>سيظهر موعد الحصة هنا عند نشره.</p>}
          <div className="quiz-catalog-grid">
            {sessions.map((session) => (
              <article className="quiz-catalog-card" key={session.id}>
                <h3>{session.title}</h3>
                <p><CalendarDays size={16} aria-hidden="true" /> <time dateTime={session.starts_at}>{formatGoldenSessionTime(session.starts_at)}</time> · بتوقيت السعودية</p>
                {isZoomJoinUrl(session.zoom_url) && (
                  <a className="primary-study-button compact" href={session.zoom_url} target="_blank" rel="noreferrer">انضم للحصة على زوم</a>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </>
  )
}

export default function GoldenLive() {
  const { user, profile, loading } = useAuth()
  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-12 md:py-16" dir="rtl">
      <section className="quiz-catalog-card p-6 md:p-10">
        <div className="simple-view-head">
          <div>
            <p className="mb-3 text-sm font-bold">حصص مباشرة مجانية</p>
            <h1 className="text-3xl font-black md:text-4xl">دورة الأقسام الذهبية</h1>
          </div>
          <span className="simple-view-icon"><Video size={22} aria-hidden="true" /></span>
        </div>
        <p className="my-5">سجّل مجانًا، وتابع مواعيد الحصص وانضم إليها على زوم من هذه الصفحة.</p>
        {loading ? <p role="status">جاري التحميل…</p> : !user ? (
          <div className="quiz-catalog-actions">
            <Link to={`/register${returnQuery}`} className="primary-study-button compact">إنشاء حساب</Link>
            <Link to={`/login${returnQuery}`} className="secondary-button">تسجيل الدخول</Link>
          </div>
        ) : profile?.role === 'student' ? (
          <LiveRegistration key={user.id} studentId={user.id} />
        ) : <p>التسجيل في الدورة متاح بحساب طالب نشط.</p>}
      </section>
    </main>
  )
}
