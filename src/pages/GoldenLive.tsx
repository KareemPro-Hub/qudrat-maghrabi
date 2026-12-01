import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, CircleCheck, LockKeyhole, Video } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { GOLDEN_LIVE_PATH, formatGoldenSessionTime, isZoomJoinUrl, type GoldenLiveSession } from '../lib/goldenSections'
import '../styles/golden-live.css'

const returnQuery = `?returnTo=${encodeURIComponent(GOLDEN_LIVE_PATH)}`

function GoldenLiveHero({ children }: { children: ReactNode }) {
  return (
    <section className="golden-live-hero" aria-labelledby="golden-live-title">
      <div className="golden-live-copy">
        <img className="golden-live-logo" src="/home/brand/logo.png" width={64} height={52} alt="قدرات المغربي" />
        <h1 id="golden-live-title">دورة الأقسام الذهبية</h1>
        <p>تدرّب على القسم الكمي في حصص مباشرة مجانية على زوم. سجّل بحسابك وتابع مواعيد الحصص من هنا.</p>
        <div className="golden-live-actions">{children}</div>
      </div>
      <img
        className="golden-live-cover"
        src="/courses/golden-live-cover.webp"
        width={1670}
        height={942}
        alt="غلاف دورة الأقسام الذهبية المجانية على زوم"
        fetchPriority="high"
      />
    </section>
  )
}

function GoldenLiveSchedule({ sessions }: { sessions: GoldenLiveSession[] | null }) {
  return (
    <section className="golden-live-schedule" aria-labelledby="golden-live-schedule-title">
      <h2 id="golden-live-schedule-title"><CalendarDays size={22} aria-hidden="true" /> مواعيد الحصص</h2>
      {sessions === null ? <p role="status">جاري تحميل المواعيد…</p> : sessions.length === 0 ? (
        <p>سيظهر موعد الحصة هنا عند نشره.</p>
      ) : (
        <div className="golden-live-sessions">
          {sessions.map((session) => (
            <article className="golden-live-session" key={session.id}>
              <div>
                <h3>{session.title}</h3>
                <p><time dateTime={session.starts_at}>{formatGoldenSessionTime(session.starts_at)}</time> · بتوقيت السعودية</p>
              </div>
              {isZoomJoinUrl(session.zoom_url) ? (
                <a className="golden-live-button golden-live-join" href={session.zoom_url} target="_blank" rel="noreferrer">
                  <Video size={19} aria-hidden="true" /> انضم للحصة على زوم
                </a>
              ) : <p>رابط زوم سيظهر بعد إضافته.</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

function ScheduleNotice() {
  return (
    <div className="golden-live-schedule golden-live-notice">
      <LockKeyhole size={22} aria-hidden="true" />
      <div><strong>مواعيد الحصص وروابط الانضمام</strong><p>تظهر لك بعد التسجيل المجاني في الدورة.</p></div>
    </div>
  )
}

function LiveRegistration({ studentId }: { studentId: string }) {
  const [registered, setRegistered] = useState<boolean | null>(null)
  const [sessions, setSessions] = useState<GoldenLiveSession[] | null>(null)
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
    if (!registration.data) {
      setSessions(null)
      return
    }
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

  return (
    <>
      <GoldenLiveHero>
        {registered === null && !error && <p role="status">جاري تحميل حالة التسجيل…</p>}
        {registered === false && (
          <button type="button" className="golden-live-button golden-live-primary" disabled={saving} onClick={register}>
            {saving ? 'جاري التسجيل…' : 'سجّل في الدورة مجانًا'}
          </button>
        )}
        {registered && <span className="golden-live-registered" role="status"><CircleCheck size={19} aria-hidden="true" /> تم تسجيلك في الدورة.</span>}
        {error && (
          <div className="golden-live-error" role="alert">
            <p>{error}</p>
            {registered !== false && <button type="button" className="golden-live-button golden-live-secondary" onClick={() => void load()}>إعادة التحميل</button>}
          </div>
        )}
      </GoldenLiveHero>
      {registered && (!error || sessions !== null) && <GoldenLiveSchedule sessions={sessions} />}
      {registered === false && <ScheduleNotice />}
    </>
  )
}

export default function GoldenLive() {
  const { user, profile, loading } = useAuth()
  return (
    <main className="golden-live-page" dir="rtl">
      {loading ? (
        <GoldenLiveHero><p role="status">جاري التحميل…</p></GoldenLiveHero>
      ) : user && profile?.role === 'student' ? (
        <LiveRegistration key={user.id} studentId={user.id} />
      ) : (
        <>
          <GoldenLiveHero>
            {user ? <p>التسجيل في الدورة متاح بحساب طالب نشط.</p> : (
              <>
                <Link to={`/register${returnQuery}`} className="golden-live-button golden-live-primary">إنشاء حساب</Link>
                <Link to={`/login${returnQuery}`} className="golden-live-button golden-live-secondary">تسجيل الدخول</Link>
              </>
            )}
          </GoldenLiveHero>
          {!user && <ScheduleNotice />}
        </>
      )}
    </main>
  )
}
