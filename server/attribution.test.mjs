import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ATTRIBUTION_TTL_MS,
  CAMPAIGN_LINKS,
  PERSISTENT_ATTRIBUTION_KEY,
  SELF_REPORTED_OPTIONS,
  SESSION_ATTRIBUTION_KEY,
  SURVEY_PENDING_TTL_MS,
  buildUtmCampaignKey,
  clearSurveyPendingInStorage,
  computeCampaignMetrics,
  extractUtmTouchFromSearch,
  isCheckoutReturnPath,
  isSurveyPendingInStorage,
  markSurveyPendingInStorage,
  readCurrentAttributionFromStorage,
  resolveCampaignDisplayLabel,
  resolveStudentAttributionKey,
  sanitizeUtmValue,
  syncAttributionWithStorage,
} from '../src/lib/attributionCore.ts'
import { buildGaAdCampaignKey } from './platform-analytics.ts'

function createMemoryStorage() {
  const store = new Map()
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null
    },
    setItem(key, value) {
      store.set(key, String(value))
    },
    removeItem(key) {
      store.delete(key)
    },
    dump() {
      return Object.fromEntries(store.entries())
    },
  }
}

test('sanitizeUtmValue lowercases valid slugs, caps length, and rejects emails and phones', () => {
  assert.equal(sanitizeUtmValue('  SnapChat  '), 'snapchat')
  assert.equal(sanitizeUtmValue('Launch_2026_12'), 'launch_2026_12')
  assert.equal(sanitizeUtmValue('mistakes_plan'), 'mistakes_plan')
  assert.equal(sanitizeUtmValue('exam_simulation'), 'exam_simulation')
  assert.equal(sanitizeUtmValue('bio'), 'bio')
  assert.equal(sanitizeUtmValue('a'.repeat(64)), 'a'.repeat(64))
  assert.equal(sanitizeUtmValue('a'.repeat(65)), null)

  // Reject emails
  assert.equal(sanitizeUtmValue('student@gmail.com'), null)
  assert.equal(sanitizeUtmValue('user%40domain.com'), null)
  assert.equal(sanitizeUtmValue('mailto:ali@qudrat.com'), null)

  // Reject phone numbers (ASCII & Arabic-Indic)
  assert.equal(sanitizeUtmValue('0501234567'), null)
  assert.equal(sanitizeUtmValue('+966501234567'), null)
  assert.equal(sanitizeUtmValue('050-123-4567'), null)
  assert.equal(sanitizeUtmValue('050_123_4567'), null)
  assert.equal(sanitizeUtmValue('٠٥٠١٢٣٤٥٦٧'), null)
  assert.equal(sanitizeUtmValue('1234567'), null)

  // Reject unsafe characters / empty
  assert.equal(sanitizeUtmValue(''), null)
  assert.equal(sanitizeUtmValue('snap chat'), null)
  assert.equal(sanitizeUtmValue('<script>alert(1)</script>'), null)
  assert.equal(sanitizeUtmValue(null), null)
})

test('all 3 official campaign links parse cleanly and match GA4 ad keys', () => {
  assert.equal(CAMPAIGN_LINKS.length, 3)

  const expectedUrls = [
    'https://www.qudratmaghrabi.com/?utm_source=snapchat&utm_medium=paid&utm_campaign=launch_2026_12&utm_content=mistakes_plan',
    'https://www.qudratmaghrabi.com/?utm_source=snapchat&utm_medium=paid&utm_campaign=launch_2026_12&utm_content=exam_simulation',
    'https://www.qudratmaghrabi.com/?utm_source=tiktok&utm_medium=organic&utm_campaign=launch_2026_12&utm_content=bio',
  ]
  assert.deepEqual(CAMPAIGN_LINKS.map((link) => link.url), expectedUrls)

  for (const link of CAMPAIGN_LINKS) {
    const parsedUrl = new URL(link.url)
    const touch = extractUtmTouchFromSearch(parsedUrl.search, Date.UTC(2026, 11, 22, 12, 0, 0))
    assert.ok(touch)
    assert.equal(buildUtmCampaignKey(touch), link.campaignKey)
    assert.equal(
      buildGaAdCampaignKey(`${link.utm_source} / ${link.utm_medium}`, link.utm_campaign, link.utm_content),
      link.campaignKey,
    )
  }
})

