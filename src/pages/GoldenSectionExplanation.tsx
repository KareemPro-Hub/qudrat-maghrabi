import { useEffect, useState } from 'react'
import { ArrowRight, Video } from 'lucide-react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { ExplanationVideoPlayer } from '../components/ExplanationVideo'
import { useAuth } from '../hooks/useAuth'
import { GOLDEN_SECTIONS_COURSE_ID, type GoldenSectionCatalogEntry } from '../lib/goldenSections'
import { supabase } from '../lib/supabase'

type PageState =
  | { status: 'ready'; section: GoldenSectionCatalogEntry | null; sessionToken: string }
  | { status: 'login' | 'error' }

export default function GoldenSectionExplanation() {
  const { sectionId } = useParams<{ sectionId: string }>()
  const { pathname } = useLocation()
  const { user, profile, loading } = useAuth()
  const studentId = user?.id
  const [state, setState] = useState<PageState | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!studentId || !sectionId) return
    let cancelled = false
    setState(null)

    async function loadSection() {
      try {
        const [{ data, error }, { data: { session } }] = await Promise.all([
          supabase.rpc('get_golden_section_catalog'), supabase.auth.getSession(),
        ])
        if (cancelled) return
        if (!session || session.user.id !== studentId) { setState({ status: 'login' }); return }
        if (error) throw error
        const section = (data as GoldenSectionCatalogEntry[] | null)?.find(entry => entry.id === sectionId) ?? null
        setState({ status: 'ready', section, sessionToken: session.access_token })
      } catch {
        if (!cancelled) setState({ status: 'error' })
      }
    }

    void loadSection()
    return () => { cancelled = true }
  }, [studentId, sectionId, attempt])

  if (!loading && (!user || state?.status === 'login')) {
    return <Navigate to={`/login?returnTo=${encodeURIComponent(pathname)}`} replace />
  }

  const section = state?.status === 'ready' ? state.section : null
  const pageTitle = section ? `شرح ${section.title}` : 'شرح القسم'
  const backPath = section ? `/dashboard?tab=tests&section=${encodeURIComponent(section.id)}` : '/dashboard?tab=tests'

  return (
    <section dir="rtl" className="min-h-screen bg-[#f7f3fc] px-4 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-6xl">
        <Link to={backPath} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-brand-purple shadow-sm hover:bg-purple-50">
          <ArrowRight size={18} aria-hidden="true" /> الرجوع للأقسام الذهبية
        </Link>
        <header className="my-4 flex items-center gap-3 rounded-2xl border border-purple-100 bg-white p-4 sm:gap-4 sm:p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-brand-purple sm:h-14 sm:w-14"><Video size={22} aria-hidden="true" /></span>
          <div>
            <p className="text-sm font-bold text-brand-purple">الأقسام الذهبية</p>
            <h1 className="mt-1 text-2xl font-black text-brand-navy sm:text-3xl">{pageTitle}</h1>
          </div>
        </header>

        {!state && <p role="status" className="rounded-2xl bg-white p-7 text-center font-bold text-brand-navy">جاري تحميل شرح القسم…</p>}
        {state?.status === 'error' && (
          <div role="alert" className="rounded-2xl bg-white p-7 text-center font-bold text-brand-navy">
            <p className="mb-3">تعذّر تحميل شرح القسم. حاول مرة أخرى.</p>
            <button type="button" className="btn-primary" onClick={() => setAttempt(value => value + 1)}>إعادة المحاولة</button>
          </div>
        )}
        {state?.status === 'ready' && (
          section && !section.can_access ? (
            <div className="rounded-2xl bg-white p-7 text-center font-bold text-brand-navy">
              <p className="mb-3">شرح هذا القسم متاح للمشتركين.</p>
              <Link to="/#qm-prices" className="btn-primary inline-flex">عرض الاشتراكات</Link>
            </div>
          ) : section?.section_video_id && user ? (
            <div className="overflow-hidden rounded-2xl bg-black shadow-lg sm:rounded-3xl">
              <ExplanationVideoPlayer key={section.section_video_id} videoId={section.section_video_id} courseId={GOLDEN_SECTIONS_COURSE_ID}
                sessionToken={state.sessionToken} watermark={(user.email || profile?.phone || user.id.slice(0, 8)).trim()} title={pageTitle} />
            </div>
          ) : (
            <p className="rounded-2xl bg-white p-7 text-center font-bold text-brand-navy">فيديو شرح القسم غير متاح حاليًا.</p>
          )
        )}
      </div>
    </section>
  )
}
