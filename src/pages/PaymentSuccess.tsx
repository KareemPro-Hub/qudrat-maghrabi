import { useCallback, useEffect, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { CheckCircle, BookOpen, CalendarCheck, Clock3, RefreshCw, XCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { EXAM_PLAN_COURSE_IDS, EXAM_PLAN_PATH } from '../lib/examPlan'
import { VERBAL_DASHBOARD_PATH } from '../components/StudentSubjectCovers'
import { getWebPlanMeta, QUANT_COURSE_TITLE, VERBAL_COURSE_TITLE } from '../lib/subscriptionPlans'
import { PRIVATE_TUTORING_PATH, PRIVATE_TUTORING_PLAN_CODE } from '../lib/privateTutoring'
import { trackConfirmedPurchase } from '../lib/analytics'

type PaymentState = 'checking' | 'paid' | 'pending' | 'failed' | 'error'

function isAttemptId(value: string | null) {
  return !!value
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export default function PaymentSuccess() {
  const [searchParams] = useSearchParams()
  const queryAttemptId = [
    searchParams.get('attemptId'),
    searchParams.get('special_reference'),
    searchParams.get('merchant_order_id'),
  ].find(isAttemptId) || null
  const couponCourseId = searchParams.get('source') === 'coupon' && !queryAttemptId ? searchParams.get('courseId') : null
  const couponEnrollmentId = searchParams.get('enrollmentId')
  const [state, setState] = useState<PaymentState>('checking')
  const [courseId, setCourseId] = useState<string | null>(
    searchParams.get('courseId') || sessionStorage.getItem('paymob_course_id'),
  )
  const [planCode, setPlanCode] = useState<string | null>(
    searchParams.get('plan') || sessionStorage.getItem('paymob_plan_code'),
  )
  const [paymentId, setPaymentId] = useState<string | null>(searchParams.get('id'))

  const checkPayment = useCallback(async (poll = false) => {
    if (isAttemptId(couponCourseId)) {
      setState('checking')
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { setState('error'); return }
      let query = supabase.from('enrollments').select('id, expires_at')
        .eq('student_id', session.user.id).eq('course_id', couponCourseId)
        .eq('payment_status', 'paid').eq('payment_method', 'discount_code')
      if (isAttemptId(couponEnrollmentId)) query = query.eq('id', couponEnrollmentId)
      const { data, error } = await query.maybeSingle()
      if (error || !data || (data.expires_at && Date.parse(data.expires_at) <= Date.now())) {
        setState('error')
        return
      }
      setCourseId(couponCourseId)
      setPaymentId(null)
      setState('paid')
      return
    }

    const attemptId = queryAttemptId || sessionStorage.getItem('paymob_attempt_id')
    if (!attemptId) {
      setState('error')
      return
    }

    setState('checking')
    const maxChecks = poll ? 10 : 1

    for (let check = 0; check < maxChecks; check++) {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        setState('error')
        return
      }

      try {
        const response = await fetch(`/api/paymob/status?attemptId=${encodeURIComponent(attemptId)}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        const result = await response.json().catch(() => ({}))
        if (!response.ok) {
          setState('error')
          return
        }

        setCourseId(result.courseId || null)
        setPlanCode(result.planCode || null)
        setPaymentId(result.paymentId || null)
        if (result.status === 'paid') {
          trackConfirmedPurchase(result)
          sessionStorage.removeItem('paymob_attempt_id')
          sessionStorage.removeItem('paymob_course_id')
          sessionStorage.removeItem('paymob_plan_code')
          setState('paid')
          return
        }
        if (result.status === 'failed') {
          setState('failed')
          return
        }
      } catch {
        setState('error')
        return
      }

      if (check < maxChecks - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1800))
      }
    }

    setState('pending')
  }, [queryAttemptId, couponCourseId, couponEnrollmentId])

  useEffect(() => {
    void checkPayment(true)
  }, [checkPayment])

  if (state === 'checking') return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center px-4">
        <div className="w-12 h-12 rounded-full border-4 border-brand-pink border-t-transparent animate-spin mx-auto mb-4" />
        <p className="font-black text-brand-navy">جاري تأكيد الدفع بأمان...</p>
        <p className="text-sm text-gray-400 mt-2">لا تغلق الصفحة، يستغرق ذلك ثوانٍ قليلة</p>
      </div>
    </div>
  )

  const paid = state === 'paid'
  const failed = state === 'failed'
  const planMeta = getWebPlanMeta(planCode)
  const isPrivateTutoring = (planCode || '').trim().toLowerCase() === PRIVATE_TUTORING_PLAN_CODE
  const isVerbalOnly = planMeta?.scope === 'verbal'
  const isCombo = planMeta?.scope === 'combo'
  const paidMessage = isPrivateTutoring
    ? `مبروك ! تم تأكيد اشتراكك في كورس التأسيس الفردي الخاص مع أ. علي مغربي، وفتح كامل محتوى «${QUANT_COURSE_TITLE}» في حسابك، كما أرسلنا لك تفاصيل المتابعة على بريدك الإلكتروني.`
    : isCombo
      ? `مبروك ! تم تأكيد الاشتراك وتفعيل كورس «${QUANT_COURSE_TITLE}» وكورس «${VERBAL_COURSE_TITLE}» معًا في حسابك لمدة 6 أشهر.`
      : isVerbalOnly
        ? `مبروك ! تم تأكيد الاشتراك وتفعيل كورس «${VERBAL_COURSE_TITLE}» في حسابك لمدة 6 أشهر.`
        : `مبروك ! تم تأكيد الاشتراك وتفعيل كورس «${QUANT_COURSE_TITLE}» في حسابك، ويمكنك البدء الآن.`

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'linear-gradient(135deg, #2D174B 0%, #3D1070 100%)' }}>
      <div className="bg-white rounded-3xl shadow-brand-lg p-10 max-w-md w-full text-center">

        <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 ${paid ? 'gradient-bg' : failed ? 'bg-red-100' : 'bg-amber-100'}`}>
          {paid
            ? <CheckCircle size={40} className="text-white" />
            : failed
              ? <XCircle size={40} className="text-red-500" />
              : <Clock3 size={40} className="text-amber-600" />}
        </div>

        <h1 className="text-2xl font-black text-brand-navy mb-2">
          {paid ? 'تم الاشتراك بنجاح ! 🎉' : failed ? 'لم تكتمل عملية الدفع' : 'الدفع قيد التأكيد'}
        </h1>
        <p className="text-gray-500 mb-8 leading-relaxed">
          {paid
            ? paidMessage
            : failed
              ? 'لم تؤكد بوابة الدفع العملية. يمكنك العودة والمحاولة مجددًا دون أي تفعيل مكرر.'
              : state === 'pending'
                ? 'استلمنا عودتك من بوابة الدفع، لكن التأكيد النهائي لم يصل بعد. أعد التحقق بعد لحظات.'
                : 'تعذّر التحقق من العملية الآن. أعد المحاولة، وإن تم الخصم سيُفعّل الكورس تلقائيًا فور وصول التأكيد.'}
        </p>

        {paid && paymentId && (
          <p className="text-xs text-gray-400 mb-6">رقم العملية: <span className="font-mono">{paymentId}</span></p>
        )}

        <div className="space-y-3">
          {paid && isPrivateTutoring && (
            <Link to={PRIVATE_TUTORING_PATH} className="btn-primary w-full py-4 text-lg block text-center">
              متابعة الكورس الفردي الخاص ←
            </Link>
          )}
          {paid && isVerbalOnly && (
            <Link to={VERBAL_DASHBOARD_PATH} className="btn-primary w-full py-4 text-lg block text-center">
              ابدأ كورس {VERBAL_COURSE_TITLE} ←
            </Link>
          )}
          {paid && !isVerbalOnly && courseId && (
            <Link to={`/learn/${courseId}`} className="btn-primary w-full py-4 text-lg block text-center">
              {isCombo ? `ابدأ كورس «${QUANT_COURSE_TITLE}» الآن ←` : 'ابدأ الدراسة الآن ←'}
            </Link>
          )}
          {paid && isCombo && (
            <Link to={VERBAL_DASHBOARD_PATH} className="btn-outline w-full py-3 block text-center font-bold">
              الدخول إلى كورس {VERBAL_COURSE_TITLE}
            </Link>
          )}
          {paid && !isVerbalOnly && courseId && EXAM_PLAN_COURSE_IDS.has(courseId) && (
            <Link to={EXAM_PLAN_PATH} className="btn-outline w-full py-3 flex items-center justify-center gap-2">
              <CalendarCheck size={17} aria-hidden="true" />
              حدّد موعد اختبارك
            </Link>
          )}
          {!paid && (
            <button type="button" onClick={() => void checkPayment(false)} className="qm-primary w-full py-4">
              <RefreshCw size={17} />
              تحقق مرة أخرى
            </button>
          )}
          {failed && (planCode || courseId) && (
            <Link to={planCode ? `/checkout?plan=${encodeURIComponent(planCode)}` : `/checkout/${courseId}`} className="btn-outline w-full py-3 block text-center">
              العودة للدفع
            </Link>
          )}
          <Link to="/dashboard" className="btn-outline w-full py-3 block text-center">
            <BookOpen size={16} className="inline ml-1" />
            لوحة التحكم
          </Link>
        </div>
      </div>
    </div>
  )
}
