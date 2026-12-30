import VerbalQuestionImage from '../components/VerbalQuestionImage'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Clock3, ListChecks, Pencil, Timer, Trophy } from 'lucide-react'
import { STUDENT_POINTS_LABEL, STUDENT_POINTS_PATH } from '../lib/studentPoints'
import { VERBAL_GOLDEN_PATH } from '../components/StudentSubjectCovers'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import QuestionScratchpad, { emptyScratchDraft, type ScratchDraft } from '../components/simulation/QuestionScratchpad'
import { useAuth } from '../hooks/useAuth'
import { VERBAL_SIMULATION_PATH, GOLDEN_SIMULATION_LABEL, GOLDEN_SIMULATION_PATH } from '../lib/goldenSimulation'
import { GOLDEN_SECTIONS_COURSE_ID } from '../lib/goldenSections'
import { STUDENT_MISTAKES_PATH } from '../lib/studentMistakes'
import { supabase } from '../lib/supabase'

const labels = { a: 'أ', b: 'ب', c: 'ج', d: 'د' } as const
type Choice = keyof typeof labels
const choices = Object.keys(labels) as Choice[]
type DraftMap = Record<string, ScratchDraft>
type Question = {
  id: string
  section_title: string
  text: string
  image: string | null
  options: Record<Choice, string>
  answer?: Choice
  explanation?: string | null
}
type Attempt = {
  id: string
  remaining_ms: number
  finished_at: string | null
  score: number | null
  questions: Question[]
  answers: Partial<Record<string, Choice>>
}

const formattedTime = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function readDrafts(key: string, attemptId: string): DraftMap {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null')
    if (saved?.attemptId === attemptId && saved.drafts && typeof saved.drafts === 'object') return saved.drafts
  } catch { /* Scratch work still functions without local storage. */ }
  return {}
}

function QuestionBody({ question }: { question: Question }) {
  return (
    <>
      <p className="font-bold text-brand-navy">{question.text}</p>
      {question.image && (question.section_title.startsWith('القسم الذهبي ') ? <VerbalQuestionImage src={question.image} /> : <img className="mx-auto mt-4 max-h-[29rem] w-full rounded-2xl border border-purple-100 object-contain" src={question.image} alt="صورة السؤال" />)}
    </>
  )
}

