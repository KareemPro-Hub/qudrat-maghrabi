export type ConsentState = 'granted' | 'denied' | null

export type UtmTouch = {
  utm_source: string | null
  utm_medium: string | null
  utm_campaign: string | null
  utm_content: string | null
  seen_at: string
}

export type StoredAttribution = {
  first: UtmTouch
  last: UtmTouch
  expires_at?: number
}

export type SelfReportedSource =
  | 'snapchat'
  | 'tiktok'
  | 'instagram'
  | 'youtube'
  | 'google'
  | 'friend'
  | 'other'

export type CampaignLinkDefinition = {
  id: string
  campaignKey: string
  label: string
  platformLabel: string
  utm_source: string
  utm_medium: string
  utm_campaign: string
  utm_content: string
  url: string
}

export const ATTRIBUTION_TTL_DAYS = 30
export const ATTRIBUTION_TTL_MS = ATTRIBUTION_TTL_DAYS * 24 * 60 * 60 * 1000
export const MAX_UTM_LENGTH = 64

export const SELF_REPORTED_OPTIONS: readonly { value: SelfReportedSource; label: string }[] = [
  { value: 'snapchat', label: 'سناب شات' },
  { value: 'tiktok', label: 'تيك توك' },
  { value: 'instagram', label: 'إنستجرام' },
  { value: 'youtube', label: 'يوتيوب' },
  { value: 'google', label: 'جوجل' },
  { value: 'friend', label: 'صديق' },
  { value: 'other', label: 'أخرى' },
] as const

export const SELF_REPORTED_LABELS: Record<SelfReportedSource, string> = {
  snapchat: 'سناب شات',
  tiktok: 'تيك توك',
  instagram: 'إنستجرام',
  youtube: 'يوتيوب',
  google: 'جوجل',
  friend: 'صديق',
  other: 'أخرى',
}

export function buildUtmCampaignKey(parts: {
  utm_source?: string | null
  utm_medium?: string | null
  utm_campaign?: string | null
  utm_content?: string | null
}): string {
  const s = (parts.utm_source ?? '').trim().toLowerCase()
  const m = (parts.utm_medium ?? '').trim().toLowerCase()
  const c = (parts.utm_campaign ?? '').trim().toLowerCase()
  const ct = (parts.utm_content ?? '').trim().toLowerCase()
  return `utm:${s}|${m}|${c}|${ct}`
}

export const CAMPAIGN_LINKS: readonly CampaignLinkDefinition[] = [
  {
    id: 'snap_mistakes_plan',
    campaignKey: buildUtmCampaignKey({
      utm_source: 'snapchat',
      utm_medium: 'paid',
      utm_campaign: 'launch_2026_12',
      utm_content: 'mistakes_plan',
    }),
    label: 'سناب — أخطائي وخطة اختبارك',
    platformLabel: 'سناب شات (مدفوع)',
    utm_source: 'snapchat',
    utm_medium: 'paid',
    utm_campaign: 'launch_2026_12',
    utm_content: 'mistakes_plan',
    url: 'https://www.qudratmaghrabi.com/?utm_source=snapchat&utm_medium=paid&utm_campaign=launch_2026_12&utm_content=mistakes_plan',
  },
  {
    id: 'snap_exam_simulation',
    campaignKey: buildUtmCampaignKey({
      utm_source: 'snapchat',
      utm_medium: 'paid',
      utm_campaign: 'launch_2026_12',
      utm_content: 'exam_simulation',
    }),
    label: 'سناب — محاكاة الاختبار',
    platformLabel: 'سناب شات (مدفوع)',
    utm_source: 'snapchat',
    utm_medium: 'paid',
    utm_campaign: 'launch_2026_12',
    utm_content: 'exam_simulation',
    url: 'https://www.qudratmaghrabi.com/?utm_source=snapchat&utm_medium=paid&utm_campaign=launch_2026_12&utm_content=exam_simulation',
  },
  {
    id: 'tiktok_bio',
    campaignKey: buildUtmCampaignKey({
      utm_source: 'tiktok',
      utm_medium: 'organic',
      utm_campaign: 'launch_2026_12',
      utm_content: 'bio',
    }),
    label: 'تيك توك — رابط البروفايل',
    platformLabel: 'تيك توك (أورجانيك)',
    utm_source: 'tiktok',
    utm_medium: 'organic',
    utm_campaign: 'launch_2026_12',
    utm_content: 'bio',
    url: 'https://www.qudratmaghrabi.com/?utm_source=tiktok&utm_medium=organic&utm_campaign=launch_2026_12&utm_content=bio',
  },
] as const

