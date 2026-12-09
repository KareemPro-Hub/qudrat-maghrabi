import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, BookOpen, CheckCircle2, ClipboardList, History, Play, XCircle } from 'lucide-react'
import ExplanationVideo from '../components/ExplanationVideo'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { STUDENT_MISTAKES_LABEL, STUDENT_MISTAKES_PATH } from '../lib/studentMistakes'

type Choice = 'a' | 'b' | 'c' | 'd'
const choiceLabels: Record<Choice, string> = { a: 'أ', b: 'ب', c: 'ج', d: 'د' }
const choices = Object.keys(choiceLabels) as Choice[]
const subjectLabels = { quantitative: 'الكمي', verbal: 'اللفظي' }
type Subject = keyof typeof subjectLabels

interface Question {
  id: string
  course_id: string
  text: string
  image: string | null
  link: string | null
  link_text: string | null
  options: Record<Choice, string>
}
interface Mistake extends Question {
  course_title: string
  quiz_title: string
  subject: Subject
  corrected: boolean
}
interface ReviewedQuestion extends Question {
  selected: Choice
  answer: Choice
  correct: boolean
  explanation: string | null
  video_id: string | null
}
interface AttemptSummary {
  id: string
  created_at: string
  submitted_at: string | null
  score: number | null
  total: number
}
type Attempt = Omit<AttemptSummary, 'created_at'> & { items: (Question | ReviewedQuestion)[] }
const card = 'rounded-2xl border border-purple-100 bg-white p-4 sm:p-5'
const filterControl = 'rounded-xl border border-purple-200 bg-white px-3 py-2 text-brand-navy'
const dateFormat = new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short', calendar: 'gregory' })

function QuestionContent({ question }: { question: Question }) {
  const externalLink = question.link && /^https?:\/\//i.test(question.link) ? question.link : null
  return (
    <>
      <p className="font-bold text-brand-navy">{question.text}</p>
      {question.image && <img className="mx-auto mt-3 max-h-[32rem] w-full rounded-xl border border-purple-100 object-contain" src={question.image} alt="صورة السؤال" loading="lazy" />}
      {externalLink && <a className="mt-3 inline-block font-semibold text-brand-purple underline" href={externalLink} target="_blank" rel="noreferrer">{question.link_text || 'رابط السؤال'}</a>}
    </>
  )
}