function Simulation({ studentId, verbal }: { studentId: string; verbal: boolean }) {
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [eligible, setEligible] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<'start' | 'answer' | 'finish' | null>(null)
  const [error, setError] = useState('')
  const [position, setPosition] = useState(0)
  const [scratchOpen, setScratchOpen] = useState(false)
  const [drafts, setDrafts] = useState<DraftMap>({})
  const [remaining, setRemaining] = useState(0)
  const [confirmFinish, setConfirmFinish] = useState(false)
  const [reload, setReload] = useState(0)
  const nextDeadline = useRef(0)
  const inFlight = useRef(false)
  const autoFinishes = useRef(0)
  const nextAutoTry = useRef(0)
  const storageKey = `qm:simulation-scratch:${studentId}${verbal ? ':verbal' : ''}`
  const attemptId = attempt?.id
  const finished = !!attempt?.finished_at

  const receiveAttempt = useCallback((value: Attempt) => {
    nextDeadline.current = performance.now() + value.remaining_ms
    setRemaining(value.remaining_ms)
    setAttempt(value)
  }, [])

  useEffect(() => {
    let active = true
    void supabase.rpc(verbal ? 'get_verbal_golden_simulation' : 'get_golden_simulation').then(({ data, error }) => {
      if (!active) return
      if (error || !data) { setError('تعذّر تحميل تحدّي المحاكاة.'); return }
      const value = data as { eligible: boolean; attempt?: Attempt | null }
      setEligible(value.eligible)
      if (value.attempt) receiveAttempt(value.attempt)
    })
    return () => { active = false }
  }, [reload, receiveAttempt, verbal])

  useEffect(() => {
    if (!attemptId) return
    setPosition(0)
    setScratchOpen(false)
    setConfirmFinish(false)
    autoFinishes.current = 0
    nextAutoTry.current = 0
    setDrafts(readDrafts(storageKey, attemptId))
  }, [attemptId, storageKey])

  const submit = useCallback(async () => {
    if (!attemptId || finished || inFlight.current) return
    inFlight.current = true
    setBusy('finish')
    setError('')
    const { data, error } = await supabase.rpc('update_golden_simulation', { p_attempt_id: attemptId, p_finish: true })
    inFlight.current = false
    setBusy(null)
    if (error || !data) {
      nextAutoTry.current = performance.now() + 3000
      setError('تعذّر تسليم المحاولة. تأكد من الاتصال وحاول التسليم مرة أخرى.')
      return
    }
    setConfirmFinish(false)
    receiveAttempt(data as Attempt)
  }, [attemptId, finished, receiveAttempt])

  useEffect(() => {
    if (!attemptId || finished) return
    function tick() {
      const now = performance.now()
      const left = Math.max(0, nextDeadline.current - now)
      setRemaining(left)
      if (left === 0 && !inFlight.current && autoFinishes.current < 3 && now >= nextAutoTry.current) {
        autoFinishes.current += 1
        void submit()
      }
    }
    const timer = window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [attemptId, finished, submit])

  async function start() {
    if (inFlight.current) return
    inFlight.current = true
    setBusy('start')
    setError('')
    const { data, error } = await supabase.rpc(verbal ? 'start_verbal_golden_simulation' : 'start_golden_simulation')
    inFlight.current = false
    setBusy(null)
    if (error || !data) {
      setError(error?.code === '22023' ? 'المحاكاة تتطلب 5 أقسام ذهبية منشورة. جرّب لاحقًا.' : 'تعذّر بدء المحاكاة. حاول مرة أخرى.')
      return
    }
    receiveAttempt(data as Attempt)
  }

  async function save(questionId: string, choice: Choice) {
    if (!attemptId || inFlight.current || performance.now() >= nextDeadline.current) return
    inFlight.current = true
    setBusy('answer')
    setError('')
    const { data, error } = await supabase.rpc('update_golden_simulation', {
      p_attempt_id: attemptId, p_question_id: questionId, p_answer: choice,
    })
    inFlight.current = false
    setBusy(null)
    if (error || !data) { setError('تعذّر حفظ الإجابة. اخترها مرة أخرى.'); return }
    receiveAttempt(data as Attempt)
  }

  function goTo(index: number) {
    setPosition(index)
    setScratchOpen(false)
  }

  function storeDraft(questionId: string, draft: ScratchDraft) {
    if (!attemptId) return
    const updated = { ...drafts, [questionId]: draft }
    setDrafts(updated)
    try { localStorage.setItem(storageKey, JSON.stringify({ attemptId, drafts: updated })) }
    catch { /* Keep the draft in memory for the current session. */ }
  }

  if (eligible === null) return error ? (
    <div role="alert" className="rounded-2xl border border-red-200 bg-white p-5 text-red-700">{error} <button type="button" className="underline" onClick={() => { setError(''); setReload((n) => n + 1) }}>إعادة المحاولة</button></div>
  ) : <p role="status">جارٍ تحميل المحاكاة…</p>

  if (!eligible && verbal) return (
    <section className="rounded-3xl border border-purple-100 bg-white p-6">
      <h2 className="text-xl font-black text-brand-navy">محاكاة اللفظي ضمن اشتراك بابا اللفظي والباقة الشاملة</h2>
      <Link className="btn-primary mt-5 inline-block px-5 py-3" to="/#qm-prices">عرض الاشتراكات</Link>
    </section>
  )

  if (!eligible) return (
    <section className="rounded-3xl border border-purple-100 bg-white p-6 sm:p-9">
      <h2 className="text-xl font-black text-brand-navy">المحاكاة لمشتركي الأقسام الذهبية</h2>
      <p className="mt-2 text-gray-700">بعد تفعيل اشتراك الأقسام الذهبية تقدر تبدأ التحدّي من هنا.</p>
      <Link className="btn-primary mt-5 inline-block px-5 py-3" to={`/courses/${GOLDEN_SECTIONS_COURSE_ID}`}>عرض الأقسام الذهبية</Link>
    </section>
  )

  if (!attempt || finished) return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-purple-100 bg-gradient-to-br from-white via-white to-purple-100 p-6 sm:p-9">
        <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-purple-100 text-brand-purple"><Timer size={26} aria-hidden="true" /></div>
        <h2 className="text-2xl font-black text-brand-navy">{finished ? `نتيجتك ${attempt?.score} من 11` : 'اختبر سرعتك ودقّتك'}</h2>
        <p className="mt-2 text-gray-700">{finished ? 'راجع إجاباتك أو ابدأ تحدّي جديد.' : '11 سؤال في 11 دقيقة، مختارة عشوائيًا من 5 أقسام ذهبية.'}</p>
        {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
        <button type="button" className="btn-primary mt-5 px-5 py-3 disabled:opacity-50" disabled={busy === 'start'} onClick={() => void start()}>{busy === 'start' ? 'جارٍ تجهيز المحاكاة…' : finished ? 'ابدأ تحدّي جديد' : 'ابدأ المحاكاة'}</button>
      </section>
      {finished && (
        <section className="space-y-3" aria-label="مراجعة الإجابات">
          <h2 className="text-xl font-black text-brand-navy">مراجعة الإجابات</h2>
          {attempt?.questions.map((question, index) => {
            const selected = attempt.answers[question.id]
            const correct = selected === question.answer
            return (
              <details key={question.id} className="rounded-2xl border border-purple-100 bg-white p-4">
                <summary className={`cursor-pointer font-bold ${correct ? 'text-green-800' : 'text-red-800'}`}>السؤال {index + 1} · {correct ? 'إجابة صحيحة' : selected ? 'إجابة خاطئة' : 'بدون إجابة'}</summary>
                <div className="mt-3 space-y-2">
                  <QuestionBody question={question} />
                  {question.answer && <p>إجابتك {selected ? labels[selected] : '—'} · الصحيحة <b>{labels[question.answer]} {question.options[question.answer] !== labels[question.answer] && question.options[question.answer]}</b></p>}
                  {question.explanation && <p className="whitespace-pre-wrap text-gray-700">{question.explanation}</p>}
                </div>
              </details>
            )
          })}
        </section>
      )}
    </div>
  )

  const question = attempt.questions[position]
  const answered = Object.keys(attempt.answers).length
  const expired = remaining <= 0
  const controlsDisabled = busy !== null || expired
  const draft = drafts[question.id] ?? emptyScratchDraft
  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 rounded-2xl border border-purple-100 bg-white p-4 shadow-sm">
        <p className="font-bold text-brand-navy">السؤال {position + 1} من 11</p>
        <div className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 font-black tabular-nums ${remaining <= 60000 ? 'bg-red-100 text-red-800' : 'bg-purple-100 text-brand-purple'}`}>
          <Clock3 size={19} aria-hidden="true" /><span role="timer" aria-label="الوقت المتبقي" dir="ltr">{formattedTime(remaining)}</span>
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-white p-3 text-red-800">{error}</p>}
      {expired && <div role="status" className="rounded-xl bg-amber-50 p-3 text-amber-900">انتهى الوقت. {busy === 'finish' ? 'جارٍ عرض النتيجة…' : <button type="button" className="font-bold underline" disabled={busy !== null} onClick={() => void submit()}>اعرض النتيجة</button>}</div>}

      <div className="grid items-start gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav className="rounded-2xl border border-purple-100 bg-white p-4 lg:sticky lg:top-24" aria-label="التنقل بين الأسئلة">
          <div className="flex flex-wrap justify-between gap-2 text-sm font-bold">
            <span className="text-green-800">تمت الإجابة ({answered})</span>
            <span className="text-red-800">المتبقي ({11 - answered})</span>
          </div>
          <div className="mt-3 grid grid-cols-6 gap-2 lg:grid-cols-4">
            {attempt.questions.map((item, index) => {
              const done = !!attempt.answers[item.id]
              return <button type="button" key={item.id} onClick={() => goTo(index)}
                aria-current={index === position ? 'step' : undefined}
                aria-label={`السؤال ${index + 1}، ${done ? 'تمت الإجابة' : 'بدون إجابة'}`}
                className={`grid min-h-9 place-items-center rounded-lg border px-1 font-bold tabular-nums ${done ? 'border-green-200 bg-green-100 text-green-900' : 'border-red-100 bg-red-50 text-red-800'} ${index === position ? 'ring-2 ring-purple-600 ring-offset-1' : ''}`}>{index + 1}</button>
            })}
          </div>
        </nav>

        <article className="min-w-0 rounded-3xl border border-purple-100 bg-white p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-gray-600">{question.section_title}</span>
            <button type="button" className="btn-outline inline-flex items-center gap-2 px-3 py-2" aria-expanded={scratchOpen} onClick={() => setScratchOpen((value) => !value)}><Pencil size={16} aria-hidden="true" /> المسودة</button>
          </div>
          <QuestionBody question={question} />
          {scratchOpen && <QuestionScratchpad key={question.id} draft={draft} onChange={(value) => storeDraft(question.id, value)} />}
          <fieldset className="mt-5 grid gap-3 sm:grid-cols-2" disabled={controlsDisabled}>
            <legend className="sr-only">اختر إجابتك</legend>
            {choices.map((choice) => (
              <label key={choice} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${attempt.answers[question.id] === choice ? 'border-purple-500 bg-purple-50' : 'border-purple-100'}`}>
                <input type="radio" name={question.id} checked={attempt.answers[question.id] === choice} onChange={() => void save(question.id, choice)} />
                <b>{labels[choice]}</b>
                {question.options[choice] !== labels[choice] && question.options[choice]}
              </label>
            ))}
          </fieldset>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" className="btn-outline inline-flex items-center gap-1 px-3 py-2 disabled:opacity-50" disabled={position === 0} onClick={() => goTo(position - 1)}><ArrowRight size={17} aria-hidden="true" /> السابق</button>
            <button type="button" className="btn-outline inline-flex items-center gap-1 px-3 py-2 disabled:opacity-50" disabled={position === 10} onClick={() => goTo(position + 1)}>التالي <ArrowLeft size={17} aria-hidden="true" /></button>
            <button type="button" className="btn-primary ms-auto px-4 py-2 disabled:opacity-50" disabled={controlsDisabled} onClick={() => answered < 11 ? setConfirmFinish(true) : void submit()}>تسليم المحاولة</button>
          </div>
          {busy === 'answer' && <p role="status" className="mt-2 text-sm text-gray-600">جارٍ حفظ الإجابة…</p>}
          {confirmFinish && !expired && (
            <div role="group" aria-label="تأكيد التسليم" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p>باقي {11 - answered} سؤال بدون إجابة. تسلّم المحاولة دلوقتي؟</p>
              <button className="mt-2 me-3 font-bold text-brand-purple underline" type="button" disabled={busy !== null} onClick={() => void submit()}>أكّد التسليم</button>
              <button className="mt-2 underline" type="button" onClick={() => setConfirmFinish(false)}>كمّل الحل</button>
            </div>
          )}
        </article>
      </div>
    </div>
  )
}