const CAMPAIGN_LINK_BY_KEY = new Map<string, CampaignLinkDefinition>(
  CAMPAIGN_LINKS.map((link) => [link.campaignKey, link]),
)

function normalizeArabicDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
}

/**
 * Sanitizes a single UTM parameter:
 * - trims and lowercases
 * - caps length at 64 characters
 * - rejects anything looking like an email address or phone number
 * - permits only safe slug characters [a-z0-9_-] starting with alphanumeric
 */
export function sanitizeUtmValue(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = normalizeArabicDigits(raw.trim()).toLowerCase()
  if (!trimmed || trimmed.length > MAX_UTM_LENGTH) return null

  // Reject anything that looks like an email address
  if (
    trimmed.includes('@')
    || trimmed.includes('%40')
    || trimmed.includes('mailto:')
    || /[a-z0-9._%+-]+\s*(at|\(at\))\s*[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)
  ) {
    return null
  }

  // Reject anything that looks like a phone number
  if (/\d{7,}/.test(trimmed)) return null
  const digitsOnly = trimmed.replace(/\D/g, '')
  if (digitsOnly.length >= 7) {
    const compact = trimmed.replace(/[\s\-_().+]/g, '')
    if (/^(\+?9665|05|5)\d{7,}$/.test(digitsOnly)) return null
    if (compact.length > 0 && digitsOnly.length / compact.length >= 0.6) return null
  }

  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(trimmed)) return null
  return trimmed
}

export function extractUtmTouchFromSearch(search: string, nowMs = Date.now()): UtmTouch | null {
  const params = new URLSearchParams(search)
  const utm_source = sanitizeUtmValue(params.get('utm_source'))
  const utm_medium = sanitizeUtmValue(params.get('utm_medium'))
  const utm_campaign = sanitizeUtmValue(params.get('utm_campaign'))
  const utm_content = sanitizeUtmValue(params.get('utm_content'))

  if (!utm_source && !utm_medium && !utm_campaign && !utm_content) {
    return null
  }

  return {
    utm_source,
    utm_medium,
    utm_campaign,
    utm_content,
    seen_at: new Date(nowMs).toISOString(),
  }
}

export function isValidUtmTouch(value: unknown): value is UtmTouch {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  const s = record.utm_source == null ? null : sanitizeUtmValue(record.utm_source)
  const m = record.utm_medium == null ? null : sanitizeUtmValue(record.utm_medium)
  const c = record.utm_campaign == null ? null : sanitizeUtmValue(record.utm_campaign)
  const ct = record.utm_content == null ? null : sanitizeUtmValue(record.utm_content)
  if (!s && !m && !c && !ct) return false
  if (typeof record.seen_at !== 'string' || !Number.isFinite(Date.parse(record.seen_at))) return false
  return true
}

export function sanitizeStoredAttribution(raw: unknown, nowMs = Date.now()): StoredAttribution | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  if (typeof record.expires_at === 'number' && record.expires_at <= nowMs) return null
  if (!isValidUtmTouch(record.first) || !isValidUtmTouch(record.last)) return null

  const cleanTouch = (touch: UtmTouch): UtmTouch => ({
    utm_source: sanitizeUtmValue(touch.utm_source),
    utm_medium: sanitizeUtmValue(touch.utm_medium),
    utm_campaign: sanitizeUtmValue(touch.utm_campaign),
    utm_content: sanitizeUtmValue(touch.utm_content),
    seen_at: touch.seen_at,
  })

  return {
    first: cleanTouch(record.first),
    last: cleanTouch(record.last),
    ...(typeof record.expires_at === 'number' ? { expires_at: record.expires_at } : {}),
  }
}