function MistakeBank() {
  const [items, setItems] = useState<Mistake[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [corrected, setCorrected] = useState(false)
  const [subject, setSubject] = useState<Subject | ''>('')
  const [course, setCourse] = useState('')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [, setParams] = useSearchParams()

  useEffect(() => {
    let active = true
    void supabase.rpc('get_student_mistakes').then(({ data, error }) => {
      if (!active) return
      if (error) { setError('تعذّر تحميل أخطائك.'); return }
      setItems((data || []) as Mistake[])
    })
    return () => { active = false }
  }, [reload])

  const all = items || []
  const courses = new Map(all.filter((item) => !subject || item.subject === subject).map((item) => [item.course_id, item.course_title]))
  const term = search.trim().toLocaleLowerCase('ar')
  const filtered = all.filter((item) => item.corrected === corrected
    && (!subject || item.subject === subject) && (!course || item.course_id === course)
    && (!term || [item.course_title, item.quiz_title, item.text].some((text) => text.toLocaleLowerCase('ar').includes(term))))
  const groups = new Map<string, Mistake[]>()
  for (const item of filtered) {
    const group = groups.get(item.course_id)
    if (group) group.push(item)
    else groups.set(item.course_id, [item])
  }
  const remaining = all.filter((item) => !item.corrected).length
  const selectedIds = all.filter((item) => !item.corrected && selected.has(item.id)).map((item) => item.id)
  const allVisibleSelected = filtered.length > 0 && filtered.every((item) => selected.has(item.id))

  function updateSelection(ids: string[], value: boolean) {
    setSelected((previous) => {
      const next = new Set(previous)
      for (const id of ids) {
        if (value) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  async function start() {
    if (busy || selectedIds.length === 0) return
    setBusy(true)
    setError('')
    const { data, error } = await supabase.rpc('start_mistake_practice', { p_question_ids: selectedIds })
    setBusy(false)
    if (error || typeof data !== 'string') {
      setSelected(new Set())
      setReload((value) => value + 1)
      setError('تعذّر بدء التدريب. حدّثنا القائمة، اختر الأسئلة من جديد.')
      return
    }
    setParams({ attempt: data })
  }

  return (
    <div className="space-y-4">
      {error && <p role="alert" className={`${card} text-red-700`}>{error} {!items && <button type="button" className="underline" onClick={() => { setError(''); setReload((value) => value + 1) }}>إعادة المحاولة</button>}</p>}
      {!items && !error && <p role="status">جارٍ تحميل أخطائك…</p>}
      {items && (
        <>
          <div className={`${card} flex flex-wrap gap-2`} aria-label="حالة الأسئلة">
            <button type="button" aria-pressed={!corrected} className={!corrected ? 'btn-primary px-4 py-2' : 'btn-outline px-4 py-2'} onClick={() => setCorrected(false)}>للمراجعة ({remaining})</button>
            <button type="button" aria-pressed={corrected} className={corrected ? 'btn-primary px-4 py-2' : 'btn-outline px-4 py-2'} onClick={() => setCorrected(true)}>تم تصحيحها ({all.length - remaining})</button>
          </div>
          <div className={`${card} grid gap-3 sm:grid-cols-3`}>
            <select aria-label="المسار" className={filterControl} value={subject} onChange={(event) => { setSubject(event.target.value as Subject | ''); setCourse('') }}>
              <option value="">كل المسارات</option>
              <option value="quantitative">الكمي</option>
              <option value="verbal">اللفظي</option>
            </select>
            <select aria-label="الدورة" className={filterControl} value={course} onChange={(event) => setCourse(event.target.value)}>
              <option value="">كل الدورات</option>
              {Array.from(courses, ([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
            <input type="search" aria-label="البحث في الأسئلة والاختبارات" className={filterControl} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث باسم الدورة أو الاختبار" />
          </div>
          {!corrected && (filtered.length > 0 || selectedIds.length > 0) && (
            <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
              <label className="flex items-center gap-2"><input type="checkbox" checked={allVisibleSelected} onChange={(event) => updateSelection(filtered.map(({ id }) => id), event.target.checked)} disabled={!filtered.length || busy} /> تحديد كل الأسئلة الظاهرة</label>
              <div className="flex flex-wrap items-center gap-3">
                {selectedIds.length > 0 && <button type="button" className="text-brand-purple underline" onClick={() => setSelected(new Set())}>إلغاء التحديد</button>}
                <button type="button" className="btn-primary px-4 py-2 disabled:opacity-50" disabled={!selectedIds.length || busy} onClick={() => void start()}>{busy ? 'جارٍ تجهيز الاختبار…' : `إنشاء اختبار (${selectedIds.length})`}</button>
              </div>
            </div>
          )}
          {filtered.length === 0 && <p className={card}>{all.length === 0 ? 'هنا هتظهر أخطاؤك بعد ما تحل الاختبارات.' : 'لا توجد أسئلة تطابق الاختيارات الحالية.'}</p>}
          {Array.from(groups, ([id, questions]) => (
            <details className={card} key={id} open={groups.size === 1}>
              <summary className="cursor-pointer font-bold text-brand-navy">{questions[0].course_title} · {subjectLabels[questions[0].subject]} · {questions.length} سؤال</summary>
              <div className="mt-4 space-y-3">
                {questions.map((question) => (
                  <details key={question.id} className="rounded-xl border border-purple-100 p-3">
                    <summary className="cursor-pointer">
                      {!corrected && <input type="checkbox" aria-label={`اختيار ${question.text} في ${question.quiz_title}`} className="ms-1 me-2" checked={selected.has(question.id)} onClick={(event) => event.stopPropagation()} onChange={(event) => updateSelection([question.id], event.target.checked)} disabled={busy} />}
                      <span className="font-semibold text-brand-navy">{question.quiz_title}</span>
                      <span className="ms-2 text-sm text-gray-600">{question.text}</span>
                    </summary>
                    <div className="mt-3"><QuestionContent question={question} /></div>
                  </details>
                ))}
              </div>
            </details>
          ))}
        </>
      )}
    </div>
  )
}

function MistakeHistory() {
  const [attempts, setAttempts] = useState<AttemptSummary[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    void supabase.rpc('get_mistake_practice').then(({ data, error }) => {
      if (!active) return
      if (error) setError(true)
      else setAttempts((data || []) as AttemptSummary[])
    })
    return () => { active = false }
  }, [])

  if (error) return <p role="alert" className={card}>تعذّر تحميل الاختبارات. حدّث الصفحة وحاول مرة أخرى.</p>
  if (!attempts) return <p role="status">جارٍ تحميل اختبارات الأخطاء…</p>
  if (!attempts.length) return <p className={card}>هنا هتظهر اختبارات الأخطاء اللي أنشأتها.</p>
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {attempts.map((attempt) => (
        <li key={attempt.id} className={card}>
          <p className="font-bold text-brand-navy">{attempt.submitted_at ? `النتيجة ${attempt.score} من ${attempt.total}` : `تدريب من ${attempt.total} سؤال`}</p>
          <p className="mt-1 text-sm text-gray-600">{dateFormat.format(new Date(attempt.submitted_at || attempt.created_at))}</p>
          <Link className="mt-3 inline-block font-bold text-brand-purple underline" to={`?attempt=${attempt.id}`}>{attempt.submitted_at ? 'عرض التقرير' : 'فتح التدريب'}</Link>
        </li>
      ))}
    </ul>
  )
}

function MistakeAttempt({ id, email }: { id: string; email: string }) {
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [answers, setAnswers] = useState<Partial<Record<string, Choice>>>({})
  const [position, setPosition] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [video, setVideo] = useState<{ videoId: string; courseId: string; sessionToken: string } | null>(null)

  useEffect(() => {
    let active = true
    void supabase.rpc('get_mistake_practice', { p_attempt_id: id }).then(({ data, error }) => {
      if (!active) return
      if (error || !data) setError('الاختبار غير متاح لهذا الحساب.')
      else setAttempt(data as Attempt)
    })
    return () => { active = false }
  }, [id])

  async function submit() {
    if (!attempt || busy || Object.keys(answers).length !== attempt.total) return
    setBusy(true)
    setError('')
    const { data, error } = await supabase.rpc('submit_mistake_practice', { p_attempt_id: id, p_answers: answers })
    setBusy(false)
    if (error || !data) { setError('تعذّر حفظ النتيجة. حاول التسليم مرة أخرى.'); return }
    setAttempt(data as Attempt)
  }

  async function play(question: ReviewedQuestion) {
    if (!question.video_id) return
    const { data } = await supabase.auth.getSession()
    setVideo({ videoId: question.video_id, courseId: question.course_id, sessionToken: data.session?.access_token || '' })
  }

  if (!attempt) return error ? <p role="alert" className={card}>{error}</p> : <p role="status">جارٍ تحميل الاختبار…</p>
  if (attempt.submitted_at) {
    return (
      <div className="space-y-4">
        <section className={card}>
          <h2 className="text-xl font-black text-brand-navy">نتيجتك {attempt.score} من {attempt.total}</h2>
          <Link className="mt-2 inline-block font-bold text-brand-purple underline" to={STUDENT_MISTAKES_PATH}>العودة إلى أخطائي</Link>
        </section>
        <h2 className="text-xl font-bold text-brand-navy">مراجعة الإجابات</h2>
        {attempt.items.length < attempt.total && <p className={card}>بعض الأسئلة لم تعد متاحة ضمن اشتراكك الحالي.</p>}
        {attempt.items.map((entry) => {
          const question = entry as ReviewedQuestion
          return (
            <article key={question.id} className={card}>
              <p className={`mb-2 flex items-center gap-2 font-bold ${question.correct ? 'text-green-700' : 'text-red-700'}`}>{question.correct ? <CheckCircle2 aria-hidden="true" /> : <XCircle aria-hidden="true" />}{question.correct ? 'إجابة صحيحة' : 'إجابة خاطئة'}</p>
              <QuestionContent question={question} />
              <p className="mt-3">إجابتك: <b>{choiceLabels[question.selected]}</b> · الصحيحة: <b>{choiceLabels[question.answer]} {question.options[question.answer] !== choiceLabels[question.answer] && question.options[question.answer]}</b></p>
              {question.explanation && <p className="mt-2 whitespace-pre-wrap text-gray-700">{question.explanation}</p>}
              {question.video_id && <button type="button" className="btn-outline mt-3 inline-flex items-center gap-2 px-4 py-2" onClick={() => void play(question)}><Play aria-hidden="true" /> شرح الإجابة</button>}
            </article>
          )
        })}
        {video && <ExplanationVideo {...video} watermark={email} onClose={() => setVideo(null)} />}
      </div>
    )
  }
  if (attempt.items.length !== attempt.total) return <p role="alert" className={card}>بعض أسئلة التدريب لم تعد متاحة. يمكنك إنشاء اختبار جديد من قائمة أخطائك.</p>
  const current = attempt.items[position]
  const answered = Object.keys(answers).length
  return (
    <div className="space-y-4">
      <div className={card}>
        <p className="font-bold text-brand-navy">السؤال {position + 1} من {attempt.total} · أُجيب عن {answered}</p>
        <progress className="mt-3 w-full accent-purple-700" max={attempt.total} value={answered} aria-label="تقدّم الاختبار" />
      </div>
      <article className={card}>
        <QuestionContent question={current} />
        <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">الإجابة</legend>
          {choices.map((choice) => (
            <label key={choice} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${answers[current.id] === choice ? 'border-purple-500 bg-purple-50' : 'border-purple-100'}`}>
              <input type="radio" name={current.id} checked={answers[current.id] === choice} onChange={() => setAnswers((previous) => ({ ...previous, [current.id]: choice }))} />
              <b>{choiceLabels[choice]}</b>
              {current.options[choice] !== choiceLabels[choice] && current.options[choice]}
            </label>
          ))}
        </fieldset>
      </article>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-outline px-4 py-2 disabled:opacity-50" disabled={position === 0 || busy} onClick={() => setPosition((value) => value - 1)}>السابق</button>
        <button type="button" className="btn-outline px-4 py-2 disabled:opacity-50" disabled={position === attempt.total - 1 || busy} onClick={() => setPosition((value) => value + 1)}>التالي</button>
        <button type="button" className="btn-primary px-4 py-2 disabled:opacity-50" disabled={answered !== attempt.total || busy} onClick={() => void submit()}>{busy ? 'جارٍ الحفظ…' : 'إنهاء وعرض النتيجة'}</button>
      </div>
      {error && <p role="alert" className={`${card} text-red-700`}>{error}</p>}
    </div>
  )
}

export default function StudentMistakes() {
  const { user, profile, loading } = useAuth()
  const [params] = useSearchParams()
  const attemptId = params.get('attempt')
  const showingHistory = params.get('tab') === 'history'
  const currentPath = `${STUDENT_MISTAKES_PATH}${params.size ? `?${params}` : ''}`

  if (loading) return <p role="status" className="p-6 text-center">جارٍ التحميل…</p>
  if (!user || !profile) return <Navigate to={`/login?returnTo=${encodeURIComponent(currentPath)}`} replace />
  if (profile.role !== 'student') return <Navigate to="/admin" replace />

  return (
    <div className="student-shell" dir="rtl">
      <aside className="student-sidebar" aria-label="قائمة الطالب">
        <Link className="student-brand" to="/dashboard" aria-label="العودة إلى لوحة الطالب"><img src="/admin/logo.png" alt="قدرات المغربي" /></Link>
        <nav className="student-nav student-nav--mistakes">
          <Link className="student-nav-item" to="/dashboard"><span className="nav-icon"><BookOpen aria-hidden="true" /></span>لوحتي</Link>
          <Link className={`student-nav-item${!showingHistory && !attemptId ? ' active' : ''}`} to={STUDENT_MISTAKES_PATH} aria-current={!showingHistory && !attemptId ? 'page' : undefined}><span className="nav-icon"><ClipboardList aria-hidden="true" /></span>{STUDENT_MISTAKES_LABEL}</Link>
          <Link className={`student-nav-item${showingHistory ? ' active' : ''}`} to="?tab=history" aria-current={showingHistory ? 'page' : undefined}><span className="nav-icon"><History aria-hidden="true" /></span>اختبارات الأخطاء</Link>
        </nav>
      </aside>
      <main className="student-main space-y-5">
        <header>
          {attemptId && <Link className="mb-3 inline-flex items-center gap-2 font-semibold text-brand-purple" to="?tab=history"><ArrowRight size={18} aria-hidden="true" /> اختبارات الأخطاء</Link>}
          <h1 className="text-3xl font-black text-brand-navy">{attemptId ? 'اختبار الأخطاء' : showingHistory ? 'اختبارات الأخطاء' : STUDENT_MISTAKES_LABEL}</h1>
        </header>
        {attemptId ? <MistakeAttempt key={`${user.id}:${attemptId}`} id={attemptId} email={user.email || ''} />
          : showingHistory ? <MistakeHistory key={user.id} /> : <MistakeBank key={user.id} />}
      </main>
    </div>
  )
}
