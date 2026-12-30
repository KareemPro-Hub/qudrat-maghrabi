import VerbalQuestionImage from '../components/VerbalQuestionImage'
import { VERBAL_COURSE_ID } from '../lib/verbalQuizGroups'
import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, CheckCircle2, ClipboardList, History, Home, Play, RotateCcw, Trash2, XCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import ExplanationVideo from '../components/ExplanationVideo'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { STUDENT_MISTAKES_LABEL, STUDENT_MISTAKES_PATH } from '../lib/studentMistakes'

type Choice = 'a' | 'b' | 'c' | 'd'
const choiceLabels: Record<Choice, string> = { a: 'أ', b: 'ب', c: 'ج', d: 'د' }
const choices = Object.keys(choiceLabels) as Choice[]
const subjectLabels = { quantitative: 'الكمي', verbal: 'اللفظي' }
type Subject = keyof typeof subjectLabels
type StatusFilter = 'all' | 'pending' | 'corrected'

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
  quiz_id?: string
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

interface SectionGroup {
  key: string
  quizTitle: string
  courseId: string
  courseTitle: string
  subject: Subject
  questions: Mistake[]
}

const card = 'rounded-2xl border border-purple-100 bg-white p-4 sm:p-5'
const filterControl = 'rounded-xl border border-purple-200 bg-white px-3 py-2 text-brand-navy'
const dateFormat = new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short', calendar: 'gregory' })

function QuestionContent({ question }: { question: Question }) {
  const externalLink = question.link && /^https?:\/\//i.test(question.link) ? question.link : null
  return (
    <>
      <p className="font-bold leading-relaxed text-brand-navy">{question.text}</p>
      {question.image && (
        question.course_id === VERBAL_COURSE_ID ? <VerbalQuestionImage src={question.image} /> : <img
          className="mx-auto mt-3 max-h-[26rem] w-full rounded-xl border border-purple-100 bg-gray-50 object-contain"
          src={question.image}
          alt="صورة السؤال"
          loading="lazy"
        />
      )}
      {externalLink && (
        <a
          className="mt-3 inline-block font-semibold text-brand-purple underline"
          href={externalLink}
          target="_blank"
          rel="noreferrer"
        >
          {question.link_text || 'رابط السؤال'}
        </a>
      )}
    </>
  )
}