export function mergeAttribution(
  existing: StoredAttribution | null,
  incoming: UtmTouch | null,
  ttlMs?: number,
  nowMs = Date.now(),
): StoredAttribution | null {
  if (!existing && !incoming) return null
  const first = existing ? existing.first : incoming!
  const last = incoming ?? existing!.last
  return {
    first,
    last,
    ...(typeof ttlMs === 'number' ? { expires_at: nowMs + ttlMs } : {}),
  }
}

export type StorageLike = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const PERSISTENT_ATTRIBUTION_KEY = 'qm_ad_attribution_v1'
export const SESSION_ATTRIBUTION_KEY = 'qm_ad_attribution_session_v1'
export const SURVEY_PENDING_KEY = 'qm_referral_survey_pending'
export const SURVEY_DONE_PREFIX = 'qm_referral_survey_done:'
export const SURVEY_PENDING_TTL_MS = 24 * 60 * 60 * 1000

function readFromStorage(storage: StorageLike | null | undefined, key: string, nowMs: number): StoredAttribution | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    const parsed = sanitizeStoredAttribution(JSON.parse(raw), nowMs)
    if (!parsed) {
      storage.removeItem(key)
      return null
    }
    return parsed
  } catch {
    try { storage.removeItem(key) } catch { /* ignore */ }
    return null
  }
}

export function clearAttributionStorage(
  localStore?: StorageLike | null,
  sessionStore?: StorageLike | null,
) {
  try { localStore?.removeItem(PERSISTENT_ATTRIBUTION_KEY) } catch { /* ignore */ }
  try { sessionStore?.removeItem(SESSION_ATTRIBUTION_KEY) } catch { /* ignore */ }
}

/**
 * Syncs attribution across localStorage and sessionStorage based strictly on consent:
 * - 'denied': immediately wipes both storages and stores nothing
 * - 'granted': persists first & last touch in localStorage for 30 days
 * - null (undecided): keeps first & last touch in sessionStorage for current visit only
 */
export function syncAttributionWithStorage(params: {
  search: string
  consent: ConsentState
  localStore?: StorageLike | null
  sessionStore?: StorageLike | null
  nowMs?: number
}): StoredAttribution | null {
  const { search, consent, localStore, sessionStore, nowMs = Date.now() } = params

  if (consent === 'denied') {
    clearAttributionStorage(localStore, sessionStore)
    return null
  }

  const incoming = extractUtmTouchFromSearch(search, nowMs)
  const existingSession = readFromStorage(sessionStore, SESSION_ATTRIBUTION_KEY, nowMs)
  const existingLocal = readFromStorage(localStore, PERSISTENT_ATTRIBUTION_KEY, nowMs)

  if (consent === 'granted') {
    // Preserve earliest first touch and latest last touch when promoting session -> 30-day persistent storage.
    let base: StoredAttribution | null = existingLocal
    if (existingSession) {
      if (!base) {
        base = existingSession
      } else {
        const first = Date.parse(existingSession.first.seen_at) < Date.parse(base.first.seen_at)
          ? existingSession.first
          : base.first
        const last = Date.parse(existingSession.last.seen_at) >= Date.parse(base.last.seen_at)
          ? existingSession.last
          : base.last
        base = { first, last }
      }
    }

    const merged = mergeAttribution(base, incoming, ATTRIBUTION_TTL_MS, nowMs)
    if (merged && localStore) {
      try {
        localStore.setItem(PERSISTENT_ATTRIBUTION_KEY, JSON.stringify(merged))
      } catch { /* ignore */ }
    }
    try { sessionStore?.removeItem(SESSION_ATTRIBUTION_KEY) } catch { /* ignore */ }
    return merged
  }

  // Undecided (consent === null): session-only, never write to localStorage.
  try { localStore?.removeItem(PERSISTENT_ATTRIBUTION_KEY) } catch { /* ignore */ }
  const mergedSession = mergeAttribution(existingSession, incoming, undefined, nowMs)
  if (mergedSession && sessionStore) {
    try {
      sessionStore.setItem(SESSION_ATTRIBUTION_KEY, JSON.stringify(mergedSession))
    } catch { /* ignore */ }
  }
  return mergedSession
}

