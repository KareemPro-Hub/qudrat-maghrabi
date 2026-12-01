import { GOLDEN_SECTIONS_COURSE_ID } from './goldenSections'

export const FOUNDATION_COURSE_ID = '40176e62-f9e8-4a85-82ce-5cfb8e65c15c'
export const EXAM_PLAN_COURSE_IDS = new Set([
  FOUNDATION_COURSE_ID,
  GOLDEN_SECTIONS_COURSE_ID,
  '2f752859-5987-40f8-8e1d-6ae6763dae7c', // Parent course for the combined package.
])

export const EXAM_PLAN_PATH = '/dashboard?tab=plan'

export const EXAM_TRACKS = [
  { id: 'combined', title: 'التأسيس والأقسام الذهبية', description: 'دروس التأسيس وتدريبات الأقسام الذهبية واختباراتها.' },
  { id: 'foundation', title: 'التأسيس فقط', description: 'دروس التأسيس والاختبارات المرتبطة بها.' },
  { id: 'golden', title: 'الأقسام الذهبية فقط', description: 'تدريبات الأقسام الذهبية واختباراتها.' },
] as const

export type ExamTrack = typeof EXAM_TRACKS[number]['id']
export type ExamPlanAccess = Record<Exclude<ExamTrack, 'combined'>, boolean>
export type ExamTask = {
  key: string
  track: Exclude<ExamTrack, 'combined'>
  kind: 'درس' | 'تدريب' | 'اختبار'
  title: string
  href: string
  complete: boolean
}
export type ExamPlan = { starts_on: string; exam_date: string; track: ExamTrack; task_ids: string[] }

const DAY_MS = 86_400_000
const riyadhDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' })
const arabicDate = new Intl.DateTimeFormat('ar-SA', {
  calendar: 'gregory', timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
})
const arabicNumber = new Intl.NumberFormat('ar-SA')

export function examToday(now = new Date()) {
  const parts = Object.fromEntries(riyadhDate.formatToParts(now).map(({ type, value }) => [type, value]))
  return `${parts.year.padStart(4, '0')}-${parts.month.padStart(2, '0')}-${parts.day.padStart(2, '0')}`
}

export function examDaysBetween(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS
}

export function examDateAfter(date: string, days: number) {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10)
}

export function formatExamDate(date: string) {
  return arabicDate.format(new Date(date))
}

export function formatExamNumber(number: number) {
  return arabicNumber.format(number)
}

export function canUseExamTrack(track: ExamTrack, access: ExamPlanAccess) {
  return track === 'combined' ? access.foundation && access.golden : access[track]
}

export function tasksForExamTrack(tasks: ExamTask[], track: ExamTrack) {
  return tasks.filter(task => track === 'combined' || task.track === track)
}

export function scheduleExamPlan(plan: ExamPlan, tasks: ExamTask[]) {
  const availableTasks = new Map(tasksForExamTrack(tasks, plan.track).map(task => [task.key, task]))
  const preparationDays = examDaysBetween(plan.starts_on, plan.exam_date)
  const groups = new Map<string, { date: string; day: number; tasks: ExamTask[] }>()

  plan.task_ids.forEach((id, index) => {
    const task = availableTasks.get(id)
    if (!task) return
    const offset = Math.floor(index * preparationDays / plan.task_ids.length)
    const date = examDateAfter(plan.starts_on, offset)
    const group = groups.get(date)
    if (group) group.tasks.push(task)
    else groups.set(date, { date, day: offset + 1, tasks: [task] })
  })

  return [...groups.values()]
}