test('consent granted stores first and last touch in localStorage for 30 days and survives navigation', () => {
  const localStore = createMemoryStorage()
  const sessionStore = createMemoryStorage()
  const t0 = Date.UTC(2026, 11, 22, 10, 0, 0)

  // Landing on ad #1
  const first = syncAttributionWithStorage({
    search: '?utm_source=snapchat&utm_medium=paid&utm_campaign=launch_2026_12&utm_content=mistakes_plan',
    consent: 'granted',
    localStore,
    sessionStore,
    nowMs: t0,
  })
  assert.ok(first)
  assert.equal(first.first.utm_content, 'mistakes_plan')
  assert.equal(first.last.utm_content, 'mistakes_plan')
  assert.equal(first.expires_at, t0 + ATTRIBUTION_TTL_MS)
  assert.equal(sessionStore.getItem(SESSION_ATTRIBUTION_KEY), null)

  // Navigate to /courses and /register without UTMs
  const afterNav = syncAttributionWithStorage({
    search: '',
    consent: 'granted',
    localStore,
    sessionStore,
    nowMs: t0 + 60_000,
  })
  assert.ok(afterNav)
  assert.equal(afterNav.first.utm_content, 'mistakes_plan')
  assert.equal(afterNav.last.utm_content, 'mistakes_plan')

  // Later return from ad #2 -> preserves first touch, updates last touch
  const second = syncAttributionWithStorage({
    search: '?utm_source=snapchat&utm_medium=paid&utm_campaign=launch_2026_12&utm_content=exam_simulation',
    consent: 'granted',
    localStore,
    sessionStore,
    nowMs: t0 + 3600_000,
  })
  assert.ok(second)
  assert.equal(second.first.utm_content, 'mistakes_plan')
  assert.equal(second.last.utm_content, 'exam_simulation')

  // Expires after 30 days
  const expired = readCurrentAttributionFromStorage({
    consent: 'granted',
    localStore,
    sessionStore,
    nowMs: (t0 + 3600_000) + ATTRIBUTION_TTL_MS + 1,
  })
  assert.equal(expired, null)
  assert.equal(localStore.getItem(PERSISTENT_ATTRIBUTION_KEY), null)
})

test('undecided consent stores in sessionStorage only and promotes to localStorage upon grant', () => {
  const localStore = createMemoryStorage()
  const sessionStore = createMemoryStorage()
  const t0 = Date.UTC(2026, 11, 22, 10, 0, 0)

  const sessionOnly = syncAttributionWithStorage({
    search: '?utm_source=tiktok&utm_medium=organic&utm_campaign=launch_2026_12&utm_content=bio',
    consent: null,
    localStore,
    sessionStore,
    nowMs: t0,
  })
  assert.ok(sessionOnly)
  assert.equal(localStore.getItem(PERSISTENT_ATTRIBUTION_KEY), null)
  assert.ok(sessionStore.getItem(SESSION_ATTRIBUTION_KEY))

  // Navigate without UTM while still undecided -> preserved in sessionStorage
  const afterNav = syncAttributionWithStorage({
    search: '',
    consent: null,
    localStore,
    sessionStore,
    nowMs: t0 + 10_000,
  })
  assert.equal(afterNav?.last.utm_content, 'bio')
  assert.equal(localStore.getItem(PERSISTENT_ATTRIBUTION_KEY), null)

  // User later grants consent -> promoted cleanly to 30-day localStorage and removed from sessionStorage
  const promoted = syncAttributionWithStorage({
    search: '',
    consent: 'granted',
    localStore,
    sessionStore,
    nowMs: t0 + 20_000,
  })
  assert.equal(promoted?.first.utm_content, 'bio')
  assert.equal(promoted?.last.utm_content, 'bio')
  assert.ok(localStore.getItem(PERSISTENT_ATTRIBUTION_KEY))
  assert.equal(sessionStore.getItem(SESSION_ATTRIBUTION_KEY), null)
})

