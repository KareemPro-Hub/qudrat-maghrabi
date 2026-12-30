import { Fragment, useEffect, useState } from 'react'
import { Plus, Trash2, Eye, EyeOff, ChevronDown, ChevronUp, Upload, X, ExternalLink, Clock, CheckCircle2, PlayCircle, Pencil, Bell, Video } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { sendMobilePush } from '../../lib/pushNotifications'
import toast from 'react-hot-toast'
import { useAuth } from '../../hooks/useAuth'
import { Link } from 'react-router-dom'
import { GOLDEN_SECTIONS_ADMIN_PATH, GOLDEN_SECTIONS_COURSE_ID } from '../../lib/goldenSections'
import { SectionToolbar, StatusBadge, TagBadge, Spinner, EmptyState, Modal } from '../../components/admin/lightKit'
import { isVerbalGolden } from '../../lib/verbalQuizGroups'
import { useAdminScope, subjectLabel } from '../../components/admin/AdminScopeContext'

const CLOUDINARY_CLOUD = 'dzgfvs0gi'
const CLOUDINARY_PRESET = 'qudrat_thumbnails'

const BUNNY_UUID_RE = /[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}/

function extractBunnyVideoId(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const match = trimmed.match(BUNNY_UUID_RE)
  return match ? match[0].toLowerCase() : trimmed
}

const optionLabels: Record<string, string> = { a: 'أ', b: 'ب', c: 'ج', d: 'د' }
const emptyQuiz = { title: '', course_id: '', lesson_id: '', description: '', total_marks: 10, pass_marks: 6, time_limit_minutes: '', section_video_id: '' }
const emptyQ = { question_text: '', option_a: 'أ', option_b: 'ب', option_c: 'ج', option_d: 'د', correct_answer: 'a', marks: 1, explanation: '', explanation_video_id: '', question_image_url: '', question_link_url: '', question_link_text: '' }

function usePreviewDialog(onClose: () => void) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', handleKeyDown) }
  }, [onClose])
}