function MistakeBank() {
  const [items, setItems] = useState<Mistake[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [subject, setSubject] = useState<Subject | ''>('')
  const [course, setCourse] = useState('')
  const [search, setSearch] = useState('')
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set())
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
  const courses = new Map(
    all
      .filter((item) => !subject || item.subject === subject)
      .map((item) => [item.course_id, item.course_title]),
  )
  const term = search.trim().toLocaleLowerCase('ar')
  const filtered = all.filter((item) => {
    if (statusFilter === 'pending' && item.corrected) return false
    if (statusFilter === 'corrected' && !item.corrected) return false
    if (subject && item.subject !== subject) return false
    if (course && item.course_id !== course) return false
    if (term && ![item.course_title, item.quiz_title, item.text].some((t) => t.toLocaleLowerCase('ar').includes(term))) {
      return false
    }
    return true
  })

  // تصنيف الأخطاء تحت كل قسم مستقل (وليس قائمة منسدلة تحت بعض)
  const sectionGroups: SectionGroup[] = []
  const sectionMap = new Map<string, SectionGroup>()
  for (const item of filtered) {
    const key = item.quiz_id || `${item.course_id}:${item.quiz_title}`
    let group = sectionMap.get(key)
    if (!group) {
      group = {
        key,
        quizTitle: item.quiz_title,
        courseId: item.course_id,
        courseTitle: item.course_title,
        subject: item.subject,
        questions: [],
      }
      sectionMap.set(key, group)
      sectionGroups.push(group)
    }
    group.questions.push(item)
  }

  const remaining = all.filter((item) => !item.corrected).length
  const correctedCount = all.length - remaining
  const selectedIds = all.filter((item) => selected.has(item.id)).map((item) => item.id)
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

  async function startPracticeFor(ids: string[], key: string) {
    const uniqueIds = Array.from(new Set(ids))
    if (busyKey || uniqueIds.length === 0) return
    setBusyKey(key)
    setError('')
    const { data, error } = await supabase.rpc('start_mistake_practice', { p_question_ids: uniqueIds })
    setBusyKey(null)
    if (error || typeof data !== 'string') {
      setSelected(new Set())
      setReload((value) => value + 1)
      setError('تعذّر بدء التدريب. حدّثنا القائمة، حاول مرة أخرى.')
      return
    }
    setParams({ attempt: data })
  }

  async function deleteCorrected(ids: string[]) {
    const uniqueIds = Array.from(new Set(ids))
    if (uniqueIds.length === 0) return
    setDeletingIds((prev) => new Set([...prev, ...uniqueIds]))
    setError('')
    const { data, error } = await supabase.rpc('delete_corrected_mistakes', { p_question_ids: uniqueIds })
    setDeletingIds((prev) => {
      const next = new Set(prev)
      for (const id of uniqueIds) next.delete(id)
      return next
    })
    if (error) {
      setError('تعذّر حذف الأسئلة الآن. حاول مرة أخرى.')
      return
    }
    const deletedSet = new Set(uniqueIds)
    setItems((prev) => (prev ? prev.filter((item) => !deletedSet.has(item.id)) : prev))
    setSelected((prev) => {
      const next = new Set(prev)
      for (const id of uniqueIds) next.delete(id)
      return next
    })
    const removed = typeof data === 'number' ? data : uniqueIds.length
    toast.success(removed === 1 ? 'تم حذف السؤال من أخطائي' : `تم حذف ${removed} أسئلة من أخطائي`)
  }

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className={`${card} text-red-700`}>
          {error}{' '}
          {!items && (
            <button type="button" className="underline" onClick={() => { setError(''); setReload((v) => v + 1) }}>
              إعادة المحاولة
            </button>
          )}
        </p>
      )}
      {!items && !error && <p role="status">جارٍ تحميل أخطائك…</p>}
      {items && (
        <>
          <div className={`${card} flex flex-wrap items-center justify-between gap-3`} aria-label="حالة الأسئلة">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={statusFilter === 'all'}
                className={statusFilter === 'all' ? 'btn-primary px-4 py-2' : 'btn-outline px-4 py-2'}
                onClick={() => setStatusFilter('all')}
              >
                الكل ({all.length})
              </button>
              <button
                type="button"
                aria-pressed={statusFilter === 'pending'}
                className={statusFilter === 'pending' ? 'btn-primary px-4 py-2' : 'btn-outline px-4 py-2'}
                onClick={() => setStatusFilter('pending')}
              >
                تحتاج حل ({remaining})
              </button>
              <button
                type="button"
                aria-pressed={statusFilter === 'corrected'}
                className={statusFilter === 'corrected' ? 'btn-primary px-4 py-2' : 'btn-outline px-4 py-2'}
                onClick={() => setStatusFilter('corrected')}
              >
                تم النجاح فيها ({correctedCount})
              </button>
            </div>
            {remaining > 0 && (
              <button
                type="button"
                className="btn-primary inline-flex items-center gap-2 px-4 py-2 disabled:opacity-50"
                disabled={Boolean(busyKey)}
                onClick={() => void startPracticeFor(all.filter((i) => !i.corrected).map((i) => i.id), 'all-pending')}
              >
                <Play size={15} aria-hidden="true" />
                {busyKey === 'all-pending' ? 'جارٍ التجهيز…' : `حل كل الأخطاء (${remaining})`}
              </button>
            )}
          </div>

          <div className={`${card} grid gap-3 sm:grid-cols-3`}>
            <select
              aria-label="المسار"
              className={filterControl}
              value={subject}
              onChange={(event) => { setSubject(event.target.value as Subject | ''); setCourse('') }}
            >
              <option value="">كل المسارات</option>
              <option value="quantitative">الكمي</option>
              <option value="verbal">اللفظي</option>
            </select>
            <select
              aria-label="الدورة"
              className={filterControl}
              value={course}
              onChange={(event) => setCourse(event.target.value)}
            >
              <option value="">كل الدورات</option>
              {Array.from(courses, ([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
            <input
              type="search"
              aria-label="البحث في الأسئلة والأقسام"
              className={filterControl}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="ابحث باسم القسم أو السؤال"
            />
          </div>

          {(filtered.length > 0 || selectedIds.length > 0) && (
            <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
              <label className="flex cursor-pointer items-center gap-2 font-semibold text-brand-navy">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={(event) => updateSelection(filtered.map(({ id }) => id), event.target.checked)}
                  disabled={!filtered.length || Boolean(busyKey)}
                />
                تحديد كل الأسئلة الظاهرة
              </label>
              <div className="flex flex-wrap items-center gap-3">
                {selectedIds.length > 0 && (
                  <button type="button" className="text-sm font-bold text-brand-purple underline" onClick={() => setSelected(new Set())}>
                    إلغاء التحديد
                  </button>
                )}
                <button
                  type="button"
                  className="btn-primary px-4 py-2 disabled:opacity-50"
                  disabled={!selectedIds.length || Boolean(busyKey)}
                  onClick={() => void startPracticeFor(selectedIds, 'custom')}
                >
                  {busyKey === 'custom' ? 'جارٍ تجهيز الاختبار…' : `حل الأسئلة المحددة (${selectedIds.length})`}
                </button>
              </div>
            </div>
          )}

          {sectionGroups.length === 0 && (
            <p className={card}>
              {all.length === 0
                ? 'هنا هتظهر أخطاؤك مصنّفة تحت كل قسم بعد ما تحل الاختبارات.'
                : 'لا توجد أسئلة تطابق الاختيارات الحالية.'}
            </p>
          )}

          {sectionGroups.map((section) => {
            const pendingInSection = section.questions.filter((q) => !q.corrected)
            const correctedInSection = section.questions.filter((q) => q.corrected)
            const practiceTargets = pendingInSection.length > 0 ? pendingInSection : section.questions
            const practiceKey = `section:${section.key}`
            const sectionDeleting = correctedInSection.some((q) => deletingIds.has(q.id))

            return (
              <section key={section.key} className="rounded-2xl border border-purple-200/80 bg-white shadow-sm overflow-hidden">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-100 bg-purple-50/70 px-4 py-4 sm:px-5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-black text-brand-navy">{section.quizTitle}</h2>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-brand-purple border border-purple-200">
                        {section.courseTitle}
                      </span>
                      <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-bold text-brand-navy">
                        {subjectLabels[section.subject]}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-gray-600">
                      {pendingInSection.length > 0 && (
                        <span className="text-red-700">{pendingInSection.length} تحتاج حل</span>
                      )}
                      {pendingInSection.length > 0 && correctedInSection.length > 0 && ' · '}
                      {correctedInSection.length > 0 && (
                        <span className="text-green-700">{correctedInSection.length} تم النجاح فيها</span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm disabled:opacity-50"
                      disabled={Boolean(busyKey)}
                      onClick={() => void startPracticeFor(practiceTargets.map((q) => q.id), practiceKey)}
                    >
                      <Play size={15} aria-hidden="true" />
                      {busyKey === practiceKey
                        ? 'جارٍ التجهيز…'
                        : pendingInSection.length > 0
                          ? `ابدأ حل أخطاء القسم (${pendingInSection.length})`
                          : `إعادة حل أسئلة القسم (${section.questions.length})`}
                    </button>

                    {correctedInSection.length > 0 && (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                        disabled={sectionDeleting}
                        onClick={() => void deleteCorrected(correctedInSection.map((q) => q.id))}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        {sectionDeleting ? 'جارٍ الحذف…' : `حذف الأسئلة الناجحة (${correctedInSection.length})`}
                      </button>
                    )}
                  </div>
                </header>

                <div className="divide-y divide-purple-100">
                  {section.questions.map((question, idx) => {
                    const isDeleting = deletingIds.has(question.id)
                    const singleKey = `single:${question.id}`
                    return (
                      <article key={question.id} className="p-4 sm:p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              aria-label={`اختيار السؤال ${idx + 1} في ${section.quizTitle}`}
                              checked={selected.has(question.id)}
                              onChange={(event) => updateSelection([question.id], event.target.checked)}
                              disabled={Boolean(busyKey) || isDeleting}
                            />
                            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-purple-100 px-1.5 text-xs font-black text-brand-purple">
                              {idx + 1}
                            </span>
                            {question.corrected ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800">
                                <CheckCircle2 size={13} aria-hidden="true" />
                                تم النجاح فيه
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                                <XCircle size={13} aria-hidden="true" />
                                يحتاج حل
                              </span>
                            )}
                          </label>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              className="btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold disabled:opacity-50"
                              disabled={Boolean(busyKey) || isDeleting}
                              onClick={() => void startPracticeFor([question.id], singleKey)}
                            >
                              <RotateCcw size={13} aria-hidden="true" />
                              {busyKey === singleKey ? 'جارٍ الفتح…' : question.corrected ? 'إعادة الحل' : 'حل السؤال'}
                            </button>

                            {question.corrected && (
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
                                disabled={isDeleting}
                                onClick={() => void deleteCorrected([question.id])}
                              >
                                <Trash2 size={13} aria-hidden="true" />
                                {isDeleting ? 'جارٍ الحذف…' : 'حذف من أخطائي'}
                              </button>
                            )}
                          </div>
                        </div>

                        <QuestionContent question={question} />
                      </article>
                    )
                  })}
                </div>
              </section>
            )
          })}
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
          <p className="font-bold text-brand-navy">
            {attempt.submitted_at ? `النتيجة ${attempt.score} من ${attempt.total}` : `تدريب من ${attempt.total} سؤال`}
          </p>
          <p className="mt-1 text-sm text-gray-600">
            {dateFormat.format(new Date(attempt.submitted_at || attempt.created_at))}
          </p>
          <Link className="mt-3 inline-block font-bold text-brand-purple underline" to={`?attempt=${attempt.id}`}>
            {attempt.submitted_at ? 'عرض التقرير' : 'متابعة الحل'}
          </Link>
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
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set())
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set())
  const [video, setVideo] = useState<{ videoId: string; courseId: string; sessionToken: string } | null>(null)
  const [, setParams] = useSearchParams()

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

  async function deleteSucceeded(ids: string[]) {
    const uniqueIds = Array.from(new Set(ids)).filter((qid) => !deletedIds.has(qid))
    if (uniqueIds.length === 0) return
    setDeletingIds((prev) => new Set([...prev, ...uniqueIds]))
    const { data, error } = await supabase.rpc('delete_corrected_mistakes', { p_question_ids: uniqueIds })
    setDeletingIds((prev) => {
      const next = new Set(prev)
      for (const qid of uniqueIds) next.delete(qid)
      return next
    })
    if (error) {
      toast.error('تعذّر حذف السؤال الآن. حاول مرة أخرى.')
      return
    }
    setDeletedIds((prev) => new Set([...prev, ...uniqueIds]))
    const removed = typeof data === 'number' ? data : uniqueIds.length
    toast.success(removed === 1 ? 'تم حذف السؤال من أخطائي' : `تم حذف ${removed} أسئلة من أخطائي`)
  }

  async function retryWrong(ids: string[]) {
    if (busy || ids.length === 0) return
    setBusy(true)
    setError('')
    const { data, error } = await supabase.rpc('start_mistake_practice', { p_question_ids: ids })
    setBusy(false)
    if (error || typeof data !== 'string') {
      toast.error('تعذّر بدء إعادة المحاولة الآن.')
      return
    }
    setAnswers({})
    setPosition(0)
    setParams({ attempt: data })
  }

  async function play(question: ReviewedQuestion) {
    if (!question.video_id) return
    const { data } = await supabase.auth.getSession()
    setVideo({ videoId: question.video_id, courseId: question.course_id, sessionToken: data.session?.access_token || '' })
  }

  if (!attempt) return error ? <p role="alert" className={card}>{error}</p> : <p role="status">جارٍ تحميل الاختبار…</p>

  if (attempt.submitted_at) {
    const reviewedItems = attempt.items as ReviewedQuestion[]
    const correctIds = reviewedItems.filter((q) => q.correct).map((q) => q.id)
    const remainingCorrectToDelete = correctIds.filter((qid) => !deletedIds.has(qid))
    const wrongIds = reviewedItems.filter((q) => !q.correct).map((q) => q.id)
    const bulkDeleting = remainingCorrectToDelete.some((qid) => deletingIds.has(qid))

    return (
      <div className="space-y-4">
        <section className={`${card} space-y-3`}>
          <h2 className="text-xl font-black text-brand-navy">نتيجتك {attempt.score} من {attempt.total}</h2>
          {correctIds.length > 0 && (
            <div className="rounded-xl border border-green-200 bg-green-50 p-3.5 text-sm text-green-900 space-y-2.5">
              <p className="font-bold">
                أحسنت! نجحت في {correctIds.length} {correctIds.length === 1 ? 'سؤال' : 'أسئلة'} — تقدر تحذفها من قائمة «أخطائي» أو تحتفظ بها للمراجعة لاحقًا.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {remainingCorrectToDelete.length > 0 ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                    disabled={bulkDeleting}
                    onClick={() => void deleteSucceeded(remainingCorrectToDelete)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    {bulkDeleting ? 'جارٍ الحذف…' : `حذف الأسئلة التي نجحت فيها (${remainingCorrectToDelete.length})`}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-green-800">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    تم حذف الأسئلة الناجحة من أخطائي
                  </span>
                )}
                <Link className="btn-outline px-3.5 py-2 text-xs font-bold" to={STUDENT_MISTAKES_PATH}>
                  الاحتفاظ بالباقي والعودة إلى أخطائي
                </Link>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link className="font-bold text-brand-purple underline" to={STUDENT_MISTAKES_PATH}>
              العودة إلى أخطائي
            </Link>
            {wrongIds.length > 0 && (
              <button
                type="button"
                className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm disabled:opacity-50"
                disabled={busy}
                onClick={() => void retryWrong(wrongIds)}
              >
                <RotateCcw size={15} aria-hidden="true" />
                إعادة حل الأخطاء المتبقية ({wrongIds.length})
              </button>
            )}
          </div>
        </section>

        <h2 className="text-xl font-bold text-brand-navy">مراجعة الإجابات</h2>
        {attempt.items.length < attempt.total && (
          <p className={card}>بعض الأسئلة لم تعد متاحة ضمن اشتراكك الحالي.</p>
        )}
        {reviewedItems.map((question) => {
          const isDeleted = deletedIds.has(question.id)
          const isDeleting = deletingIds.has(question.id)
          return (
            <article key={question.id} className={card}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className={`flex items-center gap-2 font-bold ${question.correct ? 'text-green-700' : 'text-red-700'}`}>
                  {question.correct ? <CheckCircle2 aria-hidden="true" /> : <XCircle aria-hidden="true" />}
                  {question.correct ? 'إجابة صحيحة' : 'إجابة خاطئة'}
                </p>
                {question.correct && (
                  isDeleted ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600">
                      تم حذفه من أخطائي
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                      disabled={isDeleting}
                      onClick={() => void deleteSucceeded([question.id])}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      {isDeleting ? 'جارٍ الحذف…' : 'حذف من أخطائي'}
                    </button>
                  )
                )}
              </div>
              <QuestionContent question={question} />
              <p className="mt-3">
                إجابتك: <b>{choiceLabels[question.selected]}</b> · الصحيحة:{' '}
                <b>
                  {choiceLabels[question.answer]}{' '}
                  {question.options[question.answer] !== choiceLabels[question.answer] && question.options[question.answer]}
                </b>
              </p>
              {question.explanation && (
                <p className="mt-2 whitespace-pre-wrap text-gray-700">{question.explanation}</p>
              )}
              {question.video_id && (
                <button
                  type="button"
                  className="btn-outline mt-3 inline-flex items-center gap-2 px-4 py-2"
                  onClick={() => void play(question)}
                >
                  <Play aria-hidden="true" /> شرح الإجابة
                </button>
              )}
            </article>
          )
        })}
        {video && <ExplanationVideo {...video} watermark={email} onClose={() => setVideo(null)} />}
      </div>
    )
  }

  if (attempt.items.length !== attempt.total) {
    return (
      <p role="alert" className={card}>
        بعض أسئلة التدريب لم تعد متاحة. يمكنك بدء اختبار جديد من قائمة أخطائك.
      </p>
    )
  }

  const current = attempt.items[position]
  const answered = Object.keys(answers).length
  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold text-brand-navy">
            السؤال {position + 1} من {attempt.total} · أُجيب عن {answered}
          </p>
          {attempt.total > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {attempt.items.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPosition(idx)}
                  className={`h-8 min-w-8 rounded-lg px-2 text-xs font-black transition-all ${
                    idx === position
                      ? 'gradient-bg text-white'
                      : answers[item.id]
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                  }`}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>
        <progress className="mt-3 w-full accent-purple-700" max={attempt.total} value={answered} aria-label="تقدّم الاختبار" />
      </div>

      <article className={card}>
        <QuestionContent question={current} />
        <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">الإجابة</legend>
          {choices.map((choice) => (
            <label
              key={choice}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors ${
                answers[current.id] === choice
                  ? 'border-purple-500 bg-purple-50'
                  : 'border-purple-100 hover:border-purple-300'
              }`}
            >
              <input
                type="radio"
                name={current.id}
                checked={answers[current.id] === choice}
                onChange={() => setAnswers((previous) => ({ ...previous, [current.id]: choice }))}
              />
              <b>{choiceLabels[choice]}</b>
              {current.options[choice] !== choiceLabels[choice] && current.options[choice]}
            </label>
          ))}
        </fieldset>
      </article>

      <div className="flex flex-wrap items-center gap-2">
        {attempt.total > 1 && (
          <>
            <button
              type="button"
              className="btn-outline px-4 py-2 disabled:opacity-50"
              disabled={position === 0 || busy}
              onClick={() => setPosition((value) => value - 1)}
            >
              السابق
            </button>
            <button
              type="button"
              className="btn-outline px-4 py-2 disabled:opacity-50"
              disabled={position === attempt.total - 1 || busy}
              onClick={() => setPosition((value) => value + 1)}
            >
              التالي
            </button>
          </>
        )}
        <button
          type="button"
          className="btn-primary px-4 py-2 disabled:opacity-50"
          disabled={answered !== attempt.total || busy}
          onClick={() => void submit()}
        >
          {busy ? 'جارٍ الحفظ…' : 'إنهاء وعرض النتيجة'}
        </button>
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
        <Link className="student-brand" to="/dashboard" aria-label="العودة إلى رئيسية لوحة الطالب">
          <img src="/admin/logo.png" alt="قدرات المغربي" />
        </Link>
        <nav className="student-nav student-nav--mistakes">
          <Link className="student-nav-item" to="/dashboard">
            <span className="nav-icon"><Home aria-hidden="true" /></span>
            الرئيسية
          </Link>
          <Link
            className={`student-nav-item${!showingHistory && !attemptId ? ' active' : ''}`}
            to={STUDENT_MISTAKES_PATH}
            aria-current={!showingHistory && !attemptId ? 'page' : undefined}
          >
            <span className="nav-icon"><ClipboardList aria-hidden="true" /></span>
            {STUDENT_MISTAKES_LABEL}
          </Link>
          <Link
            className={`student-nav-item${showingHistory ? ' active' : ''}`}
            to="?tab=history"
            aria-current={showingHistory ? 'page' : undefined}
          >
            <span className="nav-icon"><History aria-hidden="true" /></span>
            اختبارات الأخطاء
          </Link>
        </nav>
      </aside>
      <main className="student-main space-y-5">
        <header>
          {attemptId && (
            <Link className="mb-3 inline-flex items-center gap-2 font-semibold text-brand-purple" to={STUDENT_MISTAKES_PATH}>
              <ArrowRight size={18} aria-hidden="true" /> العودة إلى أخطائي
            </Link>
          )}
          <h1 className="text-3xl font-black text-brand-navy">
            {attemptId ? 'اختبار الأخطاء' : showingHistory ? 'اختبارات الأخطاء' : STUDENT_MISTAKES_LABEL}
          </h1>
        </header>
        {attemptId ? (
          <MistakeAttempt key={`${user.id}:${attemptId}`} id={attemptId} email={user.email || ''} />
        ) : showingHistory ? (
          <MistakeHistory key={user.id} />
        ) : (
          <MistakeBank key={user.id} />
        )}
      </main>
    </div>
  )
}
