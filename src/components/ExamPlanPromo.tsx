import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EXAM_PLAN_PATH } from '../lib/examPlan'
import '../styles/exam-plan-promo.css'

export default function ExamPlanPromo() {
  return (
    <section className="exam-plan-promo" aria-labelledby="exam-plan-promo-title">
      <div className="exam-plan-promo__copy">
        <h2 id="exam-plan-promo-title">خطة اختبارك جاهزة</h2>
        <p>حدّد موعد اختبارك، ونرتّب لك الدروس ونماذج الأسئلة يومًا بيوم.</p>
        <Link to={EXAM_PLAN_PATH}>لنبدأ <ArrowLeft aria-hidden="true" /></Link>
      </div>
      <div className="exam-plan-promo__visual">
        <div className="exam-plan-promo__dial">
          <div className="exam-plan-promo__face">
            <strong dir="ltr">18</strong>
            <span>يوم باقي على الاختبار</span>
            <small>مثال</small>
          </div>
        </div>
      </div>
    </section>
  )
}