function QuestionPreview({ question, onClose }: { question: typeof emptyQ; onClose: () => void }) {
  usePreviewDialog(onClose)

  return (
    <div className="question-preview-overlay" role="dialog" aria-modal="true" aria-labelledby="question-preview-title" onMouseDown={onClose}>
      <section className="question-preview-modal" onMouseDown={(event) => event.stopPropagation()}>
        <header className="question-preview-header">
          <div><span>معاينة الطالب</span><h3 id="question-preview-title">شكل السؤال قبل الحفظ</h3></div>
          <button type="button" onClick={onClose} aria-label="إغلاق المعاينة"><X size={19} /></button>
        </header>
        <div className="question-preview-canvas">
          <div className="question-preview-progress"><span>0/1 أُجيب عليها</span><span>السؤال 1 من 1</span></div>
          <div className="question-preview-progress-bar"><i /></div>
          <article className="question-preview-card">
            <p className="question-preview-text">
              <span>1.</span>{question.question_text?.trim() || 'سيظهر نص السؤال هنا كما يراه الطالب.'}
            </p>
            {question.question_image_url && (
              <figure className="question-preview-image"><img src={question.question_image_url} alt="معاينة صورة السؤال" /></figure>
            )}
            {question.question_link_url && (
              <a className="question-preview-link" href={question.question_link_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />{question.question_link_text || question.question_link_url}</a>
            )}
            <div className="question-preview-options">
              {(['a', 'b', 'c', 'd'] as const).map((opt) => {
                const value = question[`option_${opt}`]
                return (
                  <div key={opt} className="question-preview-option">
                    <b>{optionLabels[opt]}</b>
                    {value && value !== optionLabels[opt] && <span>{value}</span>}
                  </div>
                )
              })}
            </div>
          </article>
          <p className="question-preview-note">هذه المعاينة لا تحفظ السؤال. الصورة تظهر كاملة داخل المساحة نفسها المستخدمة عند الطالب.</p>
        </div>
      </section>
    </div>
  )
}

function QuizPreview({ quiz, questions, onClose }: { quiz: any; questions: any[]; onClose: () => void }) {
  const [current, setCurrent] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  usePreviewDialog(onClose)

  const question = questions[current]
  const answered = Object.keys(answers).length
  const progress = ((current + 1) / questions.length) * 100

  return (
    <div className="question-preview-overlay" role="dialog" aria-modal="true" aria-labelledby="quiz-preview-title" onMouseDown={onClose}>
      <section className="question-preview-modal quiz-preview-modal" onMouseDown={(event) => event.stopPropagation()}>
        <header className="question-preview-header">
          <div><span>معاينة الاختبار كاملًا</span><h3 id="quiz-preview-title">{quiz.title}</h3></div>
          <button type="button" onClick={onClose} aria-label="إغلاق معاينة الاختبار"><X size={19} /></button>
        </header>

        <div className="question-preview-canvas">
          <div className="quiz-preview-summary">
            <div><h4>{quiz.title}</h4><p>{questions.length} سؤال · الدرجة الكاملة {quiz.total_marks}</p></div>
            {quiz.time_limit_minutes && <span><Clock size={14} /> {quiz.time_limit_minutes} دقيقة</span>}
          </div>

          <div className="question-preview-progress"><span>{answered}/{questions.length} أُجيب عليها</span><span>السؤال {current + 1} من {questions.length}</span></div>
          <div className="question-preview-progress-bar"><i style={{ width: `${progress}%` }} /></div>

          <article className="question-preview-card">
            <p className="question-preview-text"><span>{current + 1}.</span>{question.question_text}</p>
            {question.question_image_url && (
              <figure className="question-preview-image"><img src={question.question_image_url} alt="صورة السؤال" /></figure>
            )}
            {question.question_link_url && (
              <a className="question-preview-link" href={question.question_link_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />{question.question_link_text || question.question_link_url}</a>
            )}
            <div className="question-preview-options">
              {(['a', 'b', 'c', 'd'] as const).map((opt) => {
                const value = question[`option_${opt}`]
                const selected = answers[question.id] === opt
                return (
                  <button
                    type="button"
                    key={opt}
                    className={`question-preview-option${selected ? ' selected' : ''}`}
                    onClick={() => setAnswers((previous) => ({ ...previous, [question.id]: opt }))}
                  >
                    <b>{optionLabels[opt]}</b>
                    {value && value !== optionLabels[opt] && <span>{value}</span>}
                    {selected && <CheckCircle2 size={18} />}
                  </button>
                )
              })}
            </div>
          </article>

          <nav className="quiz-preview-navigation" aria-label="التنقل بين أسئلة المعاينة">
            <button type="button" className="ghost-button" disabled={current === 0} onClick={() => setCurrent((value) => value - 1)}>السابق</button>
            <div className="quiz-preview-numbers">
              {questions.map((item, index) => (
                <button
                  type="button"
                  key={item.id}
                  className={`${index === current ? 'current' : ''}${answers[item.id] ? ' answered' : ''}`}
                  onClick={() => setCurrent(index)}
                  aria-label={`السؤال ${index + 1}`}
                >{index + 1}</button>
              ))}
            </div>
            {current < questions.length - 1 ? (
              <button type="button" className="primary-admin" onClick={() => setCurrent((value) => value + 1)}>التالي</button>
            ) : (
              <button type="button" className="primary-admin" onClick={onClose}>إنهاء المعاينة</button>
            )}
          </nav>
          <p className="question-preview-note">وضع تجريبي فقط؛ لا تُحفظ الإجابات ولا تُسجل محاولة للطالب.</p>
        </div>
      </section>
    </div>
  )
}

export default function AdminQuizzes({ golden = false }: { golden?: boolean }) {
  const { user, profile } = useAuth()
  const { scope, ownSubject, isPlatformOwner, isVerbalStaff, isOwnerVerbalReadOnly, canMutateSubject } = useAdminScope()
  const subject = ownSubject
  const isVerbal = isVerbalStaff
  const isAllView = !golden && scope === 'all'
  const isQuizManager = profile?.role === 'quiz_manager'
  const canOpenGoldenSections = !golden && scope !== 'verbal' && canMutateSubject('quantitative')
    && (profile?.role === 'admin' || profile?.role === 'teacher' || isQuizManager)
  const [onlyVerbalGolden, setOnlyVerbalGolden] = useState(false)
  const [quizzes, setQuizzes] = useState<any[]>([])
  const [courses, setCourses] = useState<any[]>([])
  const [lessons, setLessons] = useState<any[]>([])
  const [attempts, setAttempts] = useState<Record<string, { count: number; avg: number }>>({})
  const [loading, setLoading] = useState(true)
  const [showQuizModal, setShowQuizModal] = useState(false)
  const [showQModal, setShowQModal] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [questions, setQuestions] = useState<Record<string, any[]>>({})
  const initialQuiz = golden ? { ...emptyQuiz, course_id: GOLDEN_SECTIONS_COURSE_ID } : emptyQuiz
  const [quizForm, setQuizForm] = useState(initialQuiz)
  const [qForm, setQForm] = useState(emptyQ)
  const [saving, setSaving] = useState(false)
  const [uploadingQImage, setUploadingQImage] = useState(false)
  const [previewQuestion, setPreviewQuestion] = useState<typeof emptyQ | null>(null)
  const [previewQuiz, setPreviewQuiz] = useState<{ quiz: any; questions: any[] } | null>(null)
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null)
  const [editQuizId, setEditQuizId] = useState<string | null>(null)
  const [editQuestion, setEditQuestion] = useState<any | null>(null)
  const [videoQuiz, setVideoQuiz] = useState<any | null>(null)
  const [sectionVideoDraft, setSectionVideoDraft] = useState('')
  const [verifyingVideo, setVerifyingVideo] = useState(false)

  useEffect(() => { fetchAll() }, [golden, scope, subject])

  function openNewQuiz() {
    setQuizForm(initialQuiz)
    setLessons([])
    setQForm(emptyQ)
    setShowQuizModal(true)
  }

  async function fetchAll() {
    setLoading(true)
    const quizQuery = supabase.from('quizzes').select('*, courses!inner(title, subject)')
    if (golden) {
      quizQuery.eq('courses.subject', 'quantitative').eq('course_id', GOLDEN_SECTIONS_COURSE_ID)
    } else {
      if (scope !== 'all') quizQuery.eq('courses.subject', scope)
      quizQuery.neq('course_id', GOLDEN_SECTIONS_COURSE_ID)
    }
    const coursesQuery = supabase.from('courses').select('id, title, parent_course_id, subject').order('title')
    if (golden) coursesQuery.eq('subject', 'quantitative')
    else if (!isPlatformOwner) coursesQuery.eq('subject', subject)
    else if (scope !== 'all') coursesQuery.eq('subject', scope)

    const [{ data: q, error }, { data: allCourses }] = await Promise.all([
      quizQuery.order('created_at', { ascending: golden }).order('id'),
      coursesQuery,
    ])
    if (error) toast.error('تعذّر تحميل قائمة الاختبارات')
    setQuizzes(q || [])
    // الكورس الأب (زي «دورة القدرات») مجرد حاوية للكورسات المتفرّعة منه، والاختبار
    // لازم يترتبط بكورس فيه محتوى فعلي — فبنشيله من قائمة الاختيار.
    const courseList = allCourses || []
    const parentIds = new Set(
      courseList.map((c: any) => c.parent_course_id).filter(Boolean) as string[],
    )
    setCourses(courseList.filter((c: any) => !parentIds.has(c.id) && ((c.id === GOLDEN_SECTIONS_COURSE_ID) === golden)))
    setAttempts({})

    if (q && q.length) {
      const { data: results } = await supabase.from('quiz_results').select('quiz_id, score, total_marks').in('quiz_id', q.map((x: any) => x.id))
      const agg: Record<string, { count: number; sum: number }> = {}
      ;(results || []).forEach((r: any) => {
        if (!agg[r.quiz_id]) agg[r.quiz_id] = { count: 0, sum: 0 }
        agg[r.quiz_id].count++
        agg[r.quiz_id].sum += r.total_marks ? (r.score / r.total_marks) * 100 : 0
      })
      const attemptsMap: Record<string, { count: number; avg: number }> = {}
      Object.keys(agg).forEach((qid) => { attemptsMap[qid] = { count: agg[qid].count, avg: Math.round(agg[qid].sum / agg[qid].count) } })
      setAttempts(attemptsMap)
    }
    setLoading(false)
  }

  async function fetchQuestions(quizId: string) {
    const { data, error } = await supabase.from('quiz_questions').select('*').eq('quiz_id', quizId).order('order_index')
    if (error) {
      toast.error('تعذر تحميل أسئلة الاختبار')
      return null
    }
    setQuestions((prev) => ({ ...prev, [quizId]: data || [] }))
    return data || []
  }

  async function fetchLessons(courseId: string) {
    const { data } = await supabase.from('lessons').select('id, title').eq('course_id', courseId).order('order_index')
    setLessons(data || [])
  }

  function quizValues() {
    const { section_video_id, ...values } = quizForm
    return {
      ...values,
      lesson_id: values.lesson_id || null,
      time_limit_minutes: values.time_limit_minutes ? Number(values.time_limit_minutes) : null,
      ...(golden ? { section_video_id: extractBunnyVideoId(section_video_id) || null } : {}),
    }
  }

  async function verifyBunnyVideo(rawId: string) {
    const cleanId = extractBunnyVideoId(rawId)
    if (!cleanId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(cleanId)) {
      toast.error('اكتب رقم فيديو Bunny صحيح (UUID)')
      return
    }
    setVerifyingVideo(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/bunny-video-info', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ videoId: cleanId }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.error || 'تعذّر التحقق من الفيديو على Bunny')
      } else {
        const durText = json.duration_minutes ? ` (المدة ~${json.duration_minutes} دقيقة)` : ''
        toast.success(`الفيديو موجود وجاهز على Bunny ✅${durText}`)
      }
    } catch {
      toast.error('تعذّر الاتصال بخدمة التحقق من الفيديو')
    } finally {
      setVerifyingVideo(false)
    }
  }

  function openSectionVideoModal(quiz: any) {
    setVideoQuiz(quiz)
    setSectionVideoDraft(quiz.section_video_id || '')
  }

  async function handleSaveSectionVideo(e: React.FormEvent) {
    e.preventDefault()
    if (!videoQuiz) return
    const cleanId = extractBunnyVideoId(sectionVideoDraft)
    if (cleanId && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(cleanId)) {
      toast.error('صيغة رقم فيديو Bunny غير صحيحة')
      return
    }
    setSaving(true)
    const { error } = await supabase
      .from('quizzes')
      .update({ section_video_id: cleanId || null })
      .eq('id', videoQuiz.id)
    if (error) {
      toast.error(error.code === '23505' ? 'الفيديو الكامل مرتبط بقسم آخر' : 'حدث خطأ أثناء حفظ فيديو الشرح')
      setSaving(false)
      return
    }
    toast.success(cleanId ? `تم حفظ فيديو شرح «${videoQuiz.title}» ✅` : `تمت إزالة فيديو شرح «${videoQuiz.title}»`)
    setVideoQuiz(null)
    setSectionVideoDraft('')
    fetchAll()
    setSaving(false)
  }

  const sectionVideoField = golden && (
    <label>فيديو شرح القسم الكامل (رقم فيديو Bunny أو رابطه)
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          value={quizForm.section_video_id}
          onChange={(e) => setQuizForm({ ...quizForm, section_video_id: extractBunnyVideoId(e.target.value) })}
          pattern="[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"
          placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          dir="ltr"
          style={{ flex: 1 }}
        />
        <button
          type="button"
          className="row-action"
          disabled={verifyingVideo || !quizForm.section_video_id.trim()}
          onClick={() => void verifyBunnyVideo(quizForm.section_video_id)}
        >
          {verifyingVideo ? 'جاري التحقق...' : 'تحقق'}
        </button>
      </div>
    </label>
  )

  async function handleSaveQuiz(e: React.FormEvent) {
    e.preventDefault()
    if (!quizForm.title || !quizForm.course_id) return toast.error('عنوان الاختبار والكورس مطلوبان')
    if (!qForm.question_text) return toast.error('يرجى تعبئة نص السؤال الأول')
    setSaving(true)
    const { data: newQuiz, error } = await supabase
      .from('quizzes')
      .insert(quizValues())
      .select('id')
      .single()
    if (error || !newQuiz) { toast.error('حدث خطأ أثناء إنشاء الاختبار'); setSaving(false); return }
    const { error: qError } = await supabase.from('quiz_questions').insert({ ...qForm, quiz_id: newQuiz.id, order_index: 0, created_by: user?.id })
    if (qError) toast.error('تم إنشاء الاختبار، لكن حدث خطأ أثناء حفظ السؤال — أضفه يدويًا من زر "+ سؤال"')
    else toast.success('تم إضافة الاختبار والسؤال الأول ✅')
    setShowQuizModal(false)
    setQuizForm(emptyQuiz)
    setQForm(emptyQ)
    fetchAll()
    setSaving(false)
  }

  function openEditQuiz(quiz: any) {
    setQuizForm({
      title: quiz.title || '',
      course_id: quiz.course_id || '',
      lesson_id: quiz.lesson_id || '',
      section_video_id: quiz.section_video_id || '',
      description: quiz.description || '',
      total_marks: quiz.total_marks ?? 10,
      pass_marks: quiz.pass_marks ?? 6,
      time_limit_minutes: quiz.time_limit_minutes ?? '',
    })
    if (quiz.course_id) fetchLessons(quiz.course_id)
    setEditQuizId(quiz.id)
  }

  async function handleUpdateQuiz(e: React.FormEvent) {
    e.preventDefault()
    if (!quizForm.title || !quizForm.course_id) return toast.error('عنوان الاختبار والكورس مطلوبان')
    setSaving(true)
    const { error } = await supabase
      .from('quizzes')
      .update(quizValues())
      .eq('id', editQuizId)
    if (error) {
      toast.error(error.code === '23505' && golden ? 'الفيديو الكامل مرتبط بقسم آخر' : 'حدث خطأ أثناء تعديل الاختبار')
      setSaving(false)
      return
    }
    toast.success('تم تعديل الاختبار ✅')
    setEditQuizId(null)
    setQuizForm(emptyQuiz)
    fetchAll()
    setSaving(false)
  }

  async function uploadQuestionImageFile(file: File) {
    setUploadingQImage(true)
    try {
      const data = new FormData()
      data.append('file', file)
      data.append('upload_preset', CLOUDINARY_PRESET)
      const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/image/upload`, { method: 'POST', body: data })
      const json = await res.json()
      if (json.secure_url) { setQForm((f) => ({ ...f, question_image_url: json.secure_url })); toast.success('تم رفع الصورة ✅') }
      else toast.error('فشل رفع الصورة')
    } catch {
      toast.error('فشل رفع الصورة')
    } finally {
      setUploadingQImage(false)
    }
  }

  async function handleQuestionImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    await uploadQuestionImageFile(file)
  }

  // لصق صورة من الحافظة مباشرة (Ctrl+V / Cmd+V) بدل ما المشرف يحفظها على
  // الجهاز الأول ويرفعها يدويًا. لو اللي متلصق نص عادي، بنسيبه يتلصق طبيعي.
  function handleQuestionImagePaste(e: React.ClipboardEvent) {
    if (uploadingQImage) return
    const items = Array.from(e.clipboardData?.items || [])
    const imageItem = items.find((item) => item.type.startsWith('image/'))
    if (!imageItem) return
    const file = imageItem.getAsFile()
    if (!file) return
    e.preventDefault()
    void uploadQuestionImageFile(file)
  }

  async function handleSaveQuestion(e: React.FormEvent) {
    e.preventDefault()
    if (!qForm.question_text) return toast.error('يرجى تعبئة نص السؤال')
    setSaving(true)
    const questionsCount = questions[showQModal!]?.length || 0
    const { error } = await supabase.from('quiz_questions').insert({ ...qForm, quiz_id: showQModal, order_index: questionsCount, created_by: user?.id })
    if (error) toast.error('حدث خطأ')
    else { toast.success('تمت إضافة السؤال ✅'); setQForm(emptyQ); fetchQuestions(showQModal!) }
    setSaving(false)
  }

  async function deleteQuestion(id: string, quizId: string) {
    if (!confirm('حذف السؤال ؟')) return
    await supabase.from('quiz_questions').delete().eq('id', id)
    fetchQuestions(quizId)
  }

  function openEditQuestion(q: any) {
    setQForm({
      question_text: q.question_text || '',
      option_a: q.option_a || 'أ',
      option_b: q.option_b || 'ب',
      option_c: q.option_c || 'ج',
      option_d: q.option_d || 'د',
      correct_answer: q.correct_answer || 'a',
      marks: q.marks ?? 1,
      explanation: q.explanation || '',
      explanation_video_id: q.explanation_video_id || '',
      question_image_url: q.question_image_url || '',
      question_link_url: q.question_link_url || '',
      question_link_text: q.question_link_text || '',
    })
    setEditQuestion(q)
  }

  async function handleUpdateQuestion(e: React.FormEvent) {
    e.preventDefault()
    if (!qForm.question_text) return toast.error('يرجى تعبئة نص السؤال')
    setSaving(true)
    const { error } = await supabase.from('quiz_questions').update({ ...qForm }).eq('id', editQuestion.id)
    if (error) toast.error('حدث خطأ أثناء تعديل السؤال')
    else { toast.success('تم تعديل السؤال ✅'); fetchQuestions(editQuestion.quiz_id) }
    setEditQuestion(null)
    setQForm(emptyQ)
    setSaving(false)
  }

  async function notifyStudentsAboutQuiz(quiz: any) {
    const courseTitle = quiz.courses?.title || 'الأقسام الذهبية'
    const title = `قسم واختبار جديد: ${quiz.title}`
    const body = `تمت إضافة «${quiz.title}» في ${courseTitle}. افتح التطبيق وابدأ التدريب الآن.`
    try {
      const result = await sendMobilePush({
        ...(isVerbal && quiz.course_id ? { audience: 'course' as const, courseId: quiz.course_id } : { audience: 'students' as const }),
        title,
        body,
        type: 'info',
        route: 'quizzes',
        createInApp: true,
      })
      if (result.sent > 0) {
        toast.success(`تم إرسال الإشعار للطلاب (${result.sent} جهاز) ✅`)
      } else {
        toast.success('تم إرسال الإشعار للطلاب داخل المنصة ✅')
      }
    } catch {
      toast.error('تعذّر إرسال إشعار الطلاب')
    }
  }

  async function togglePublish(quiz: any) {
    const publishing = !quiz.is_published
    await supabase.from('quizzes').update({ is_published: publishing }).eq('id', quiz.id)
    toast.success(publishing ? 'تم نشر الاختبار ✅' : 'تم إخفاء الاختبار')
    fetchAll()
    if (publishing && window.confirm(`تم نشر «${quiz.title}». هل تريد إرسال إشعار فوري للطلاب على الجوال والمنصة الآن؟`)) {
      await notifyStudentsAboutQuiz(quiz)
    }
  }

  async function deleteQuiz(id: string) {
    if (!confirm('حذف الاختبار وجميع أسئلته ؟')) return
    await supabase.from('quizzes').delete().eq('id', id)
    toast.success('تم الحذف')
    fetchAll()
  }

  async function openQuizPreview(quiz: any) {
    setPreviewLoadingId(quiz.id)
    const quizQuestions = questions[quiz.id] ?? await fetchQuestions(quiz.id)
    setPreviewLoadingId(null)

    if (!quizQuestions) {
      return
    }

    if (quizQuestions.length === 0) {
      toast.error('أضف سؤالًا واحدًا على الأقل لمعاينة الاختبار')
      return
    }

    setPreviewQuiz({ quiz, questions: quizQuestions })
  }

  const totalAttempts = Object.values(attempts).reduce((s, a) => s + a.count, 0)
  const avgScoreAll = Object.values(attempts).length ? Math.round(Object.values(attempts).reduce((s, a) => s + a.avg, 0) / Object.values(attempts).length) : 0
  const verbalSections = quizzes.filter(isVerbalGolden).sort((a, b) => a.title.localeCompare(b.title, 'ar'))
  const sectionView = onlyVerbalGolden && verbalSections.length > 0
  const displayed = sectionView ? verbalSections : quizzes.filter(q => !isVerbalGolden(q))
  const publishedCount = quizzes.filter((q) => q.is_published).length

  return (
    <>
      <SectionToolbar
        title={golden ? 'إدارة الأقسام الذهبية' : isOwnerVerbalReadOnly ? 'اختبارات قسم اللفظي (مشاهدة)' : 'الاختبارات والمحاكاة'}
        subtitle={golden ? 'أدر اختبارات الأقسام وأسئلتها بترتيبها من الأول فصاعدًا.' : isOwnerVerbalReadOnly ? 'معاينة اختبارات قسم اللفظي وأسئلتها وإحصائيات المحاولات فقط.' : 'اختبارات ذكية تقيس المستوى وتحاكي تجربة يوم الاختبار.'}
        action={!isOwnerVerbalReadOnly && (
          <div className="flex flex-wrap items-center gap-2.5 max-[540px]:mt-3 [&>.primary-admin]:!mt-0">
            <button type="button" className="primary-admin" onClick={openNewQuiz}>
              <Plus size={16} /> {golden ? 'إضافة قسم' : 'إنشاء اختبار'}
            </button>
            {canOpenGoldenSections && (
              <Link className="row-action min-h-11 px-4 text-sm" to={GOLDEN_SECTIONS_ADMIN_PATH}>إدارة الأقسام الذهبية</Link>
            )}
          </div>
        )}
      />

      {!isQuizManager && !loading && quizzes.length > 0 && (
        <div className="insight-banner tests-banner">
          <div>
            <span className="banner-icon"><svg viewBox="0 0 24 24"><path d="M8 4h8M9 3v3h6V3M6 5h12a2 2 0 0 1 2 2v13H4V7a2 2 0 0 1 2-2Z" /><path d="m8 12 2 2 5-5" /></svg></span>
            <div><h3>متوسط نتائج جميع الاختبارات</h3><p>{totalAttempts} محاولة عبر {quizzes.length} اختبار.</p></div>
          </div>
          <strong>{avgScoreAll}%</strong>
        </div>
      )}

      {!isQuizManager && (
        <div className="mini-metrics">
          <article><span>{loading ? '…' : quizzes.length}</span><p>إجمالي الاختبارات<small>{publishedCount} منشور</small></p></article>
          <article><span>{loading ? '…' : quizzes.filter((q) => q.lesson_id).length}</span><p>اختبارات دروس<small>مرتبطة بدرس محدد</small></p></article>
          <article><span>{loading ? '…' : totalAttempts}</span><p>محاولة مكتملة<small>عبر كل الاختبارات</small></p></article>
          <article><span>{loading ? '…' : `${avgScoreAll}%`}</span><p>متوسط الدرجات<small>لكل المحاولات</small></p></article>
        </div>
      )}

      {loading ? <Spinner /> : quizzes.length === 0 ? (
        <EmptyState text="لا توجد اختبارات بعد" action={!isOwnerVerbalReadOnly ? <button className="primary-admin" onClick={openNewQuiz}>أضف أول اختبار</button> : undefined} />
      ) : (
        <article className="admin-card data-card" data-searchable>
          <header className="card-head">
            <div><h3>{sectionView ? 'الأقسام الذهبية للفظي' : 'قائمة الاختبارات'}</h3><p>الاختبارات المنشورة والمسودات</p></div>
            {verbalSections.length > 0 && (
              <button type="button" className="row-action" onClick={() => setOnlyVerbalGolden(!sectionView)}>
                {sectionView ? 'العودة للاختبارات' : `الأقسام الذهبية للفظي (${verbalSections.length})`}
              </button>
            )}
          </header>
          <div className="table-wrap">
            <table>
              <thead><tr><th>الاختبار</th><th>الكورس</th>{golden && <th>فيديو الشرح الكامل</th>}<th>الدرجة الكاملة</th><th>المدة</th>{!isQuizManager && (<><th>المحاولات</th><th>متوسط الدرجة</th></>)}<th>الحالة</th><th>الإجراءات</th></tr></thead>
              <tbody>
                {displayed.map((quiz) => {
                  const canEditQuiz = canMutateSubject(quiz.courses?.subject)
                  return (
                  <Fragment key={quiz.id}>
                    <tr>
                      <td><b>{quiz.title}</b></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          <TagBadge variant="purple">{quiz.courses?.title}</TagBadge>
                          {isAllView && <TagBadge variant={quiz.courses?.subject === 'verbal' ? 'orange' : 'purple'}>{subjectLabel(quiz.courses?.subject)}</TagBadge>}
                        </div>
                      </td>
                      {golden && (
                        <td>
                          <StatusBadge variant={quiz.section_video_id ? 'success' : 'neutral'}>
                            {quiz.section_video_id ? 'مضاف ✓' : 'غير مضاف'}
                          </StatusBadge>
                        </td>
                      )}
                      <td>{quiz.total_marks} (نجاح {quiz.pass_marks})</td>
                      <td>{quiz.time_limit_minutes ? `${quiz.time_limit_minutes} دقيقة` : 'بدون وقت'}</td>
                      {!isQuizManager && (
                        <>
                          <td>{attempts[quiz.id]?.count || 0}</td>
                          <td>{attempts[quiz.id] ? <strong className={`score ${attempts[quiz.id].avg >= 85 ? 'high' : attempts[quiz.id].avg >= 65 ? '' : 'low'}`}>{attempts[quiz.id].avg}%</strong> : '—'}</td>
                        </>
                      )}
                      <td><StatusBadge variant={quiz.is_published ? 'success' : 'neutral'}>{quiz.is_published ? 'منشور' : 'مسودة'}</StatusBadge></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {canEditQuiz && golden && (
                            <button type="button" className="row-action" onClick={() => openSectionVideoModal(quiz)}>
                              <Video size={12} /> {quiz.section_video_id ? 'تعديل الفيديو' : 'إضافة فيديو الشرح'}
                            </button>
                          )}
                          {canEditQuiz && <button className="row-action" onClick={() => { setShowQModal(quiz.id); if (!questions[quiz.id]) fetchQuestions(quiz.id) }}>+ سؤال</button>}
                          <button type="button" className="row-action quiz-preview-action" onClick={() => openQuizPreview(quiz)} disabled={previewLoadingId === quiz.id}>
                            <PlayCircle size={13} /> {previewLoadingId === quiz.id ? 'جاري التحميل' : 'معاينة الاختبار'}
                          </button>
                          {canEditQuiz && (
                            <>
                              <button className="row-action" onClick={() => togglePublish(quiz)}>{quiz.is_published ? <EyeOff size={12} /> : <Eye size={12} />}</button>
                              {quiz.is_published && (
                                <button
                                  type="button"
                                  className="row-action"
                                  title="إرسال إشعار للطلاب بنزول هذا الاختبار"
                                  onClick={() => {
                                    if (window.confirm(`إرسال إشعار فوري لجميع الطلاب بنزول «${quiz.title}»؟`)) {
                                      void notifyStudentsAboutQuiz(quiz)
                                    }
                                  }}
                                >
                                  <Bell size={12} /> إشعار
                                </button>
                              )}
                              <button className="row-action" onClick={() => openEditQuiz(quiz)}><Pencil size={12} /> تعديل</button>
                              <button className="row-action" onClick={() => deleteQuiz(quiz.id)} style={{ color: '#d33b55' }}><Trash2 size={12} /></button>
                            </>
                          )}
                          <button className="row-action" onClick={() => { setExpanded(expanded === quiz.id ? null : quiz.id); if (!questions[quiz.id]) fetchQuestions(quiz.id) }}>
                            {expanded === quiz.id ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                    {expanded === quiz.id && (
                      <tr>
                        <td colSpan={(isQuizManager ? 6 : 8) + (golden ? 1 : 0)} style={{ background: '#fbf9fd' }}>
                          <div style={{ padding: '10px 4px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 8, alignItems: 'start' }}>
                            {!questions[quiz.id] || questions[quiz.id].length === 0 ? (
                              <div className="empty-state">{canEditQuiz ? 'لا توجد أسئلة بعد — اضغط "+ سؤال" لإضافة أسئلة' : 'لا توجد أسئلة في هذا الاختبار بعد'}</div>
                            ) : questions[quiz.id].map((q, i) => (
                              <div key={q.id} className="adm-question-card">
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                                  <p style={{ margin: 0, fontWeight: 700, fontSize: 11.5 }}><span style={{ color: '#7736e7' }}>{i + 1}.</span> {q.question_text}</p>
                                  <div className="adm-question-card-actions">
                                    <button type="button" onClick={() => setPreviewQuestion(q)} aria-label="معاينة السؤال"><Eye size={14} /></button>
                                    {canEditQuiz && (
                                      <>
                                        <button type="button" onClick={() => openEditQuestion(q)} aria-label="تعديل السؤال"><Pencil size={13} /></button>
                                        <button type="button" onClick={() => deleteQuestion(q.id, quiz.id)} aria-label="حذف السؤال"><Trash2 size={13} /></button>
                                      </>
                                    )}
                                  </div>
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                                  {(['a', 'b', 'c', 'd'] as const).map((opt) => (
                                    <div key={opt} className={`adm-option${q.correct_answer === opt ? ' correct' : ''}`}>
                                      {optionLabels[opt]}{q[`option_${opt}`] && q[`option_${opt}`] !== optionLabels[opt] ? `) ${q[`option_${opt}`]}` : ''}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )})}
              </tbody>
            </table>
          </div>
        </article>
      )}

      {showQuizModal && (
        <Modal title="إضافة اختبار جديد" onClose={() => { setShowQuizModal(false); setQForm(emptyQ) }} wide>
          <form onSubmit={handleSaveQuiz} className="admin-form" onPaste={handleQuestionImagePaste}>
            <label>عنوان الاختبار *<input value={quizForm.title} onChange={(e) => setQuizForm({ ...quizForm, title: e.target.value })} placeholder="مثال: اختبار الوحدة الأولى" /></label>
            <label>الكورس *
              <select value={quizForm.course_id} onChange={(e) => { setQuizForm({ ...quizForm, course_id: e.target.value, lesson_id: '' }); fetchLessons(e.target.value) }}>
                <option value="">اختر الكورس</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </label>
            {!golden && <label>الدرس المرتبط (اختياري)
              <select value={quizForm.lesson_id} onChange={(e) => setQuizForm({ ...quizForm, lesson_id: e.target.value })} disabled={!quizForm.course_id}>
                <option value="">بدون درس (اختبار عام للكورس)</option>
                {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
              </select>
            </label>}
            {sectionVideoField}
            <label>الوصف<textarea rows={2} value={quizForm.description} onChange={(e) => setQuizForm({ ...quizForm, description: e.target.value })} placeholder="وصف مختصر..." /></label>
            <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
              <label>الدرجة الكاملة<input type="number" value={quizForm.total_marks} onChange={(e) => setQuizForm({ ...quizForm, total_marks: Number(e.target.value) })} /></label>
              <label>درجة النجاح<input type="number" value={quizForm.pass_marks} onChange={(e) => setQuizForm({ ...quizForm, pass_marks: Number(e.target.value) })} /></label>
              <label>الوقت (دقيقة)<input type="number" value={quizForm.time_limit_minutes} onChange={(e) => setQuizForm({ ...quizForm, time_limit_minutes: e.target.value })} placeholder="اختياري" /></label>
            </div>

            <hr style={{ border: 0, borderTop: '1px solid var(--adm-line)', margin: '6px 0 10px' }} />
            <p style={{ margin: '0 0 6px', fontWeight: 800, fontSize: 15 }}>السؤال الأول</p>
            <small className="cell-sub" style={{ marginTop: -10, marginBottom: 4 }}>هتقدر تضيف أسئلة إضافية بعد إنشاء الاختبار من زر "+ سؤال"</small>

            <label>نص السؤال *<textarea rows={3} value={qForm.question_text} onChange={(e) => setQForm({ ...qForm, question_text: e.target.value })} placeholder="اكتب السؤال هنا..." /></label>
            <label>
              صورة السؤال (اختياري)
              {qForm.question_image_url ? (
                <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', width: '100%', maxHeight: 180, background: '#000' }}>
                  <img src={qForm.question_image_url} alt="" style={{ width: '100%', maxHeight: 180, objectFit: 'contain' }} />
                  <button type="button" onClick={() => setQForm((f) => ({ ...f, question_image_url: '' }))} style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(211,59,85,.9)', color: '#fff', fontSize: 10, padding: '4px 10px', borderRadius: 8, border: 'none' }}>حذف</button>
                </div>
              ) : (
                <label className="adm-thumb-drop">
                  {uploadingQImage ? <div className="adm-loading"><i /></div> : (<><Upload size={20} /><span>اضغط لرفع صورة السؤال أو الصقها Ctrl+V</span></>)}
                  <input type="file" accept="image/*" className="hidden" onChange={handleQuestionImageUpload} disabled={uploadingQImage} />
                </label>
              )}
            </label>
            {(['a', 'b', 'c', 'd'] as const).map((opt) => (
              <label key={opt}>الخيار {optionLabels[opt]}<input value={(qForm as any)[`option_${opt}`]} onChange={(e) => setQForm({ ...qForm, [`option_${opt}`]: e.target.value })} placeholder={`الخيار ${optionLabels[opt]} (اختياري)`} /></label>
            ))}
            <div className="form-grid">
              <label>الإجابة الصحيحة *
                <select value={qForm.correct_answer} onChange={(e) => setQForm({ ...qForm, correct_answer: e.target.value })}>
                  <option value="a">الخيار أ</option><option value="b">الخيار ب</option><option value="c">الخيار ج</option><option value="d">الخيار د</option>
                </select>
              </label>
              <label>درجة السؤال<input type="number" min={1} value={qForm.marks} onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })} /></label>
            </div>
            <label>شرح الإجابة — نص (اختياري)<input value={qForm.explanation} onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })} placeholder="سيظهر للطالب بعد الاختبار" /></label>
            <label>شرح الإجابة — رقم فيديو Bunny (اختياري)<input value={qForm.explanation_video_id} onChange={(e) => setQForm({ ...qForm, explanation_video_id: e.target.value })} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" dir="ltr" /></label>
            <p className="adm-hint">عند إضافة فيديو شرح، يظهر زر «عرفني الإجابة الصحيحة» مع السؤال أثناء الحل.</p>

            <div className="form-row">
              <button type="submit" className="primary-admin" disabled={saving || uploadingQImage}>{saving ? 'جاري الحفظ...' : 'إضافة الاختبار'}</button>
              <button type="button" className="question-preview-trigger" onClick={() => setPreviewQuestion({ ...qForm })} disabled={uploadingQImage}><Eye size={16} /> معاينة السؤال</button>
              <button type="button" className="ghost-button" onClick={() => { setShowQuizModal(false); setQForm(emptyQ) }}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}

      {editQuizId && (
        <Modal title="تعديل الاختبار" onClose={() => { setEditQuizId(null); setQuizForm(emptyQuiz) }} wide>
          <form onSubmit={handleUpdateQuiz} className="admin-form">
            <label>عنوان الاختبار *<input value={quizForm.title} onChange={(e) => setQuizForm({ ...quizForm, title: e.target.value })} placeholder="مثال: اختبار الوحدة الأولى" /></label>
            <label>الكورس *
              <select value={quizForm.course_id} onChange={(e) => { setQuizForm({ ...quizForm, course_id: e.target.value, lesson_id: '' }); fetchLessons(e.target.value) }}>
                <option value="">اختر الكورس</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </label>
            {!golden && <label>الدرس المرتبط (اختياري)
              <select value={quizForm.lesson_id} onChange={(e) => setQuizForm({ ...quizForm, lesson_id: e.target.value })} disabled={!quizForm.course_id}>
                <option value="">بدون درس (اختبار عام للكورس)</option>
                {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
              </select>
            </label>}
            {sectionVideoField}
            <label>الوصف<textarea rows={2} value={quizForm.description} onChange={(e) => setQuizForm({ ...quizForm, description: e.target.value })} placeholder="وصف مختصر..." /></label>
            <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
              <label>الدرجة الكاملة<input type="number" value={quizForm.total_marks} onChange={(e) => setQuizForm({ ...quizForm, total_marks: Number(e.target.value) })} /></label>
              <label>درجة النجاح<input type="number" value={quizForm.pass_marks} onChange={(e) => setQuizForm({ ...quizForm, pass_marks: Number(e.target.value) })} /></label>
              <label>الوقت (دقيقة)<input type="number" value={quizForm.time_limit_minutes} onChange={(e) => setQuizForm({ ...quizForm, time_limit_minutes: e.target.value })} placeholder="اختياري" /></label>
            </div>
            <div className="form-row">
              <button type="submit" className="primary-admin" disabled={saving}>{saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}</button>
              <button type="button" className="ghost-button" onClick={() => { setEditQuizId(null); setQuizForm(emptyQuiz) }}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}

      {showQModal && (
        <Modal title="إضافة سؤال" onClose={() => setShowQModal(null)} wide>
          <form onSubmit={handleSaveQuestion} className="admin-form" onPaste={handleQuestionImagePaste}>
            <label>نص السؤال *<textarea rows={3} value={qForm.question_text} onChange={(e) => setQForm({ ...qForm, question_text: e.target.value })} placeholder="اكتب السؤال هنا..." /></label>
            <label>
              صورة السؤال (اختياري)
              {qForm.question_image_url ? (
                <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', width: '100%', maxHeight: 180, background: '#000' }}>
                  <img src={qForm.question_image_url} alt="" style={{ width: '100%', maxHeight: 180, objectFit: 'contain' }} />
                  <button type="button" onClick={() => setQForm((f) => ({ ...f, question_image_url: '' }))} style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(211,59,85,.9)', color: '#fff', fontSize: 10, padding: '4px 10px', borderRadius: 8, border: 'none' }}>حذف</button>
                </div>
              ) : (
                <label className="adm-thumb-drop">
                  {uploadingQImage ? <div className="adm-loading"><i /></div> : (<><Upload size={20} /><span>اضغط لرفع صورة السؤال أو الصقها Ctrl+V</span></>)}
                  <input type="file" accept="image/*" className="hidden" onChange={handleQuestionImageUpload} disabled={uploadingQImage} />
                </label>
              )}
            </label>
            <div className="form-grid">
              <label>رابط إضافي (URL)<input value={qForm.question_link_url} onChange={(e) => setQForm({ ...qForm, question_link_url: e.target.value })} placeholder="https://..." dir="ltr" /></label>
              <label>نص الرابط<input value={qForm.question_link_text} onChange={(e) => setQForm({ ...qForm, question_link_text: e.target.value })} placeholder="مثال: اقرأ النص" /></label>
            </div>
            {(['a', 'b', 'c', 'd'] as const).map((opt) => (
              <label key={opt}>الخيار {optionLabels[opt]}<input value={(qForm as any)[`option_${opt}`]} onChange={(e) => setQForm({ ...qForm, [`option_${opt}`]: e.target.value })} placeholder={`الخيار ${optionLabels[opt]} (اختياري)`} /></label>
            ))}
            <div className="form-grid">
              <label>الإجابة الصحيحة *
                <select value={qForm.correct_answer} onChange={(e) => setQForm({ ...qForm, correct_answer: e.target.value })}>
                  <option value="a">الخيار أ</option><option value="b">الخيار ب</option><option value="c">الخيار ج</option><option value="d">الخيار د</option>
                </select>
              </label>
              <label>الدرجة<input type="number" min={1} value={qForm.marks} onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })} /></label>
            </div>
            <label>شرح الإجابة — نص (اختياري)<input value={qForm.explanation} onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })} placeholder="سيظهر للطالب بعد الاختبار" /></label>
            <label>شرح الإجابة — رقم فيديو Bunny (اختياري)<input value={qForm.explanation_video_id} onChange={(e) => setQForm({ ...qForm, explanation_video_id: e.target.value })} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" dir="ltr" /></label>
            <div className="form-row">
              <button type="submit" className="primary-admin" disabled={saving || uploadingQImage}>{saving ? 'جاري الحفظ...' : 'إضافة السؤال ✅'}</button>
              <button type="button" className="question-preview-trigger" onClick={() => setPreviewQuestion({ ...qForm })} disabled={uploadingQImage}><Eye size={16} /> معاينة السؤال</button>
              <button type="button" className="ghost-button" onClick={() => setShowQModal(null)}>إغلاق</button>
            </div>
          </form>
        </Modal>
      )}

      {editQuestion && (
        <Modal title="تعديل السؤال" onClose={() => { setEditQuestion(null); setQForm(emptyQ) }} wide>
          <form onSubmit={handleUpdateQuestion} className="admin-form" onPaste={handleQuestionImagePaste}>
            <label>نص السؤال *<textarea rows={3} value={qForm.question_text} onChange={(e) => setQForm({ ...qForm, question_text: e.target.value })} placeholder="اكتب السؤال هنا..." /></label>
            <label>
              صورة السؤال (اختياري)
              {qForm.question_image_url ? (
                <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', width: '100%', maxHeight: 180, background: '#000' }}>
                  <img src={qForm.question_image_url} alt="" style={{ width: '100%', maxHeight: 180, objectFit: 'contain' }} />
                  <button type="button" onClick={() => setQForm((f) => ({ ...f, question_image_url: '' }))} style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(211,59,85,.9)', color: '#fff', fontSize: 10, padding: '4px 10px', borderRadius: 8, border: 'none' }}>حذف</button>
                </div>
              ) : (
                <label className="adm-thumb-drop">
                  {uploadingQImage ? <div className="adm-loading"><i /></div> : (<><Upload size={20} /><span>اضغط لرفع صورة السؤال أو الصقها Ctrl+V</span></>)}
                  <input type="file" accept="image/*" className="hidden" onChange={handleQuestionImageUpload} disabled={uploadingQImage} />
                </label>
              )}
            </label>
            <div className="form-grid">
              <label>رابط إضافي (URL)<input value={qForm.question_link_url} onChange={(e) => setQForm({ ...qForm, question_link_url: e.target.value })} placeholder="https://..." dir="ltr" /></label>
              <label>نص الرابط<input value={qForm.question_link_text} onChange={(e) => setQForm({ ...qForm, question_link_text: e.target.value })} placeholder="مثال: اقرأ النص" /></label>
            </div>
            {(['a', 'b', 'c', 'd'] as const).map((opt) => (
              <label key={opt}>الخيار {optionLabels[opt]}<input value={(qForm as any)[`option_${opt}`]} onChange={(e) => setQForm({ ...qForm, [`option_${opt}`]: e.target.value })} placeholder={`الخيار ${optionLabels[opt]} (اختياري)`} /></label>
            ))}
            <div className="form-grid">
              <label>الإجابة الصحيحة *
                <select value={qForm.correct_answer} onChange={(e) => setQForm({ ...qForm, correct_answer: e.target.value })}>
                  <option value="a">الخيار أ</option><option value="b">الخيار ب</option><option value="c">الخيار ج</option><option value="d">الخيار د</option>
                </select>
              </label>
              <label>الدرجة<input type="number" min={1} value={qForm.marks} onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })} /></label>
            </div>
            <label>شرح الإجابة — نص (اختياري)<input value={qForm.explanation} onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })} placeholder="سيظهر للطالب بعد الاختبار" /></label>
            <label>شرح الإجابة — رقم فيديو Bunny (اختياري)<input value={qForm.explanation_video_id} onChange={(e) => setQForm({ ...qForm, explanation_video_id: e.target.value })} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" dir="ltr" /></label>
            <div className="form-row">
              <button type="submit" className="primary-admin" disabled={saving || uploadingQImage}>{saving ? 'جاري الحفظ...' : 'حفظ التعديلات ✅'}</button>
              <button type="button" className="question-preview-trigger" onClick={() => setPreviewQuestion({ ...qForm })} disabled={uploadingQImage}><Eye size={16} /> معاينة السؤال</button>
              <button type="button" className="ghost-button" onClick={() => { setEditQuestion(null); setQForm(emptyQ) }}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}

      {videoQuiz && (
        <Modal title={`فيديو شرح ${videoQuiz.title}`} onClose={() => { setVideoQuiz(null); setSectionVideoDraft('') }}>
          <form onSubmit={handleSaveSectionVideo} className="admin-form">
            <label>رقم فيديو شرح القسم الكامل على Bunny (أو الصق رابط الفيديو)
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  value={sectionVideoDraft}
                  onChange={(e) => setSectionVideoDraft(extractBunnyVideoId(e.target.value))}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  dir="ltr"
                  style={{ flex: 1 }}
                  autoFocus
                />
                <button
                  type="button"
                  className="row-action"
                  disabled={verifyingVideo || !sectionVideoDraft.trim()}
                  onClick={() => void verifyBunnyVideo(sectionVideoDraft)}
                >
                  {verifyingVideo ? 'جاري التحقق...' : 'تحقق'}
                </button>
              </div>
            </label>
            <p className="adm-hint">ارفع الفيديو على Bunny ثم الصق رقم الفيديو (UUID) أو رابطه هنا ليظهر مباشرة للطلاب داخل القسم.</p>
            <div className="form-row">
              <button type="submit" className="primary-admin" disabled={saving}>{saving ? 'جاري الحفظ...' : 'حفظ فيديو الشرح ✅'}</button>
              <button type="button" className="ghost-button" onClick={() => { setVideoQuiz(null); setSectionVideoDraft('') }}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}

      {previewQuestion && <QuestionPreview question={previewQuestion} onClose={() => setPreviewQuestion(null)} />}
      {previewQuiz && <QuizPreview quiz={previewQuiz.quiz} questions={previewQuiz.questions} onClose={() => setPreviewQuiz(null)} />}
    </>
  )
}
