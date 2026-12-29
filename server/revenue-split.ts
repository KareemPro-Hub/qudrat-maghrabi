export type PlanScope = 'quantitative' | 'verbal' | 'combo'
export type WebPlanCode = 'quant_6m' | 'verbal_6m' | 'combo_6m' | 'private_tutoring'

export const ACTIVE_WEB_PLAN_CODES = new Set<string>(['quant_6m', 'verbal_6m', 'combo_6m', 'private_tutoring'])

export const PLAN_SPLIT_CONFIG: Record<WebPlanCode, {
  scope: PlanScope
  verbalShareBps: number
  durationMonths: number
  priceMinor: number
  currency: 'SAR'
  nameAr: string
}> = {
  quant_6m: {
    scope: 'quantitative',
    verbalShareBps: 0,
    durationMonths: 6,
    priceMinor: 11900,
    currency: 'SAR',
    nameAr: 'بابا الكمي',
  },
  verbal_6m: {
    scope: 'verbal',
    verbalShareBps: 5000,
    durationMonths: 6,
    priceMinor: 11900,
    currency: 'SAR',
    nameAr: 'بابا اللفظي',
  },
  combo_6m: {
    scope: 'combo',
    verbalShareBps: 2500,
    durationMonths: 6,
    priceMinor: 19900,
    currency: 'SAR',
    nameAr: 'الباكدج الشامل',
  },
  private_tutoring: {
    scope: 'quantitative',
    verbalShareBps: 0,
    durationMonths: 6,
    priceMinor: 250000,
    currency: 'SAR',
    nameAr: 'كورس التأسيس الفردي الخاص مع المعلم',
  },
}

export type RevenueSplitBreakdown = {
  grossAmountMinor: number
  verbalShareBps: number
  platformShareBps: number
  verbalShareMinor: number
  platformShareMinor: number
}

export type RevenueSplitRow = {
  plan_code: string
  plan_scope: PlanScope
  gross_display_minor: number
  verbal_share_bps: number
  verbal_share_minor: number
  platform_share_minor: number
}

export type RevenueSplitSummary = {
  totalOrders: number
  grossMinor: number
  verbalTotalMinor: number
  platformTotalMinor: number
  byScope: Record<PlanScope, {
    orders: number
    grossMinor: number
    verbalMinor: number
    platformMinor: number
  }>
}

export function isWebPlanCode(value: string | null | undefined): value is WebPlanCode {
  return typeof value === 'string' && ACTIVE_WEB_PLAN_CODES.has(value.trim().toLowerCase())
}

export function getPlanScope(planCode: string | null | undefined): PlanScope {
  const normalized = (planCode || '').trim().toLowerCase()
  if (normalized === 'verbal_6m') return 'verbal'
  if (normalized === 'combo_6m') return 'combo'
  return 'quantitative'
}

export function getVerbalShareBpsForPlan(planCode: string | null | undefined): number {
  const normalized = (planCode || '').trim().toLowerCase()
  if (normalized === 'verbal_6m') return 5000
  if (normalized === 'combo_6m') return 2500
  return 0
}

export function calculateRevenueSplit(
  grossAmountMinor: number,
  verbalShareBps: number,
): RevenueSplitBreakdown {
  if (!Number.isSafeInteger(grossAmountMinor) || grossAmountMinor < 0) {
    throw new RangeError('grossAmountMinor must be a non-negative safe integer')
  }
  if (!Number.isSafeInteger(verbalShareBps) || verbalShareBps < 0 || verbalShareBps > 10000) {
    throw new RangeError('verbalShareBps must be an integer between 0 and 10000')
  }

  const verbalShareMinor = Math.round((grossAmountMinor * verbalShareBps) / 10000)
  const platformShareMinor = grossAmountMinor - verbalShareMinor

  return {
    grossAmountMinor,
    verbalShareBps,
    platformShareBps: 10000 - verbalShareBps,
    verbalShareMinor,
    platformShareMinor,
  }
}

export function calculatePlanRevenueSplit(
  planCode: string | null | undefined,
  grossAmountMinor: number,
  explicitVerbalShareBps?: number | null,
): RevenueSplitBreakdown {
  const bps = typeof explicitVerbalShareBps === 'number' && Number.isSafeInteger(explicitVerbalShareBps)
    ? explicitVerbalShareBps
    : getVerbalShareBpsForPlan(planCode)
  return calculateRevenueSplit(grossAmountMinor, bps)
}

export function aggregateRevenueSplits(rows: RevenueSplitRow[]): RevenueSplitSummary {
  const summary: RevenueSplitSummary = {
    totalOrders: 0,
    grossMinor: 0,
    verbalTotalMinor: 0,
    platformTotalMinor: 0,
    byScope: {
      quantitative: { orders: 0, grossMinor: 0, verbalMinor: 0, platformMinor: 0 },
      verbal: { orders: 0, grossMinor: 0, verbalMinor: 0, platformMinor: 0 },
      combo: { orders: 0, grossMinor: 0, verbalMinor: 0, platformMinor: 0 },
    },
  }

  for (const row of rows) {
    const scope: PlanScope = row.plan_scope === 'verbal' || row.plan_scope === 'combo'
      ? row.plan_scope
      : 'quantitative'
    const gross = Number(row.gross_display_minor) || 0
    const verbal = Number(row.verbal_share_minor) || 0
    const platform = Number(row.platform_share_minor) || 0

    summary.totalOrders += 1
    summary.grossMinor += gross
    summary.verbalTotalMinor += verbal
    summary.platformTotalMinor += platform

    const bucket = summary.byScope[scope]
    bucket.orders += 1
    bucket.grossMinor += gross
    bucket.verbalMinor += verbal
    bucket.platformMinor += platform
  }

  return summary
}

export function isCouponApplicableToCheckoutTarget(params: {
  appliesTo: 'platform' | 'course'
  targetCourseId: string | null | undefined
  courseId: string
  plan: {
    plan_scope: PlanScope
    bundle_course_id: string
    secondary_course_id: string | null
  } | null
}): boolean {
  if (params.plan) {
    if (params.appliesTo === 'platform') return true
    return (
      params.appliesTo === 'course'
      && params.plan.plan_scope !== 'combo'
      && !params.plan.secondary_course_id
      && Boolean(params.targetCourseId)
      && params.targetCourseId === params.plan.bundle_course_id
    )
  }
  return (
    params.appliesTo === 'course'
    && Boolean(params.targetCourseId)
    && params.targetCourseId === params.courseId
  )
}
