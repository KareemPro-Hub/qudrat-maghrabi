import { useEffect, useState, useRef } from 'react'
import { useParams, Navigate, Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Lock, BookOpen } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { EXAM_PLAN_PATH } from '../lib/examPlan'
import { isBunnyPlayerOrigin, useBunnyPlayback, warmBunnyPlayerConnection } from '../hooks/useBunnyPlayback'
import { measuresFirstLesson, trackFirstLesson } from '../lib/analytics'
import { useAnalyticsConsent } from '../components/AnalyticsTracking'
import { groupQuizzesByLesson, type LessonQuiz } from '../lib/lessonQuizzes'

function BunnyPlayer({ videoId, courseId, sessionToken, watermark, studentId, onEnded }: { videoId: string, courseId: string, sessionToken: string, watermark: string, studentId?: string, onEnded?: () => void }) {
  const { frameRef, error, loading, src, retry } = useBunnyPlayback(videoId, courseId, sessionToken)
  const analyticsConsent = useAnalyticsConsent()
  // العلامة المائية بتتنقّل بين أربع زوايا كل 12 ثانية عشان ما تتقصّش من الصورة.
  const [wmSpot, setWmSpot] = useState(0)

  // مشغّل Bunny بيبعت رسائل playerjs عبر postMessage. بنسمع لحدث "ended" بس
  // عشان ننتقل للجزء التالي تلقائيًا — من غير ما نلمس أي شيء آخر في المشغّل.
  useEffect(() => {
    if (!onEnded || !src) return
    const frame = frameRef.current
    if (!frame) return
    function handleMessage(event: MessageEvent) {
      if (event.source !== frame?.contentWindow || !isBunnyPlayerOrigin(event.origin)) return
      try {
        const payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
        if (payload?.event === 'ended') onEnded?.()
        if (payload?.event === 'ready') {
          frame?.contentWindow?.postMessage(
            JSON.stringify({ context: 'player.js', method: 'addEventListener', value: 'ended' }),
            event.origin,
          )
        }
      } catch {
        // رسائل غير متوقعة من المشغّل تُتجاهل.
      }
    }
    window.addEventListener('message', handleMessage)
    // بعض النسخ بتكون جاهزة قبل ما نسمع، فبنطلب الاشتراك مرة كمان.
    const kick = setTimeout(() => {
      frame.contentWindow?.postMessage(
        JSON.stringify({ context: 'player.js', method: 'addEventListener', value: 'ended' }),
        '*',
      )
    }, 1500)
    return () => {
      window.removeEventListener('message', handleMessage)
      clearTimeout(kick)
    }
  }, [src, onEnded, frameRef])

  useEffect(() => {
    const frame = frameRef.current
    if (!src || !frame || !studentId || analyticsConsent !== 'granted' || !measuresFirstLesson(studentId)) return
    const viewerId = studentId
    const origin = new URL(src).origin
    function listen(method: 'addEventListener' | 'removeEventListener', target: string) {
      frame?.contentWindow?.postMessage(JSON.stringify({ context: 'player.js', method, value: 'timeupdate' }), target)
    }
    function onTimeUpdate(event: MessageEvent) {
      if (event.source !== frame?.contentWindow || !isBunnyPlayerOrigin(event.origin)) return
      try {
        const message = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
        if (message?.event === 'ready') listen('addEventListener', event.origin)
        if (message?.event !== 'timeupdate' || typeof message.value?.seconds !== 'number' || message.value.seconds <= 0) return
        trackFirstLesson(viewerId)
        window.removeEventListener('message', onTimeUpdate)
        clearTimeout(kick)
        listen('removeEventListener', event.origin)
      } catch { /* Ignore messages unrelated to playback. */ }
    }
    window.addEventListener('message', onTimeUpdate)
    const kick = setTimeout(() => listen('addEventListener', origin), 1500)
    return () => {
      window.removeEventListener('message', onTimeUpdate)
      clearTimeout(kick)
      listen('removeEventListener', origin)
    }
  }, [src, frameRef, studentId, analyticsConsent])

  useEffect(() => {
    if (!watermark) return
    const timer = setInterval(() => setWmSpot((spot) => (spot + 1) % 4), 12000)
    return () => clearInterval(timer)
  }, [watermark])

  return (
    <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
      {loading && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', border: '4px solid #d33dab', borderTopColor: 'transparent', animation: 'lessonSpin .8s linear infinite' }} />
        </div>
      )}
      {error && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#fff', gap: 10 }}>
          <p style={{ color: '#ff8a75', fontWeight: 700 }}>{error}</p>
          <button className="btn-primary" type="button" onClick={retry}>إعادة المحاولة</button>
        </div>
      )}
      {src && !error && (
        <iframe
          ref={frameRef}
          title="فيديو الدرس"
          src={src}
          style={{ border: 0, position: 'absolute', top: 0, left: 0, height: '100%', width: '100%' }}
          allow="accelerometer;gyroscope;autoplay;encrypted-media;picture-in-picture;fullscreen;"
          allowFullScreen
        />
      )}
      {src && !error && watermark && (
        <span
          aria-hidden
          style={{
            position: 'absolute',
            ...WM_SPOTS[wmSpot],
            pointerEvents: 'none',
            userSelect: 'none',
            color: 'rgba(255,255,255,.42)',
            fontSize: 12,
            fontWeight: 700,
            textShadow: '0 1px 3px rgba(0,0,0,.85)',
            whiteSpace: 'nowrap',
            transition: 'top .8s ease, left .8s ease',
            zIndex: 5,
          }}
        >
          {watermark}
        </span>
      )}
    </div>
  )
}

