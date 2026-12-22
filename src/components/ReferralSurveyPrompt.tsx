import { useState } from 'react'
import toast from 'react-hot-toast'
import {
  SELF_REPORTED_OPTIONS,
  clearReferralSurveyPending,
  isReferralSurveyPending,
  saveStudentReferralSurvey,
  type SelfReportedSource,
} from '../lib/attribution'

type ReferralSurveyPromptProps = {
  studentId: string
}

export default function ReferralSurveyPrompt({ studentId }: ReferralSurveyPromptProps) {
  const [visible, setVisible] = useState(() => isReferralSurveyPending(studentId))
  const [submitting, setSubmitting] = useState<SelfReportedSource | null>(null)

  if (!visible) return null

  async function handleSelect(source: SelfReportedSource) {
    if (submitting) return
    setSubmitting(source)
    clearReferralSurveyPending(studentId)
    setVisible(false)
    try {
      await saveStudentReferralSurvey(source)
      toast.success('شكرًا لإجابتك!')
    } catch {
      // Never block or alarm the student if attribution fails
    } finally {
      setSubmitting(null)
    }
  }

  function handleSkip() {
    clearReferralSurveyPending(studentId)
    setVisible(false)
  }

  return (
    <section
      dir="rtl"
      aria-labelledby="referral-survey-heading"
      className="mb-5 rounded-2xl border border-purple-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="referral-survey-heading" className="text-base font-black text-brand-navy">
            سؤال سريع: عرفت قدرات المغربي منين؟
          </h2>
          <p className="mt-1 text-xs text-gray-600">
            اختياري · ضغطة واحدة تساعدنا نطوّر المنصة
          </p>
        </div>
        <button
          type="button"
          onClick={handleSkip}
          className="rounded-lg px-3 py-1.5 text-xs font-bold text-gray-500 transition hover:bg-purple-50 hover:text-brand-purple"
        >
          تخطّي
        </button>
      </div>

      <div className="mt-3.5 flex flex-wrap gap-2">
        {SELF_REPORTED_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            disabled={submitting !== null}
            onClick={() => void handleSelect(option.value)}
            className="rounded-xl border border-purple-200 bg-purple-50/70 px-3.5 py-2 text-sm font-bold text-brand-navy transition hover:border-brand-purple hover:bg-brand-purple hover:text-white disabled:opacity-60"
          >
            {option.label}
          </button>
        ))}
      </div>
    </section>
  )
}