test('denied consent wipes all stored attribution and stores nothing', () => {
  const localStore = createMemoryStorage()
  const sessionStore = createMemoryStorage()
  const t0 = Date.UTC(2026, 11, 22, 10, 0, 0)

  // Seed both storages first
  syncAttributionWithStorage({
    search: '?utm_source=snapchat&utm_medium=paid&utm_campaign=launch_2026_12&utm_content=mistakes_plan',
    consent: 'granted',
    localStore,
    sessionStore,
    nowMs: t0,
  })
  assert.ok(localStore.getItem(PERSISTENT_ATTRIBUTION_KEY))

  // Deny consent -> immediate wipe even when URL contains UTM
  const denied = syncAttributionWithStorage({
    search: '?utm_source=snapchat&utm_medium=paid&utm_campaign=launch_2026_12&utm_content=exam_simulation',
    consent: 'denied',
    localStore,
    sessionStore,
    nowMs: t0 + 1000,
  })
  assert.equal(denied, null)
  assert.equal(localStore.getItem(PERSISTENT_ATTRIBUTION_KEY), null)
  assert.equal(sessionStore.getItem(SESSION_ATTRIBUTION_KEY), null)
  assert.equal(readCurrentAttributionFromStorage({ consent: 'denied', localStore, sessionStore }), null)
})

test('visit without UTM stores nothing', () => {
  const localStore = createMemoryStorage()
  const sessionStore = createMemoryStorage()
  const result = syncAttributionWithStorage({
    search: '?ref=homepage',
    consent: 'granted',
    localStore,
    sessionStore,
  })
  assert.equal(result, null)
  assert.equal(localStore.getItem(PERSISTENT_ATTRIBUTION_KEY), null)
  assert.equal(sessionStore.getItem(SESSION_ATTRIBUTION_KEY), null)
})

test('broken/disabled storage never throws and never interrupts signup or checkout', () => {
  const throwingStorage = {
    getItem() { throw new Error('Storage disabled') },
    setItem() { throw new Error('Storage disabled') },
    removeItem() { throw new Error('Storage disabled') },
  }

  assert.doesNotThrow(() => {
    const res = syncAttributionWithStorage({
      search: '?utm_source=snapchat&utm_medium=paid&utm_campaign=launch_2026_12&utm_content=mistakes_plan',
      consent: 'granted',
      localStore: throwingStorage,
      sessionStore: throwingStorage,
    })
    assert.equal(res?.last.utm_content, 'mistakes_plan')
  })

  assert.doesNotThrow(() => {
    const read = readCurrentAttributionFromStorage({
      consent: 'granted',
      localStore: throwingStorage,
      sessionStore: throwingStorage,
    })
    assert.equal(read, null)
  })
})

