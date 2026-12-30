import VerbalQuestionImage from '../components/VerbalQuestionImage'
import { isVerbalGolden } from '../lib/verbalQuizGroups'
import { useEffect, useState, useRef } from 'react'
import { useParams, useLocation, useNavigate, Navigate } from 'react-router-dom'
import { Clock, ChevronRight, ChevronLeft, CheckCircle, Send, ExternalLink, Play } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import toast from 'react-hot-toast'
import ExplanationVideo from '../components/ExplanationVideo'

export default function Quiz() {
  const { quizId } = useParams<{ quizId: string }>()
  const navigate = useNavigate()
  const fromExamPlan = useLocation().state?.fromExamPlan === true
  const { user, loading: authLoading } = useAuth()

  const [quiz, setQuiz] = useState<any>(null)
  const [questions, setQuestions] = useState<any[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [current, setCurrent] = useState(0)
  const [timeLeft, setTimeLeft] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const timerRef = useRef<any>(null)
  const [sessionToken, setSessionToken] = useState('')
  const [watermarkLabel, setWatermarkLabel] = useState('')
  const [explanationVideo, setExplanationVideo] = useState<{ videoId: string, courseId: string } | null>(null)

  useEffect(() => {
    if (!authLoading && user) fetchQuiz()
  }, [user, authLoading])

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSessionToken(session?.access_token || '')
      setWatermarkLabel((session?.user?.email || '').trim())
    })
  }, [])

  useEffect(() => {
    if (quiz?.time_limit_minutes) {
      setTimeLeft(quiz.time_limit_minutes * 60)
    }
  }, [quiz])

  useEffect(() => {
    if (timeLeft === null) return
    if (timeLeft <= 0) { handleSubmit(true); return }
    timerRef.current = setTimeout(() => setTimeLeft(t => (t ?? 1) - 1), 1000)
    return () => clearTimeout(timerRef.current)
  }, [timeLeft])

  async function fetchQuiz() {
    const [{ data: q }, { data: qs }] = await Promise.all([
      supabase.from('quizzes').select('*, courses(title)').eq('id', quizId).single(),
      supabase.rpc('get_quiz_questions_for_student', { p_quiz_id: quizId })
    ])
    if (!q || !q.is_published) { navigate('/dashboard'); return }
    setQuiz(q)
    setQuestions(qs || [])
    setLoading(false)
  }

  async function handleSubmit(force = false) {
    clearTimeout(timerRef.current)
    // لما الوقت يخلص لازم الإجابات تترفع إجباريًا؛ قبل كده لو ضغط الطالب "إلغاء"
    // في رسالة التأكيد كانت المحاولة بتفضل معلّقة من غير ما تترفع خالص.
    if (!force && Object.keys(answers).length < questions.length) {
      const unanswered = questions.length - Object.keys(answers).length
      if (!confirm(`لم تجب على ${unanswered} سؤال. هل تريد الإرسال ؟`)) return
    }
    setSubmitting(true)

    const { data: resultRows, error } = await supabase.rpc('submit_quiz_attempt', {
      p_quiz_id: quizId,
      p_answers: answers
    })
    const result = Array.isArray(resultRows) ? resultRows[0] : resultRows

    if (error || !result?.id) {
      toast.error('حدث خطأ في حفظ النتيجة')
      setSubmitting(false)
      return
    }

    navigate(`/quiz/${quizId}/result/${result.id}`, { state: { fromExamPlan } })
  }

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  // لازم يتحقق من تسجيل الدخول قبل شاشة التحميل: الزائر غير المسجّل مكانش بيوصل
  // للسطر ده أصلاً فكان بيفضل على شاشة تحميل بلا نهاية بدل ما يتحوّل لصفحة الدخول.
  if (!authLoading && !user) return <Navigate to="/login" />
  if (authLoading || loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-12 h-12 rounded-full border-4 border-brand-pink border-t-transparent animate-spin" />
    </div>
  )
  if (!quiz || questions.length === 0) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-gray-400 font-bold">الاختبار غير متاح</p>
    </div>
  )

  const q = questions[current]
  const explanationVideoId = q.explanation_video_id?.trim()
  const progress = ((current + 1) / questions.length) * 100
  const answered = Object.keys(answers).length
  const optionLabels: Record<string, string> = { a: 'أ', b: 'ب', c: 'ج', d: 'د' }

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-2xl mx-auto px-4">

        {/* Header */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 mb-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-brand-navy font-black">
              {timeLeft !== null && (
                <span className={`flex items-center gap-1 text-sm px-3 py-1 rounded-full font-bold ${timeLeft < 60 ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'}`}>
                  <Clock size={14} /> {formatTime(timeLeft)}
                </span>
              )}
            </div>
            <h1 className="text-lg font-black text-brand-navy">{quiz.title}</h1>
          </div>

          {/* Progress */}
          <div className="flex items-center justify-between text-sm text-gray-400 mb-2">
            <span>{answered}/{questions.length} أُجيب عليها</span>
            <span>السؤال {current + 1} من {questions.length}</span>
          </div>
          <div className="w-full bg-gray-100 rounded-full h-2">
            <div className="gradient-bg h-2 rounded-full transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
        </div>

        {/* Question */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 mb-6">
          <p className="text-lg font-black text-brand-navy mb-4 leading-relaxed text-right">
            <span className="text-brand-pink ml-2">{current + 1}.</span>
            {q.question_text}
          </p>

          {/* صورة السؤال */}
          {q.question_image_url && (
            <div className="mb-4 rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
              {isVerbalGolden(quiz) ? <VerbalQuestionImage src={q.question_image_url} /> : <img src={q.question_image_url} alt="صورة السؤال" className="w-full max-h-64 object-contain" />}
            </div>
          )}

          {/* رابط إضافي */}
          {q.question_link_url && (
            <a href={q.question_link_url} target="_blank" rel="noopener noreferrer"
              className="mb-4 flex items-center gap-2 text-sm font-bold text-brand-purple bg-purple-50 hover:bg-purple-100 px-4 py-2 rounded-xl transition-colors w-fit">
              <ExternalLink size={14} />
              {q.question_link_text || q.question_link_url}
            </a>
          )}

          {explanationVideoId && (
            <button
              type="button"
              onClick={() => setExplanationVideo({ videoId: explanationVideoId, courseId: quiz.course_id })}
              className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-purple px-4 py-2 text-sm font-black text-white transition-colors hover:bg-brand-purple/90"
            >
              <Play size={15} aria-hidden="true" /> عرفني الإجابة الصحيحة
            </button>
          )}

          <div className="space-y-3">
            {(['a', 'b', 'c', 'd'] as const).map(opt => {
              const selected = answers[q.id] === opt
              return (
                <button
                  key={opt}
                  onClick={() => setAnswers(prev => ({ ...prev, [q.id]: opt }))}
                  className={`w-full flex items-center gap-4 p-4 rounded-xl border-2 text-right transition-all duration-200 ${
                    selected
                      ? 'border-brand-pink bg-pink-50'
                      : 'border-gray-200 hover:border-brand-purple/40 hover:bg-purple-50/30'
                  }`}
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-sm flex-shrink-0 ${
                    selected ? 'gradient-bg text-white' : 'bg-gray-100 text-gray-500'
                  }`}>
                    {optionLabels[opt]}
                  </div>
                  {q[`option_${opt}`] && q[`option_${opt}`] !== optionLabels[opt] && (
                    <span className={`flex-1 font-semibold ${selected ? 'text-brand-navy' : 'text-gray-600'}`}>
                      {q[`option_${opt}`]}
                    </span>
                  )}
                  {selected && <CheckCircle size={18} className="text-brand-pink flex-shrink-0" />}
                </button>
              )
            })}
          </div>
        </div>

        {/* Navigation */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setCurrent(c => c - 1)}
            disabled={current === 0}
            className="btn-outline flex items-center gap-2 py-3 px-5 disabled:opacity-40"
          >
            <ChevronRight size={18} /> السابق
          </button>

          <div className="flex-1 flex flex-wrap gap-2 justify-center">
            {questions.map((_, i) => (
              <button
                key={i}
                onClick={() => setCurrent(i)}
                className={`w-8 h-8 rounded-lg text-xs font-black transition-all ${
                  i === current ? 'gradient-bg text-white' :
                  answers[questions[i].id] ? 'bg-green-100 text-green-600' :
                  'bg-gray-100 text-gray-400 hover:bg-gray-200'
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>

          {current < questions.length - 1 ? (
            <button onClick={() => setCurrent(c => c + 1)} className="btn-primary flex items-center gap-2 py-3 px-5">
              التالي <ChevronLeft size={18} />
            </button>
          ) : (
            <button onClick={() => handleSubmit()} disabled={submitting} className="btn-primary flex items-center gap-2 py-3 px-5">
              {submitting ? 'جاري الإرسال...' : <><Send size={16} /> إنهاء</>}
            </button>
          )}
        </div>

      </div>

      {explanationVideo && (
        <ExplanationVideo
          videoId={explanationVideo.videoId}
          courseId={explanationVideo.courseId}
          sessionToken={sessionToken}
          watermark={watermarkLabel}
          onClose={() => setExplanationVideo(null)}
        />
      )}
    </div>
  )
}