export function readCurrentAttributionFromStorage(params: {
  consent: ConsentState
  localStore?: StorageLike | null
  sessionStore?: StorageLike | null
  nowMs?: number
}): StoredAttribution | null {
  const { consent, localStore, sessionStore, nowMs = Date.now() } = params
  if (consent === 'denied') return null
  if (consent === 'granted') {
    return (
      readFromStorage(localStore, PERSISTENT_ATTRIBUTION_KEY, nowMs)
      ?? readFromStorage(sessionStore, SESSION_ATTRIBUTION_KEY, nowMs)
    )
  }
  return readFromStorage(sessionStore, SESSION_ATTRIBUTION_KEY, nowMs)
}

export function isCheckoutReturnPath(returnTo: string | null | undefined): boolean {
  if (!returnTo) return false
  return returnTo === '/checkout' || returnTo.startsWith('/checkout/') || returnTo.startsWith('/checkout?')
}

export function markSurveyPendingInStorage(params: {
  studentId: string
  localStore?: StorageLike | null
  sessionStore?: StorageLike | null
  nowMs?: number
}) {
  const { studentId, localStore, sessionStore, nowMs = Date.now() } = params
  if (!studentId) return
  try {
    if (
      localStore?.getItem(`${SURVEY_DONE_PREFIX}${studentId}`) === '1'
      || sessionStore?.getItem(`${SURVEY_DONE_PREFIX}${studentId}`) === '1'
    ) {
      return
    }
    const payload = JSON.stringify({ studentId, expiresAt: nowMs + SURVEY_PENDING_TTL_MS })
    try { localStore?.setItem(SURVEY_PENDING_KEY, payload) } catch { /* ignore */ }
    try { sessionStore?.setItem(SURVEY_PENDING_KEY, payload) } catch { /* ignore */ }
  } catch {
    // Ignore storage unavailability
  }
}

export function isSurveyPendingInStorage(params: {
  studentId: string
  localStore?: StorageLike | null
  sessionStore?: StorageLike | null
  nowMs?: number
}): boolean {
  const { studentId, localStore, sessionStore, nowMs = Date.now() } = params
  if (!studentId) return false
  try {
    if (
      localStore?.getItem(`${SURVEY_DONE_PREFIX}${studentId}`) === '1'
      || sessionStore?.getItem(`${SURVEY_DONE_PREFIX}${studentId}`) === '1'
    ) {
      return false
    }
    for (const store of [localStore, sessionStore]) {
      if (!store) continue
      try {
        const raw = store.getItem(SURVEY_PENDING_KEY)
        if (!raw) continue
        if (raw === studentId) return true
        const parsed = JSON.parse(raw) as { studentId?: unknown; expiresAt?: unknown }
        if (parsed?.studentId === studentId) {
          if (typeof parsed.expiresAt === 'number' && parsed.expiresAt <= nowMs) {
            store.removeItem(SURVEY_PENDING_KEY)
            continue
          }
          return true
        }
      } catch {
        // Ignore malformed entry
      }
    }
    return false
  } catch {
    return false
  }
}

export function clearSurveyPendingInStorage(params: {
  studentId?: string
  localStore?: StorageLike | null
  sessionStore?: StorageLike | null
}) {
  const { studentId, localStore, sessionStore } = params
  try { localStore?.removeItem(SURVEY_PENDING_KEY) } catch { /* ignore */ }
  try { sessionStore?.removeItem(SURVEY_PENDING_KEY) } catch { /* ignore */ }
  if (studentId) {
    try { localStore?.setItem(`${SURVEY_DONE_PREFIX}${studentId}`, '1') } catch { /* ignore */ }
    try { sessionStore?.setItem(`${SURVEY_DONE_PREFIX}${studentId}`, '1') } catch { /* ignore */ }
  }
}

