export type PlanScope = 'quantitative' | 'verbal' | 'combo'
export type WebPlanCode = 'quant_6m' | 'verbal_6m' | 'combo_6m' | 'private_tutoring'

export const QUANT_COURSE_TITLE = 'بابا الكمي'
export const VERBAL_COURSE_TITLE = 'بابا اللفظي'
export const PRIVATE_TUTORING_TITLE = 'كورس التأسيس الفردي الخاص مع المعلم'

export const ACTIVE_WEB_PLAN_CODES = new Set<string>(['quant_6m', 'verbal_6m', 'combo_6m', 'private_tutoring'])

export function isWebPlanCode(value: string | null | undefined): value is WebPlanCode {
  return typeof value === 'string' && ACTIVE_WEB_PLAN_CODES.has(value.trim().toLowerCase())
}

export interface WebPlanDisplayMeta {
  code: WebPlanCode
  scope: PlanScope
  nameAr: string
  cardTitle: string
  subtitle: string
  kicker: string
  priceSar: number
  durationMonths: number
  checkoutSummary: string
  verbalShareLabel: string
}

export const WEB_PLANS_BY_CODE: Record<WebPlanCode, WebPlanDisplayMeta> = {
  quant_6m: {
    code: 'quant_6m',
    scope: 'quantitative',
    nameAr: QUANT_COURSE_TITLE,
    cardTitle: QUANT_COURSE_TITLE,
    subtitle: 'القسم الكمي كاملًا مع أ. علي مغربي',
    kicker: 'لمدة 6 أشهر',
    priceSar: 119,
    durationMonths: 6,
    checkoutSummary: `اشتراك لمدة 6 أشهر يفتح كورس «${QUANT_COURSE_TITLE}» كاملًا (دورة التأسيس وبنوك الأسئلة والأقسام الذهبية).`,
    verbalShareLabel: '0%',
  },
  verbal_6m: {
    code: 'verbal_6m',
    scope: 'verbal',
    nameAr: VERBAL_COURSE_TITLE,
    cardTitle: VERBAL_COURSE_TITLE,
    subtitle: 'اللفظي فقط — تأسيس وتدريب شامل',
    kicker: 'لمدة 6 أشهر',
    priceSar: 119,
    durationMonths: 6,
    checkoutSummary: `اشتراك لمدة 6 أشهر يفتح كورس «${VERBAL_COURSE_TITLE}» (القسم اللفظي كاملًا).`,
    verbalShareLabel: '50%',
  },
  combo_6m: {
    code: 'combo_6m',
    scope: 'combo',
    nameAr: 'الباكدج الشامل',
    cardTitle: 'الباكدج الشامل',
    subtitle: `كورس ${QUANT_COURSE_TITLE} + كورس ${VERBAL_COURSE_TITLE} معًا`,
    kicker: 'لمدة 6 أشهر',
    priceSar: 199,
    durationMonths: 6,
    checkoutSummary: `اشتراك لمدة 6 أشهر يفتح لك القسمين معًا تلقائيًا في حسابك: كورس «${QUANT_COURSE_TITLE}» + كورس «${VERBAL_COURSE_TITLE}».`,
    verbalShareLabel: '25%',
  },
  private_tutoring: {
    code: 'private_tutoring',
    scope: 'quantitative',
    nameAr: PRIVATE_TUTORING_TITLE,
    cardTitle: PRIVATE_TUTORING_TITLE,
    subtitle: 'تأسيس فردي مباشر مع أ. علي مغربي + كامل محتوى بابا الكمي',
    kicker: 'كورس فردي خاص',
    priceSar: 2500,
    durationMonths: 6,
    checkoutSummary: `اشتراك كورس التأسيس الفردي الخاص مع أ. علي مغربي (2500 ريال)، يشمل المتابعة الفردية المباشرة وفتح كامل محتوى «${QUANT_COURSE_TITLE}» على المنصة لمدة 6 أشهر.`,
    verbalShareLabel: '0%',
  },
}

export function getWebPlanMeta(planCode: string | null | undefined): WebPlanDisplayMeta | null {
  if (!planCode) return null
  const normalized = planCode.trim().toLowerCase()
  return isWebPlanCode(normalized) ? WEB_PLANS_BY_CODE[normalized] : null
}