export default function GoldenSimulation() {
  const [params] = useSearchParams()
  const verbal = params.get('subject') === 'verbal'
  const path = verbal ? VERBAL_SIMULATION_PATH : GOLDEN_SIMULATION_PATH
  const { user, profile, loading } = useAuth()
  if (loading) return <p role="status" className="p-6 text-center">جارٍ التحميل…</p>
  if (!user || !profile) return <Navigate to={`/login?returnTo=${encodeURIComponent(path)}`} replace />
  if (profile.role !== 'student') return <Navigate to="/admin" replace />
  return (
    <div className="student-shell" dir="rtl">
      <aside className="student-sidebar" aria-label="قائمة الطالب">
        <Link className="student-brand" to={verbal ? VERBAL_GOLDEN_PATH : "/dashboard"} aria-label="العودة إلى لوحة الطالب"><img src="/admin/logo.png" alt="قدرات المغربي" /></Link>
        <nav className="student-nav student-nav--simulation">
          <Link className="student-nav-item" to={verbal ? VERBAL_GOLDEN_PATH : "/dashboard"}><span className="nav-icon"><BookOpen aria-hidden="true" /></span>{verbal ? "الأقسام الذهبية" : "لوحتي"}</Link>
          <Link className="student-nav-item" to={STUDENT_MISTAKES_PATH}><span className="nav-icon"><ListChecks aria-hidden="true" /></span>أخطائي</Link>
          <Link className="student-nav-item active" to={path} aria-current="page"><span className="nav-icon"><Timer aria-hidden="true" /></span>{GOLDEN_SIMULATION_LABEL}</Link>
          <Link className="student-nav-item" to={STUDENT_POINTS_PATH}><span className="nav-icon"><Trophy aria-hidden="true" /></span>{STUDENT_POINTS_LABEL}</Link>
        </nav>
      </aside>
      <main className="student-main space-y-5">
        <h1 className="text-3xl font-black text-brand-navy">{GOLDEN_SIMULATION_LABEL}{verbal ? ' · اللفظي' : ''}</h1>
        <Simulation key={user.id + path} verbal={verbal} studentId={user.id} />
      </main>
    </div>
  )
}
