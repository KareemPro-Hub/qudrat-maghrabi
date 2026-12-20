import { supabase } from './supabase'

export const STUDENT_POINTS_PATH = '/dashboard/points'
export const STUDENT_POINTS_LABEL = 'نقاطي والمتصدرين'
export const STAR_THRESHOLD = 3000

export type PointsLevelKey = 'beginner' | 'diligent' | 'achiever' | 'champion' | 'star'

export interface PointsLeaderboardEntry {
  rank: number
  display_name: string
  weekly_points: number
  total_points: number
  level_label: string
  is_star: boolean
  is_me: boolean
}

export interface PointEventRow {
  id: string
  event_type: string
  points: number
  label_ar: string
  created_at: string
}

export interface StudentPointsSummary {
  student_name: string
  total_points: number
  weekly_points: number
  level_key: PointsLevelKey
  level_label: string
  next_level_label: string | null
  next_level_points: number
  progress_percent: number
  streak_days: number
  star_threshold: number
  is_star: boolean
  star_achieved_at: string | null
  star_reward_claimed: boolean
  star_reward_claimed_at: string | null
  star_reward_extended_until: string | null
  my_weekly_rank: number | null
  points_to_top5: number
  leaderboard_top5: PointsLeaderboardEntry[]
  recent_events: PointEventRow[]
}

export interface ClaimStarRewardResult {
  success: boolean
  code: string
  message: string
  extended_count?: number
  new_expires_at?: string | null
}

export interface AdminLeaderboardStudent {
  student_id: string
  full_name: string
  email: string | null
  weekly_points: number
  total_points: number
  level_label: string
  is_star: boolean
  reward_claimed: boolean
}

export interface AdminPointsLeaderboard {
  top5_weekly: AdminLeaderboardStudent[]
  top5_overall: AdminLeaderboardStudent[]
  stars_count: number
}

export const POINTS_LEVELS: {
  key: PointsLevelKey
  label: string
  minPoints: number
  rangeLabel: string
}[] = [
  { key: 'beginner', label: 'مبتدئ واعد', minPoints: 0, rangeLabel: '0 – 199 نقطة' },
  { key: 'diligent', label: 'مجتهد', minPoints: 200, rangeLabel: '200 – 599 نقطة' },
  { key: 'achiever', label: 'متفوّق', minPoints: 600, rangeLabel: '600 – 1,499 نقطة' },
  { key: 'champion', label: 'بطل القدرات', minPoints: 1500, rangeLabel: '1,500 – 2,999 نقطة' },
  { key: 'star', label: 'نجم القدرات', minPoints: 3000, rangeLabel: '3,000 نقطة فأكثر' },
]

export const POINTS_EARNING_RULES: { title: string; points: string; note: string }[] = [
  { title: 'إكمال درس فيديو', points: '+10 نقاط', note: 'تُحتسب تلقائيًا عند إتمام الدرس' },
  { title: 'إكمال اختبار درس أو قسم ذهبي', points: '+20 نقطة', note: 'ومكافأة +15 نقطة إضافية عند 90% فأعلى' },
  { title: 'إكمال تحدّي المحاكاة', points: '+30 نقطة', note: 'ومكافأة +20 نقطة إضافية عند 90% فأعلى' },
  { title: 'تصحيح سؤال من «أخطائي»', points: '+5 نقاط', note: 'لكل سؤال تجتازه بنجاح' },
  { title: 'إنجاز مهام اليوم في «خطة اختبارك»', points: '+15 نقطة', note: 'مرة يوميًا عند إكمال مهام يومك' },
  { title: 'سلسلة التزام متواصلة', points: '+25 / +100', note: '25 نقطة لـ 7 أيام، و100 نقطة لـ 30 يوم' },
]

export async function fetchStudentPointsSummary(): Promise<StudentPointsSummary | null> {
  try {
    const { data, error } = await supabase.rpc('get_student_points_summary')
    if (error || !data || typeof data !== 'object') return null
    const raw = data as Partial<StudentPointsSummary>
    return {
      student_name: raw.student_name || 'طالب قدرات المغربي',
      total_points: Number(raw.total_points) || 0,
      weekly_points: Number(raw.weekly_points) || 0,
      level_key: (raw.level_key as PointsLevelKey) || 'beginner',
      level_label: raw.level_label || 'مبتدئ واعد',
      next_level_label: raw.next_level_label ?? null,
      next_level_points: Number(raw.next_level_points) || 200,
      progress_percent: Number(raw.progress_percent) || 0,
      streak_days: Number(raw.streak_days) || 0,
      star_threshold: Number(raw.star_threshold) || STAR_THRESHOLD,
      is_star: Boolean(raw.is_star),
      star_achieved_at: raw.star_achieved_at ?? null,
      star_reward_claimed: Boolean(raw.star_reward_claimed),
      star_reward_claimed_at: raw.star_reward_claimed_at ?? null,
      star_reward_extended_until: raw.star_reward_extended_until ?? null,
      my_weekly_rank: raw.my_weekly_rank ?? null,
      points_to_top5: Number(raw.points_to_top5) || 0,
      leaderboard_top5: Array.isArray(raw.leaderboard_top5) ? raw.leaderboard_top5.slice(0, 5) : [],
      recent_events: Array.isArray(raw.recent_events) ? raw.recent_events : [],
    }
  } catch {
    return null
  }
}

export async function claimStarPointsReward(): Promise<ClaimStarRewardResult> {
  const { data, error } = await supabase.rpc('claim_star_points_reward')
  if (error) {
    return {
      success: false,
      code: 'error',
      message: 'تعذّر تفعيل المكافأة الآن. حاول مرة أخرى.',
    }
  }
  const res = (data || {}) as Partial<ClaimStarRewardResult>
  return {
    success: Boolean(res.success),
    code: res.code || 'unknown',
    message: res.message || (res.success ? 'تم تمديد اشتراكك 30 يوم مجانًا!' : 'تعذّر تفعيل المكافأة.'),
    extended_count: res.extended_count,
    new_expires_at: res.new_expires_at ?? null,
  }
}

export async function recordExamPlanDayPoints(): Promise<void> {
  try {
    await supabase.rpc('record_exam_plan_day_points')
  } catch {
    // non-blocking bonus sync
  }
}

export async function fetchAdminPointsLeaderboard(): Promise<AdminPointsLeaderboard | null> {
  try {
    const { data, error } = await supabase.rpc('get_admin_points_leaderboard')
    if (error || !data || typeof data !== 'object') return null
    const raw = data as Partial<AdminPointsLeaderboard>
    return {
      top5_weekly: Array.isArray(raw.top5_weekly) ? raw.top5_weekly.slice(0, 5) : [],
      top5_overall: Array.isArray(raw.top5_overall) ? raw.top5_overall.slice(0, 5) : [],
      stars_count: Number(raw.stars_count) || 0,
    }
  } catch {
    return null
  }
}