const WM_SPOTS = [
  { top: '8%', left: '6%' },
  { top: '8%', left: '58%' },
  { top: '78%', left: '58%' },
  { top: '78%', left: '6%' },
] as const

function fmtCount(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

function firstUnwatchedPartIndex(parts: { id: string }[] | undefined, progress: Record<string, boolean>) {
  return Math.max(0, parts?.findIndex(({ id }) => !progress[id]) ?? 0)
}

export default function Learn() {
  const { courseId, chapterId, lessonId } = useParams<{ courseId: string; chapterId?: string; lessonId?: string }>()
  const [searchParams] = useSearchParams()
  const requestedLessonId = lessonId || searchParams.get('lesson')
  const opensTraining = searchParams.get('tab') === 'training'
  const fromExamPlan = useLocation().state?.fromExamPlan === true
  const { user, profile, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [sessionToken, setSessionToken] = useState<string>('')
  const [course, setCourse] = useState<any>(null)
  const [chapter, setChapter] = useState<any>(null)
  const [lessons, setLessons] = useState<any[]>([])
  const [progress, setProgress] = useState<Record<string, boolean>>({})
  // أجزاء فيديو كل درس، وأي جزء أنهاه الطالب، والجزء المعروض حاليًا.
  const [lessonParts, setLessonParts] = useState<Record<string, any[]>>({})
  const [partProgress, setPartProgress] = useState<Record<string, boolean>>({})
  const [activePartIndex, setActivePartIndex] = useState(0)
  const [currentLesson, setCurrentLesson] = useState<any>(null)
  const [enrolled, setEnrolled] = useState(false)
  const [loading, setLoading] = useState(true)
  const [quizzesByLesson, setQuizzesByLesson] = useState<Record<string, LessonQuiz[]>>({})
  const [passedQuizIds, setPassedQuizIds] = useState<Set<string>>(new Set())
  const [lessonFiles, setLessonFiles] = useState<any[]>([])
  const [questionCount, setQuestionCount] = useState(0)
  const [activeTab, setActiveTab] = useState<'summary' | 'files' | 'training'>('summary')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [toast, setToast] = useState<{ show: boolean; title: string; text: string }>({ show: false, title: '', text: '' })
  const toastTimer = useRef<any>(null)
  const contentSurfaceRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!authLoading && user && courseId) {
      warmBunnyPlayerConnection()
      fetchData()
      supabase.auth.getSession().then(({ data: { session } }) => {
        setSessionToken(session?.access_token || '')
      })
    }
  }, [user, authLoading, courseId, chapterId, requestedLessonId])

  async function fetchData() {
    // استعلامين: الأول بيرجع الدروس المتاحة للطالب ببياناتها الكاملة (فيها
    // video_id للتشغيل)، والتاني مخطط الدروس العام اللي بيرجع كل دروس الكورس
    // لأي طالب من غير بيانات تشغيل — عشان القائمة تبان كاملة والدرس غير
    // المتاح يظهر عليه قفل بدل ما يختفي.
    let lessonsQuery = supabase.from('lessons').select('*').eq('course_id', courseId).order('order_index')
    lessonsQuery = chapterId ? lessonsQuery.eq('chapter_id', chapterId) : lessonsQuery
    let outlineQuery = supabase.from('lesson_public_outline').select('*').eq('course_id', courseId).order('order_index')
    outlineQuery = chapterId ? outlineQuery.eq('chapter_id', chapterId) : outlineQuery
    let partsQuery = supabase.from('lesson_videos').select('*, lessons!inner(course_id, chapter_id)')
      .eq('lessons.course_id', courseId).order('order_index')
    if (chapterId) partsQuery = partsQuery.eq('lessons.chapter_id', chapterId)
    const [{ data: c }, { data: ch }, { data: playable }, { data: outline }, { data: e }, { data: p }, { data: q }, { data: qr },
      { data: parts }, { data: partProgress }] = await Promise.all([
      supabase.from('courses').select('*').eq('id', courseId).single(),
      chapterId ? supabase.from('chapters').select('*').eq('id', chapterId).single() : Promise.resolve({ data: null }),
      lessonsQuery,
      outlineQuery,
      supabase.rpc('has_active_course_access', { p_student_id: user!.id, p_course_id: courseId! }),
      supabase.from('lesson_progress').select('lesson_id, completed').eq('student_id', user!.id),
      supabase.from('quizzes').select('id, lesson_id, title, time_limit_minutes').eq('course_id', courseId!).not('lesson_id', 'is', null).eq('is_published', true).order('created_at'),
      supabase.from('quiz_results').select('quiz_id').eq('student_id', user!.id).eq('passed', true),
      partsQuery,
      supabase.from('lesson_video_progress').select('lesson_video_id, completed').eq('student_id', user!.id),
    ])
    // أجزاء الفيديو: الدرس الطويل يتقسّم لأجزاء متتابعة. الدرس اللي مالوش
    // أجزاء بيفضل شغّال بـ video_id زي ما هو.
    const lessonIds = new Set((playable || []).map((lesson: any) => lesson.id))
    const partsByLesson: Record<string, any[]> = {}
    ;(parts || []).forEach((part: any) => {
      if (!lessonIds.has(part.lesson_id)) return
      if (!partsByLesson[part.lesson_id]) partsByLesson[part.lesson_id] = []
      partsByLesson[part.lesson_id].push(part)
    })
    setLessonParts(partsByLesson)
    const donePartIds: Record<string, boolean> = {}
    ;(partProgress || []).forEach((row: any) => { donePartIds[row.lesson_video_id] = row.completed })
    setPartProgress(donePartIds)
    // دمج الاتنين: الدرس المتاح بياخد بياناته الكاملة، وغير المتاح بيفضل
    // بعنوانه ومدته بس (من غير video_id) فيتقفل في الواجهة.
    const playableById: Record<string, any> = {}
    ;(playable || []).forEach((lesson: any) => { playableById[lesson.id] = lesson })
    const l = (outline && outline.length > 0)
      ? outline.map((lesson: any) => ({ ...lesson, ...(playableById[lesson.id] || {}) }))
      : (playable || [])

    setCourse(c)
    setChapter(ch)
    setLessons(l)
    // الكورس المجاني بالكامل (سعر 0) يعامل معاملة المشترك
    setEnrolled(e === true)

    const progressMap: Record<string, boolean> = {}
    p?.forEach((item: any) => { progressMap[item.lesson_id] = item.completed })
    setProgress(progressMap)

    setQuizzesByLesson(groupQuizzesByLesson(q || []))

    const passed = new Set<string>(qr?.map((r: any) => r.quiz_id) || [])
    setPassedQuizIds(passed)

    // الاشتراك بيتم على "الباقة" (كورس أب) والدروس الحقيقية منشورة تحت الكورسات
    // الفرعية. الطالب بعد الدفع كان بيتوجّه لصفحة الباقة الفاضية ويشوف
    // "لا توجد دروس في هذا الكورس بعد" من غير أي زرار يكمّل بيه، فبنحوّله
    // تلقائيًا لأول كورس فرعي فيه محتوى.
    if ((!l || l.length === 0) && !chapterId) {
      const { data: children } = await supabase
        .from('courses').select('id').eq('parent_course_id', courseId)
        .eq('is_published', true).order('order_index').limit(1)
      const child = (children || [])[0]
      if (child) {
        const { data: childChapters } = await supabase
          .from('chapters').select('id').eq('course_id', child.id).limit(1)
        navigate(childChapters && childChapters.length > 0
          ? `/learn/${child.id}/chapters`
          : `/learn/${child.id}`, { replace: true })
        return
      }
    }

    if (l.length > 0) {
      // القفل الوحيد على الدروس هو الاشتراك؛ الواجب مابيقفلش الدرس اللي بعده.
      const isEnrolled = e === true
      const blockedAt = (index: number) => {
        // الدرس غير المجاني مقفول على غير المشترك، فما نفتحوش تلقائيًا
        return !isEnrolled && !l[index]?.is_free_preview
      }

      // الدرس المختار من شبكة دروس الباب له الأولوية، وإلا نفتح أول درس غير مكتمل
      // ومش مقفول، وإلا آخر درس متاح — عشان ما نرميهوش على درس مقفول.
      const requestedIdx = requestedLessonId ? l.findIndex((lesson: any) => lesson.id === requestedLessonId) : -1
      let idx = -1
      if (requestedIdx >= 0) idx = requestedIdx
      if (idx < 0) idx = l.findIndex((lesson: any, i: number) => !progressMap[lesson.id] && !blockedAt(i))
      if (idx < 0) {
        idx = 0
        for (let i = 0; i < l.length; i++) if (!blockedAt(i)) idx = i
      }
      setActivePartIndex(firstUnwatchedPartIndex(partsByLesson[l[idx].id], donePartIds))
      setCurrentLesson(l[idx])
    }
    setLoading(false)
  }

  useEffect(() => {
    if (!currentLesson) return
    supabase.from('lesson_files').select('*').eq('lesson_id', currentLesson.id).order('order_index')
      .then(({ data }) => setLessonFiles(data || []))
  }, [currentLesson?.id])

  useEffect(() => {
    setActiveTab(opensTraining && currentLesson?.id === requestedLessonId ? 'training' : 'summary')
  }, [currentLesson?.id, opensTraining, requestedLessonId])

  useEffect(() => {
    const linked = currentLesson ? quizzesByLesson[currentLesson.id] : undefined
    setQuestionCount(0)
    if (linked?.length !== 1) return
    const [quiz] = linked
    let active = true
    supabase.rpc('get_quiz_questions_for_student', { p_quiz_id: quiz.id })
      .then(({ data }) => { if (active) setQuestionCount(data?.length || 0) })
    return () => { active = false }
  }, [currentLesson?.id, quizzesByLesson])

  /// إنهاء جزء: يُسجَّل، ثم يبدأ الجزء التالي تلقائيًا. آخر جزء ⇒ الدرس مكتمل.
  async function completePart(part: any, parts: any[], index: number) {
    if (!partProgress[part.id]) {
      await supabase.from('lesson_video_progress').upsert({
        student_id: user!.id,
        lesson_video_id: part.id,
        watch_percentage: 100,
        completed: true,
        last_watched_at: new Date().toISOString(),
      }, { onConflict: 'student_id,lesson_video_id' })
      setPartProgress(prev => ({ ...prev, [part.id]: true }))
    }
    if (index < parts.length - 1) {
      setActivePartIndex(index + 1)
    } else if (currentLesson && !progress[currentLesson.id]) {
      void markComplete(currentLesson.id)
    }
  }

  async function markComplete(lessonId: string) {
    const { data: existing } = await supabase
      .from('lesson_progress')
      .select('id')
      .eq('student_id', user!.id)
      .eq('lesson_id', lessonId)
      .single()

    if (existing) {
      await supabase.from('lesson_progress')
        .update({ completed: true, last_watched_at: new Date().toISOString() })
        .eq('id', existing.id)
    } else {
      await supabase.from('lesson_progress')
        .insert({ student_id: user!.id, lesson_id: lessonId, completed: true, watch_percentage: 100 })
    }
    setProgress(prev => ({ ...prev, [lessonId]: true }))
    showToast('قربت 🎓', 'لم يتبقَّ الكثير. تخيّل شعورك يوم النتيجة.')
    void notifyCourseCompletion()
  }

  // تسجيل الإتمام نفسه يتم في قاعدة البيانات؛ هنا فقط نطلب إرسال إيميل الطالب وولي أمره
  // إذا كان الكورس قد اكتمل فعلًا. أي فشل هنا لا يؤثر على تقدّم الطالب.
  async function notifyCourseCompletion() {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token || !courseId) return
      await fetch('/api/notify-course-completion', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ courseId }),
      })
    } catch {
      // تجاهل: الإشعار داخل المنصة مسجّل بالفعل
    }
  }

  function showToast(title: string, text: string) {
    setToast({ show: true, title, text })
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(t => ({ ...t, show: false })), 3000)
  }

  function goToTab(tab: 'summary' | 'files' | 'training') {
    setActiveTab(tab)
    contentSurfaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function startTraining() {
    goToTab('training')
    if (!hasMultipleQuizzes) {
      showToast('التدريب جاهز', questionCount > 0 ? `${questionCount} أسئلة متدرجة — ابدأ عندما تكون مستعدًا.` : 'لا يوجد تدريب لهذا الدرس بعد.')
    }
  }

  // كانت بتعدّ كل دروس الطالب في المنصة كلها مقابل دروس الباب الحالي بس،
  // فالنسبة كانت ممكن تعدّي 100% أول ما يتضاف أي درس في باب تاني.
  const completedCount = lessons.filter((l: any) => progress[l.id]).length
  const progressPct = lessons.length > 0 ? Math.round((completedCount / lessons.length) * 100) : 0
  const currentQuizzes = currentLesson ? quizzesByLesson[currentLesson.id] || [] : []
  const hasMultipleQuizzes = currentQuizzes.length > 1
  const [currentQuiz] = currentQuizzes
  const quizPassed = currentQuiz ? passedQuizIds.has(currentQuiz.id) : false
  const trainingCount = fmtCount(currentQuizzes.length, 'اختبار', 'اختبارات')
  const isCurrentCompleted = currentLesson ? !!progress[currentLesson.id] : false
  const summaryPoints = (currentLesson?.description || '').split('\n').map((s: string) => s.trim()).filter(Boolean)
  const initial = (profile?.full_name || 'ط').charAt(0)
  // بريد الطالب (أو رقمه) فوق الفيديو: مايمنعش التصوير، بس يخلّي أي تسريب معروف مصدره.
  const watermarkLabel = (user?.email || profile?.email || profile?.phone || '').trim()

  // لازم يتحقق من تسجيل الدخول قبل شاشة التحميل: الزائر غير المسجّل مكانش بيوصل
  // للسطر ده أصلاً فكان بيفضل على شاشة تحميل بلا نهاية بدل ما يتحوّل لصفحة الدخول.
  if (!authLoading && !user) return <Navigate to="/login" />
  if (authLoading || loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-12 h-12 rounded-full border-4 border-brand-pink border-t-transparent animate-spin" />
    </div>
  )
  // درس مجاني (is_free_preview) لازم يفضل متاح حتى لغير المشترك — الفحص ده كان بيقفل
  // الصفحة كلها على مستوى الكورس فقط، بدون استثناء للدروس المجانية، وده كان بيمنع
  // مشاهدة أي درس مجاني لأي طالب مش مشترك.
  const currentLessonIsFree = !!currentLesson?.is_free_preview
  const currentParts = currentLesson ? (lessonParts[currentLesson.id] || []) : []
  if (!enrolled && !currentLessonIsFree && course) return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="text-center max-w-sm">
        <Lock size={48} className="mx-auto text-gray-300 mb-4" />
        <h2 className="text-2xl font-black text-brand-navy mb-2">غير مشترك في هذا الكورس</h2>
        <p className="text-gray-500 mb-6">اشترك الآن للوصول لجميع الدروس والاختبارات</p>
        <Link to={`/courses/${courseId}`} className="btn-primary inline-block py-3 px-8">
          اشترك الآن ←
        </Link>
      </div>
    </div>
  )
  if (!currentLesson) return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="text-center">
        <BookOpen size={64} className="mx-auto text-gray-200 mb-4" />
        <p className="text-gray-400 font-bold mb-4">{chapterId ? 'لا توجد دروس في هذا الباب بعد' : 'لا توجد دروس في هذا الكورس بعد'}</p>
        {chapterId && (
          <Link to={`/learn/${courseId}/chapters`} className="btn-primary inline-block py-3 px-8">
            رجوع للأبواب
          </Link>
        )}
      </div>
    </div>
  )

  return (
    <div className="lesson-hub-page" dir="rtl">
      <svg className="svg-sprite" aria-hidden="true">
        <symbol id="icon-training" viewBox="0 0 32 32">
          <rect x="6.5" y="4.5" width="16" height="23" rx="3"></rect>
          <path d="M11 4.5V3h7v1.5M11 11h7M11 16h5M11 21h4"></path>
          <path d="m21.5 18.5 5-5 2 2-5 5-3 1zM21.5 18.5l2 2"></path>
          <path d="m10 16 1.7 1.7 3.1-3.2"></path>
        </symbol>
        <symbol id="icon-file" viewBox="0 0 32 32">
          <path d="M8 3.5h10l6 6v19H8zM18 3.5v6h6M12 15h8M12 20h8M12 25h5"></path>
        </symbol>
        <symbol id="icon-video" viewBox="0 0 32 32">
          <rect x="4" y="6" width="24" height="20" rx="5"></rect><path d="m14 12 7 4-7 4z"></path>
        </symbol>
      </svg>

      <header className="hub-header">
        <Link className="hub-logo" to={profile?.role === 'student' ? '/dashboard' : '/'} aria-label="قدرات المغربي">
          <img src="/admin/logo.png" alt="قدرات المغربي" />
        </Link>

        <nav className="hub-breadcrumb" aria-label="مسار الدرس">
          <span><Link to={chapter ? `/learn/${courseId}/chapters` : `/learn/${courseId}`}>{course?.title}</Link></span><i>/</i>{chapter && <><span><Link to={`/learn/${courseId}/${chapter.id}`}>{chapter.title}</Link></span><i>/</i></>}<strong>{currentLesson.title}</strong>
        </nav>

        <div className="hub-user-actions">
          <div className="hub-profile"><span>{initial}</span><p><b>{profile?.full_name}</b><small>طالب</small></p></div>
          {fromExamPlan ? (
            <Link className="back-dashboard" to={EXAM_PLAN_PATH}>العودة لخطة اختبارك</Link>
          ) : chapterId ? (
            <Link className="back-dashboard" to={`/learn/${courseId}/${chapterId}`}><svg viewBox="0 0 24 24"><path d="m14 7-5 5 5 5"></path></svg>رجوع للدروس</Link>
          ) : (
            <Link className="back-dashboard" to="/dashboard"><svg viewBox="0 0 24 24"><path d="m14 7-5 5 5 5"></path></svg>العودة للوحة</Link>
          )}
        </div>
      </header>

      <main className="lesson-hub">
        <section className="lesson-heading-row">
          <div className="lesson-heading-main">
            <div className="lesson-progress-ring" aria-label={`أنجزت ${progressPct} بالمئة من الكورس`} style={{ background: `radial-gradient(circle,#fff 0 62%,transparent 64%),conic-gradient(#7634da 0 ${progressPct}%,#eee8f3 ${progressPct}%)` }}>
              <strong>{progressPct}<small>%</small></strong>
            </div>
            <div>
              <h1>{currentLesson.title}</h1>
              <p><span></span>فيديو الدرس <i>•</i> الملفات <i>•</i> التدريب</p>
            </div>
          </div>
          {currentParts.length > 0 && (
            <div className="lesson-parts">
              <p className="lesson-parts-head">أجزاء الدرس</p>
              <ul>
                {currentParts.map((part: any, index: number) => {
                  const done = !!partProgress[part.id]
                  const active = index === activePartIndex
                  return (
                    <li key={part.id}>
                      <button
                        type="button"
                        className={`lesson-part${active ? ' active' : ''}${done ? ' done' : ''}`}
                        onClick={() => setActivePartIndex(index)}
                      >
                        <span className="lesson-part-mark">{done ? '✓' : index + 1}</span>
                        <span className="lesson-part-title">{part.title || `الجزء ${index + 1}`}</span>
                        {part.duration_minutes ? <small>{part.duration_minutes} د</small> : null}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            {currentParts.length > 0 && !isCurrentCompleted && (
              <button
                className="mark-complete-button"
                type="button"
                onClick={() => void completePart(currentParts[activePartIndex], currentParts, activePartIndex)}
              >
                <svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"></path></svg>
                {activePartIndex < currentParts.length - 1 ? 'أنهيت هذا الجزء — التالي' : 'أنهيت آخر جزء'}
              </button>
            )}
            {currentParts.length > 0 ? (
              isCurrentCompleted ? (
                <span className="mark-complete-button done">
                  <svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"></path></svg>مكتمل
                </span>
              ) : null
            ) : isCurrentCompleted ? (
              <span className="mark-complete-button done">
                <svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"></path></svg>مكتمل
              </span>
            ) : (
              <button className="mark-complete-button" type="button" onClick={() => markComplete(currentLesson.id)}>
                <svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"></path></svg>تم مشاهدة الدرس
              </button>
            )}
            <button className="course-content-button" type="button" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}>
              <svg viewBox="0 0 24 24"><path d="M4 7h16v13H4zM4 7l3-3h5l2 3"></path></svg>محتوى الكورس
            </button>
          </div>
        </section>

        <section className="learning-studio">
          <aside className="lesson-journey" aria-label="رحلة الدرس">
            <h2>رحلة الدرس</h2>
            <button className="journey-item current" type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
              <span className="journey-icon"><svg><use href="#icon-video"></use></svg></span>
              <span><b>شاهد الدرس</b><small>{isCurrentCompleted ? 'أكملت مشاهدة هذا الدرس' : 'شاهد الفيديو كاملًا لإكمال الخطوة'}</small></span>
            </button>
            <button className="journey-item" type="button" onClick={() => goToTab('files')}>
              <span className="journey-icon"><svg><use href="#icon-file"></use></svg></span>
              <span><b>ملفات الدرس</b><small>{lessonFiles.length ? fmtCount(lessonFiles.length, 'ملف جاهز', 'ملفات جاهزة') : 'لا توجد ملفات بعد'}</small></span>
            </button>
            <button className="journey-item training" type="button" onClick={() => goToTab('training')}>
              <span className="journey-icon"><svg><use href="#icon-training"></use></svg></span>
              <span><b>تدريب الدرس</b><small>{hasMultipleQuizzes ? trainingCount : currentQuiz ? `${fmtCount(questionCount, 'سؤال', 'أسئلة')} • ${currentQuiz.time_limit_minutes ? `${currentQuiz.time_limit_minutes} دقيقة` : 'بدون حد زمني'}` : 'لا يوجد تدريب بعد'}</small></span>
            </button>
            <button className="start-training-button" type="button" onClick={startTraining}>
              <svg><use href="#icon-training"></use></svg><span>ابدأ التدريب</span>
            </button>
          </aside>

          <article className="hub-video-player">
            <div className="hub-video-stage">
              {currentParts.length > 0 ? (
                <BunnyPlayer
                  key={currentParts[activePartIndex]?.id || currentLesson.id}
                  videoId={currentParts[activePartIndex]?.video_id || ''}
                  courseId={courseId!}
                  sessionToken={sessionToken}
                  watermark={watermarkLabel}
                  studentId={user?.id}
                  onEnded={() => void completePart(currentParts[activePartIndex], currentParts, activePartIndex)}
                />
              ) : currentLesson.video_id ? (
                <BunnyPlayer key={currentLesson.id} videoId={currentLesson.video_id} courseId={courseId!} sessionToken={sessionToken} watermark={watermarkLabel} studentId={user?.id} />
              ) : (
                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,.55)' }}>
                  <svg style={{ width: 56, height: 56, marginBottom: 12 }} viewBox="0 0 32 32"><use href="#icon-video"></use></svg>
                  <p style={{ fontWeight: 700 }}>لم يُرفع فيديو لهذا الدرس بعد</p>
                </div>
              )}
            </div>
          </article>
        </section>

        <section className="lesson-content-surface" ref={contentSurfaceRef}>
          <div className="lesson-tabs" role="tablist" aria-label="محتوى الدرس">
            <button className={`lesson-tab${activeTab === 'summary' ? ' active' : ''}`} type="button" role="tab" aria-selected={activeTab === 'summary'} onClick={() => setActiveTab('summary')}>
              <svg viewBox="0 0 24 24"><path d="M4 5.2c3.2-.8 5.8-.2 8 1.6v12c-2.2-1.8-4.8-2.4-8-1.6zM20 5.2c-3.2-.8-5.8-.2-8 1.6v12c2.2-1.8 4.8-2.4 8-1.6z"></path></svg>ملخص الدرس
            </button>
            <button className={`lesson-tab${activeTab === 'files' ? ' active' : ''}`} type="button" role="tab" aria-selected={activeTab === 'files'} onClick={() => setActiveTab('files')}>
              <svg><use href="#icon-file"></use></svg>ملفات الدرس
            </button>
            <button className={`lesson-tab${activeTab === 'training' ? ' active' : ''}`} type="button" role="tab" aria-selected={activeTab === 'training'} onClick={() => setActiveTab('training')}>
              <svg><use href="#icon-training"></use></svg>التدريبات
            </button>
          </div>

          <div className={`tab-panel${activeTab === 'summary' ? ' active' : ''}`} data-panel="summary">
            <div className="lesson-summary">
              <h2>ملخص الدرس</h2>
              <ol>
                {summaryPoints.length > 0 ? summaryPoints.map((pt: string, i: number) => (
                  <li key={i}><span>{i + 1}</span><p>{pt}</p></li>
                )) : (
                  <li><span>•</span><p>لم يُضَف ملخص لهذا الدرس بعد.</p></li>
                )}
              </ol>
            </div>
            <aside className="next-actions">
              <h3>التالي</h3>
              {lessonFiles[0] && (
                <button type="button" onClick={() => setActiveTab('files')}>
                  <span className="pdf-icon">{lessonFiles[0].file_type === 'sheet' ? <svg><use href="#icon-file"></use></svg> : 'PDF'}</span>
                  <p><b>{lessonFiles[0].title}</b><small>{lessonFiles[0].size_label || ''}</small></p>
                  <svg viewBox="0 0 24 24"><path d="M12 3v12M8 11l4 4 4-4M5 21h14"></path></svg>
                </button>
              )}
              {currentQuiz && (
                <button className="training-preview" type="button" onClick={() => setActiveTab('training')}>
                  <span className="training-preview-icon"><svg><use href="#icon-training"></use></svg></span>
                  <p><b>{hasMultipleQuizzes ? trainingCount : fmtCount(questionCount, 'سؤال', 'أسئلة')}</b><small>{hasMultipleQuizzes ? 'اختر نموذجًا' : currentQuiz.time_limit_minutes ? `${currentQuiz.time_limit_minutes} دقيقة تقديرية` : 'وقت غير محدد'}</small></p>
                  <svg className="round-arrow" viewBox="0 0 24 24"><path d="m14 7-5 5 5 5"></path></svg>
                </button>
              )}
              {!lessonFiles[0] && !currentQuiz && <p style={{ color: '#9c90a2', fontSize: 12 }}>لا توجد إجراءات تالية لهذا الدرس بعد.</p>}
            </aside>
          </div>

          <div className={`tab-panel${activeTab === 'files' ? ' active' : ''}`} data-panel="files">
            <div className="files-panel-head">
              <div><h2>ملفات الدرس</h2><p>كل ما تحتاجه للمراجعة بعد مشاهدة الفيديو.</p></div>
              <span>{lessonFiles.length ? fmtCount(lessonFiles.length, 'ملف جاهز', 'ملفات جاهزة') : 'لا توجد ملفات'}</span>
            </div>
            <div className="file-list">
              {lessonFiles.map((f: any) => (
                <a key={f.id} href={f.file_url} target="_blank" rel="noreferrer" download>
                  {f.file_type === 'sheet' ? (
                    <span className="sheet-icon"><svg><use href="#icon-file"></use></svg></span>
                  ) : (
                    <span className="pdf-icon">PDF</span>
                  )}
                  <p><b>{f.title}</b><small>{f.size_label || ''}</small></p>
                  <em>تحميل</em>
                </a>
              ))}
              {!lessonFiles.length && <p style={{ color: '#9c90a2', fontSize: 13, gridColumn: '1/-1' }}>لم تُرفع ملفات لهذا الدرس بعد.</p>}
            </div>
          </div>

          <div className={`tab-panel${activeTab === 'training' ? ' active' : ''}`} data-panel="training">
            {hasMultipleQuizzes ? (
              <div className="col-span-full">
                <div className="training-panel-copy">
                  <h2>اختبارات الدرس</h2>
                </div>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {currentQuizzes.map((quiz) => (
                    <li key={quiz.id}>
                      <Link className="flex h-full items-center justify-between gap-2 rounded-xl border border-purple-100 bg-purple-50 px-4 py-3 text-sm font-bold text-brand-navy hover:border-purple-300" to={`/quiz/${quiz.id}`}>
                        <span>{quiz.title}</span>
                        <span className="shrink-0 text-purple-700">{passedQuizIds.has(quiz.id) ? 'مراجعة' : 'ابدأ'}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : currentQuiz ? (
              <>
                <div className="training-panel-copy">
                  <span className="large-training-icon"><svg><use href="#icon-training"></use></svg></span>
                  <div>
                    <h2>{currentQuiz.title}</h2>
                    <p>{fmtCount(questionCount, 'سؤال متدرج', 'أسئلة متدرجة')} تساعدك على تثبيت ما تعلمته في الدرس.</p>
                    <ul>
                      <li>{currentQuiz.time_limit_minutes ? `${currentQuiz.time_limit_minutes} دقيقة تقريبًا` : 'بدون حد زمني'}</li>
                      <li>نتيجة فورية</li>
                      <li>شرح الإجابات</li>
                    </ul>
                  </div>
                </div>
                <Link className="training-panel-button" to={`/quiz/${currentQuiz.id}`}>
                  <svg><use href="#icon-training"></use></svg>{quizPassed ? 'راجع التدريب' : 'ابدأ التدريب الآن'}
                </Link>
              </>
            ) : (
              <p style={{ color: '#9c90a2' }}>لا يوجد تدريب لهذا الدرس بعد.</p>
            )}
          </div>
        </section>
      </main>

      <aside className={`course-drawer${drawerOpen ? ' open' : ''}`} aria-label="محتوى الكورس">
        <header>
          <div><h2>{chapter ? 'محتوى الباب' : 'محتوى الكورس'}</h2><p>{chapter ? chapter.title : course?.title}</p></div>
          <button type="button" aria-label="إغلاق" onClick={() => setDrawerOpen(false)}>
            <svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"></path></svg>
          </button>
        </header>
        <div className="drawer-progress">
          <span style={{ background: `conic-gradient(#7633d8 0 ${progressPct}%,#eee9f3 ${progressPct}%)` }}><i></i></span>
          <p><b>{progressPct}%</b><small>{completedCount} من {fmtCount(lessons.length, 'درس', 'درسًا')}</small></p>
        </div>
        <div className="drawer-lessons">
          {lessons.map((lesson: any, i: number) => {
            const isCompleted = progress[lesson.id]
            const isCurrent = currentLesson?.id === lesson.id
            const isNotEnrolled = !enrolled && !lesson.is_free_preview
            const isLocked = isNotEnrolled
            const stateClass = isCurrent ? 'current' : isCompleted ? 'done' : isLocked ? 'locked' : ''
            return (
              <button
                key={lesson.id}
                className={stateClass}
                // الدرس المقفول بالاشتراك بيفضل قابل للضغط عشان تظهر للطالب
                // دعوة الاشتراك.
                onClick={() => {
                  setActivePartIndex(firstUnwatchedPartIndex(lessonParts[lesson.id], partProgress))
                  setCurrentLesson(lesson)
                  setDrawerOpen(false)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
              >
                <span>{isCompleted ? '✓' : isCurrent ? '▶' : isLocked ? '⌁' : i + 1}</span>
                <p><b>{lesson.title}</b><small>{isCompleted ? 'مكتمل' : isCurrent ? 'تشاهد الآن' : isNotEnrolled ? 'متاح للمشتركين' : lesson.duration_minutes ? `${lesson.duration_minutes} دقيقة` : 'مدة غير محددة'}</small></p>
              </button>
            )
          })}
        </div>
      </aside>
      <div className={`drawer-overlay${drawerOpen ? ' show' : ''}`} onClick={() => setDrawerOpen(false)} />

      <div className={`lesson-toast${toast.show ? ' show' : ''}`} role="status" aria-live="polite">
        <span>✓</span><p><b>{toast.title}</b><small>{toast.text}</small></p>
      </div>
    </div>
  )
}
