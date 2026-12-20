import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CalendarCheck, Check, ClipboardList } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { recordExamPlanDayPoints } from '../lib/studentPoints'
import {
  EXAM_TRACKS, canUseExamTrack, examDateAfter, examDaysBetween, examToday, formatExamDate,
  formatExamNumber, scheduleExamPlan, tasksForExamTrack, type ExamPlan, type ExamPlanAccess,
  type ExamTask, type ExamTrack,
} from '../lib/examPlan'
import '../styles/exam-plan.css'

const PLAN_FIELDS = 'starts_on, exam_date, track, task_ids'

type Props = {
  studentId: string
  access: ExamPlanAccess
  tasks: ExamTask[]
  pricingPath: string
  unavailable: boolean
}

export default function ExamPlanPanel({ studentId, access, tasks, pricingPath, unavailable }: Props) {
  const [today, setToday] = useState(examToday)
  const [plan, setPlan] = useState<ExamPlan | null>(null)
  const [reading, setReading] = useState(true)
  const [readError, setReadError] = useState(false)
  const [editing, setEditing] = useState(false)
  const [examDate, setExamDate] = useState('')
  const [track, setTrack] = useState<ExamTrack | ''>('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const hasAccess = access.foundation || access.golden

  useEffect(() => {
    if (!hasAccess || unavailable) return
    let current = true
    supabase.from('student_exam_plans').select(PLAN_FIELDS).eq('student_id', studentId).maybeSingle()
      .then(({ data, error }) => {
        if (!current) return
        setReadError(Boolean(error))
        setPlan(data as ExamPlan | null)
        setReading(false)
      })
    return () => { current = false }
  }, [studentId, hasAccess, unavailable])

  useEffect(() => {
    const timer = window.setInterval(() => setToday(examToday()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    const start = examToday()
    if (!track || !canUseExamTrack(track, access) || saving) return
    if (examDate <= start) {
      setToday(start)
      setSaveError('اختر موعدًا بعد اليوم.')
      return
    }

    setSaving(true)
    setSaveError('')
    const taskIds = tasksForExamTrack(tasks, track).filter(task => !task.complete).map(task => task.key)
    const { data, error } = await supabase.from('student_exam_plans').upsert({
      student_id: studentId,
      starts_on: start,
      exam_date: examDate,
      track,
      task_ids: taskIds,
    }).select(PLAN_FIELDS).single()

    setSaving(false)
    if (error || !data) {
      setSaveError('تعذّر حفظ الخطة. حاول مرة أخرى.')
      return
    }
    setToday(start)
    setPlan(data as ExamPlan)
    setEditing(false)
  }

  const trackAvailable = plan && canUseExamTrack(plan.track, access)

  return (
    <section className="student-panel simple-view active exam-plan" data-panel="plan" aria-labelledby="exam-plan-title">
      <div className="simple-view-head">
        <div>
          <h2 id="exam-plan-title">خطة اختبارك</h2>
          <p>حدّد موعد اختبارك، وخذ خطة مذاكرة يومية على حسب مسارك.</p>
        </div>
        <span className="simple-view-icon"><CalendarCheck aria-hidden="true" /></span>
      </div>

      {unavailable || readError ? (
        <article className="exam-plan-card" role="alert">
          <p>تعذّر تحميل بيانات الخطة. حدّث الصفحة وحاول مرة أخرى.</p>
        </article>
      ) : !hasAccess ? (
        <article className="files-locked-callout">
          <div><h3>خطة اختبارك للمشتركين</h3><p>اشترك لتوزيع الدروس والتدريبات حتى موعد اختبارك.</p></div>
          <Link to={pricingPath} className="primary-study-button compact">عرض الاشتراكات</Link>
        </article>
      ) : reading ? (
        <article className="exam-plan-card" role="status">جاري تحميل خطتك…</article>
      ) : !plan || editing || !trackAvailable ? (
        <form className="exam-plan-card exam-plan-form" onSubmit={save}>
          {plan && !trackAvailable && <p role="status">اختر أحد المسارات المتاحة في اشتراكك الحالي.</p>}
          <label className="exam-plan-date">
            <strong>موعد اختبارك</strong>
            <input
              type="date" min={examDateAfter(today, 1)} max="9999-12-31" value={examDate} required
              onChange={event => setExamDate(event.target.value)}
            />
          </label>

          <fieldset>
            <legend>كيف تحب تستعد ؟</legend>
            <div className="exam-plan-tracks">
              {EXAM_TRACKS.map(option => {
                const allowed = canUseExamTrack(option.id, access)
                return (
                  <label className="exam-plan-track" key={option.id}>
                    <input type="radio" name="exam-track" value={option.id} checked={track === option.id}
                      disabled={!allowed} onChange={() => setTrack(option.id)} required />
                    <span>
                      <strong>{option.title}</strong>
                      <small>{allowed ? option.description : 'يتطلب اشتراكًا يغطي هذا المسار.'}</small>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          {saveError && <p className="exam-plan-error" role="alert">{saveError}</p>}
          <div className="exam-plan-actions">
            <button className="primary-study-button compact" disabled={saving || !track || !examDate}>
              {saving ? 'جاري الحفظ…' : 'احفظ خطتي'}
            </button>
            {editing && trackAvailable && (
              <button type="button" disabled={saving} className="secondary-button" onClick={() => setEditing(false)}>إلغاء</button>
            )}
          </div>
        </form>
      ) : (
        <ExamPlanSchedule plan={plan} today={today} tasks={tasks} onEdit={() => {
          setExamDate(plan.exam_date > today ? plan.exam_date : '')
          setTrack(plan.track)
          setSaveError('')
          setEditing(true)
        }} />
      )}
    </section>
  )
}

function ExamPlanSchedule({ plan, today, tasks, onEdit }: {
  plan: ExamPlan; today: string; tasks: ExamTask[]; onEdit: () => void
}) {
  const groups = scheduleExamPlan(plan, tasks)
  const scheduled = groups.flatMap(group => group.tasks)
  const completed = scheduled.filter(task => task.complete).length
  const remainingDays = examDaysBetween(today, plan.exam_date)
  const overdue = groups.filter(group => group.date < today)
    .flatMap(group => group.tasks.filter(task => !task.complete))
  const todayGroup = groups.find(group => group.date === today)
  const todayAllDone = Boolean(todayGroup && todayGroup.tasks.length > 0 && todayGroup.tasks.every(t => t.complete))

  useEffect(() => {
    if (todayAllDone) {
      void recordExamPlanDayPoints()
    }
  }, [todayAllDone, today])

  return (
    <>
      <div className="exam-plan-overview exam-plan-card">
        <div>
          <p>{EXAM_TRACKS.find(option => option.id === plan.track)?.title}</p>
          <h3>{remainingDays > 0 ? `الأيام المتبقية · ${formatExamNumber(remainingDays)}`
            : remainingDays === 0 ? 'اختبارك اليوم' : 'مرّ موعد اختبارك'}</h3>
          <p>موعد الاختبار · {formatExamDate(plan.exam_date)}</p>
        </div>
        <div>
          {scheduled.length > 0 && (
            <p>المهام المنجزة · {formatExamNumber(completed)} من {formatExamNumber(scheduled.length)}</p>
          )}
          <button type="button" className="secondary-button" onClick={onEdit}>تعديل الخطة</button>
        </div>
      </div>

      {scheduled.length === 0 ? (
        <article className="exam-plan-card" role="status">
          {plan.task_ids.length === 0 ? 'لا توجد مهام متبقية لهذا المسار.' : 'مهام الخطة غير متاحة حاليًا. يمكنك تعديل الخطة.'}
        </article>
      ) : (
        <div className="exam-plan-days">
          {overdue.length > 0 && (
            <article className="exam-plan-card exam-plan-day">
              <h3>المهام المتأخرة</h3>
              <ExamTaskList tasks={overdue} />
            </article>
          )}
          {remainingDays > 0 && !todayGroup && (
            <article className="exam-plan-card exam-plan-day"><h3>مهام اليوم</h3><p>ما عندك مهام مجدولة اليوم.</p></article>
          )}
          {groups.map(group => (
            <details className="exam-plan-card exam-plan-day" key={group.date} open={group.date === today}>
              <summary>
                <span><strong>{group.date === today ? 'مهام اليوم' : `اليوم ${formatExamNumber(group.day)}`}</strong>
                  <small>{formatExamDate(group.date)}</small>
                </span>
                <span>{formatExamNumber(group.tasks.filter(task => task.complete).length)} من {formatExamNumber(group.tasks.length)}</span>
              </summary>
              <ExamTaskList tasks={group.tasks} />
            </details>
          ))}
        </div>
      )}
    </>
  )
}

function ExamTaskList({ tasks }: { tasks: ExamTask[] }) {
  return (
    <ul className="exam-plan-task-list">
      {tasks.map(task => (
        <li key={task.key}>
          <Link to={task.href} state={{ fromExamPlan: true }}>
            <span className="exam-plan-task-icon">{task.complete ? <Check aria-hidden="true" /> : <ClipboardList aria-hidden="true" />}</span>
            <span><small>{task.kind}{task.complete && ' · مكتملة'}</small><strong>{task.title}</strong></span>
            <ArrowLeft className="exam-plan-task-arrow" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  )
}