test('referral survey is armed for every new signup (normal or checkout), survives checkout redirect, and shows strictly once across dashboards', () => {
  const localStore = createMemoryStorage()
  const sessionStore = createMemoryStorage()
  const t0 = Date.UTC(2026, 11, 22, 14, 0, 0)
  const studentId = 'student-checkout-1'

  assert.equal(isCheckoutReturnPath('/checkout'), true)
  assert.equal(isCheckoutReturnPath('/checkout/course-123'), true)
  assert.equal(isCheckoutReturnPath('/dashboard'), false)
  assert.equal(SELF_REPORTED_OPTIONS.length, 7)

  // Armed right after signup (including /register?returnTo=/checkout)
  markSurveyPendingInStorage({ studentId, localStore, sessionStore, nowMs: t0 })
  assert.equal(isSurveyPendingInStorage({ studentId, localStore, sessionStore, nowMs: t0 + 1000 }), true)

  // Survives external checkout redirect even if sessionStorage is fresh on return
  const freshSession = createMemoryStorage()
  assert.equal(isSurveyPendingInStorage({ studentId, localStore, sessionStore: freshSession, nowMs: t0 + 60_000 }), true)

  // Does not show for a different student on the same browser
  assert.equal(isSurveyPendingInStorage({ studentId: 'other-student', localStore, sessionStore, nowMs: t0 + 60_000 }), false)

  // Once answered or skipped in either Dashboard or VerbalDashboard -> permanently dismissed across both
  clearSurveyPendingInStorage({ studentId, localStore, sessionStore: freshSession })
  assert.equal(isSurveyPendingInStorage({ studentId, localStore, sessionStore: freshSession, nowMs: t0 + 61_000 }), false)
  assert.equal(isSurveyPendingInStorage({ studentId, localStore, sessionStore, nowMs: t0 + 61_000 }), false)

  // Cannot be re-armed once done
  markSurveyPendingInStorage({ studentId, localStore, sessionStore, nowMs: t0 + 62_000 })
  assert.equal(isSurveyPendingInStorage({ studentId, localStore, sessionStore, nowMs: t0 + 63_000 }), false)

  // Expires automatically after 24 hours if never seen
  const studentExpired = 'student-expired-2'
  markSurveyPendingInStorage({ studentId: studentExpired, localStore, sessionStore, nowMs: t0 })
  assert.equal(
    isSurveyPendingInStorage({ studentId: studentExpired, localStore, sessionStore, nowMs: t0 + SURVEY_PENDING_TTL_MS + 1 }),
    false,
  )
})

test('attribution priority resolves last UTM -> first UTM -> survey -> unknown, and survey never maps to a specific video', () => {
  const lastWins = resolveStudentAttributionKey({
    first: { utm_source: 'tiktok', utm_medium: 'organic', utm_campaign: 'launch_2026_12', utm_content: 'bio' },
    last: { utm_source: 'snapchat', utm_medium: 'paid', utm_campaign: 'launch_2026_12', utm_content: 'exam_simulation' },
    selfReportedSource: 'youtube',
  })
  assert.equal(lastWins.kind, 'utm')
  assert.equal(lastWins.campaignKey, 'utm:snapchat|paid|launch_2026_12|exam_simulation')

  const firstFallback = resolveStudentAttributionKey({
    first: { utm_source: 'tiktok', utm_medium: 'organic', utm_campaign: 'launch_2026_12', utm_content: 'bio' },
    last: null,
    selfReportedSource: 'youtube',
  })
  assert.equal(firstFallback.kind, 'utm')
  assert.equal(firstFallback.campaignKey, 'utm:tiktok|organic|launch_2026_12|bio')

  const surveyFallback = resolveStudentAttributionKey({
    first: null,
    last: null,
    selfReportedSource: 'snapchat',
  })
  assert.equal(surveyFallback.kind, 'survey')
  assert.equal(surveyFallback.campaignKey, 'survey:snapchat')

  const surveyLabel = resolveCampaignDisplayLabel({
    campaignKey: 'survey:snapchat',
    attributionKind: 'survey',
    selfReportedSource: 'snapchat',
  })
  assert.equal(surveyLabel.title, 'سناب شات — من إجابة الطالب')
  assert.ok(!surveyLabel.title.includes('أخطائي'))
  assert.ok(!surveyLabel.title.includes('محاكاة'))

  const unknownFallback = resolveStudentAttributionKey({})
  assert.equal(unknownFallback.kind, 'unknown')
  assert.equal(unknownFallback.campaignKey, 'unknown')
})

test('computeCampaignMetrics returns null (rendered as —) when spend is missing or denominator is zero', () => {
  assert.deepEqual(
    computeCampaignMetrics({ subscribers: 5, webRevenueSarMinor: 59500, spendSar: null }),
    { costPerSubscriberSar: null, netDifferenceSar: null },
  )
  assert.deepEqual(
    computeCampaignMetrics({ subscribers: 0, webRevenueSarMinor: 0, spendSar: 500 }),
    { costPerSubscriberSar: null, netDifferenceSar: -500 },
  )
  assert.deepEqual(
    computeCampaignMetrics({ subscribers: 4, webRevenueSarMinor: 47600, spendSar: 200 }),
    { costPerSubscriberSar: 50, netDifferenceSar: 276 },
  )
})