export function isValidSelfReportedSource(value: unknown): value is SelfReportedSource {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(SELF_REPORTED_LABELS, value)
}

export type AttributionReportRowInput = {
  campaignKey: string
  attributionKind: 'utm' | 'survey' | 'unknown'
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
  utmContent: string | null
  selfReportedSource: string | null
  registrations: number
  subscribers: number
  webRevenueSarMinor: number
  nonSarPayments: number
  appleSubscriptions: number
  googleSubscriptions: number
  spendSar: number | null
}

export type CalculatedCampaignMetrics = {
  costPerSubscriberSar: number | null
  netDifferenceSar: number | null
}

export function computeCampaignMetrics(params: {
  subscribers: number
  webRevenueSarMinor: number
  spendSar: number | null
}): CalculatedCampaignMetrics {
  const { subscribers, webRevenueSarMinor, spendSar } = params
  if (spendSar === null || !Number.isFinite(spendSar) || spendSar < 0) {
    return { costPerSubscriberSar: null, netDifferenceSar: null }
  }
  const webRevenueSar = webRevenueSarMinor / 100
  const costPerSubscriberSar = subscribers > 0 ? spendSar / subscribers : null
  const netDifferenceSar = webRevenueSar - spendSar
  return { costPerSubscriberSar, netDifferenceSar }
}

export function resolveCampaignDisplayLabel(row: {
  campaignKey: string
  attributionKind: 'utm' | 'survey' | 'unknown'
  utmSource?: string | null
  utmMedium?: string | null
  utmCampaign?: string | null
  utmContent?: string | null
  selfReportedSource?: string | null
}): { title: string; subtitle: string | null } {
  const known = CAMPAIGN_LINK_BY_KEY.get(row.campaignKey)
  if (known) {
    return { title: known.label, subtitle: known.platformLabel }
  }

  if (row.attributionKind === 'survey') {
    const key = row.selfReportedSource ?? ''
    const label = isValidSelfReportedSource(key) ? SELF_REPORTED_LABELS[key] : 'أخرى'
    return {
      title: `${label} — من إجابة الطالب`,
      subtitle: 'مصدر عام غير مرتبط بفيديو محدد',
    }
  }

  if (row.attributionKind === 'unknown') {
    return {
      title: 'غير معروف',
      subtitle: 'بدون رابط إعلان وبدون إجابة',
    }
  }

  const parts = [row.utmSource, row.utmCampaign, row.utmContent].filter(Boolean)
  const title = parts.length > 0 ? parts.join(' / ') : row.campaignKey
  const subtitle = row.utmMedium ? `الوسيط: ${row.utmMedium}` : null
  return { title, subtitle }
}

export function resolveStudentAttributionKey(input: {
  last?: Partial<UtmTouch> | null
  first?: Partial<UtmTouch> | null
  selfReportedSource?: string | null
}): { campaignKey: string; kind: 'utm' | 'survey' | 'unknown' } {
  const hasUtm = (touch?: Partial<UtmTouch> | null) => Boolean(
    touch && (touch.utm_source || touch.utm_medium || touch.utm_campaign || touch.utm_content),
  )

  if (hasUtm(input.last)) {
    return { campaignKey: buildUtmCampaignKey(input.last!), kind: 'utm' }
  }
  if (hasUtm(input.first)) {
    return { campaignKey: buildUtmCampaignKey(input.first!), kind: 'utm' }
  }
  if (isValidSelfReportedSource(input.selfReportedSource)) {
    return { campaignKey: `survey:${input.selfReportedSource}`, kind: 'survey' }
  }
  return { campaignKey: 'unknown', kind: 'unknown' }
}
