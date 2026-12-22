import { supabase } from './supabase'
import {
  clearAttributionStorage,
  isValidSelfReportedSource,
  readCurrentAttributionFromStorage,
  syncAttributionWithStorage,
  type ConsentState,
  type SelfReportedSource,
  type StoredAttribution,
} from './attributionCore'

export {
  ATTRIBUTION_TTL_DAYS,
  CAMPAIGN_LINKS,
  SELF_REPORTED_LABELS,
  SELF_REPORTED_OPTIONS,
  buildUtmCampaignKey,
  computeCampaignMetrics,
  isCheckoutReturnPath,
  resolveCampaignDisplayLabel,
  type CampaignLinkDefinition,
  type SelfReportedSource,
  type StoredAttribution,
} from './attributionCore'

const SURVEY_PENDING_KEY = 'qm_referral_survey_pending'
const SURVEY_DONE_PREFIX = 'qm_referral_survey_done:'

function safeLocalStorage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

function safeSessionStorage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.sessionStorage : null } catch { return null }
}

export function clearStoredAttribution() {
  clearAttributionStorage(safeLocalStorage(), safeSessionStorage())
}

export function captureAttribution(search: string, consent: ConsentState): StoredAttribution | null {
  try {
    return syncAttributionWithStorage({
      search,
      consent,
      localStore: safeLocalStorage(),
      sessionStore: safeSessionStorage(),
    })
  } catch {
    return null
  }
}

export function getStoredAttribution(consent: ConsentState): StoredAttribution | null {
  try {
    return readCurrentAttributionFromStorage({
      consent,
      localStore: safeLocalStorage(),
      sessionStore: safeSessionStorage(),
    })
  } catch {
    return null
  }
}

/**
 * Persists captured first/last UTM attribution to Supabase via SECURITY DEFINER RPC.
 * Strictly non-blocking and failure-isolated: never throws and never blocks signup/login/checkout.
 */
export async function saveStudentAttributionToServer(consent: ConsentState): Promise<void> {
  try {
    const stored = getStoredAttribution(consent)
    if (!stored) return

    const { error } = await supabase.rpc('record_student_attribution', {
      p_first_source: stored.first.utm_source,
      p_first_medium: stored.first.utm_medium,
      p_first_campaign: stored.first.utm_campaign,
      p_first_content: stored.first.utm_content,
      p_first_seen_at: stored.first.seen_at,
      p_last_source: stored.last.utm_source,
      p_last_medium: stored.last.utm_medium,
      p_last_campaign: stored.last.utm_campaign,
      p_last_content: stored.last.utm_content,
      p_last_seen_at: stored.last.seen_at,
    })

    if (!error) {
      clearStoredAttribution()
    }
  } catch {
    // Attribution failure must never affect signup, login, or payment.
  }
}

export async function saveStudentReferralSurvey(source: SelfReportedSource): Promise<boolean> {
  if (!isValidSelfReportedSource(source)) return false
  try {
    const { data, error } = await supabase.rpc('record_student_self_reported_source', {
      p_source: source,
    })
    return !error && Boolean(data)
  } catch {
    return false
  }
}

export function markReferralSurveyPending(studentId: string) {
  try {
    const session = safeSessionStorage()
    const local = safeLocalStorage()
    if (local?.getItem(`${SURVEY_DONE_PREFIX}${studentId}`) === '1') return
    session?.setItem(SURVEY_PENDING_KEY, studentId)
  } catch {
    // Ignore storage unavailability
  }
}

export function isReferralSurveyPending(studentId: string): boolean {
  try {
    const local = safeLocalStorage()
    if (local?.getItem(`${SURVEY_DONE_PREFIX}${studentId}`) === '1') return false
    const session = safeSessionStorage()
    return session?.getItem(SURVEY_PENDING_KEY) === studentId
  } catch {
    return false
  }
}

export function clearReferralSurveyPending(studentId?: string) {
  try {
    safeSessionStorage()?.removeItem(SURVEY_PENDING_KEY)
    if (studentId) {
      safeLocalStorage()?.setItem(`${SURVEY_DONE_PREFIX}${studentId}`, '1')
    }
  } catch {
    // Ignore storage unavailability
  }
}
