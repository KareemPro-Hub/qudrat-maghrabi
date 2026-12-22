import { captureAttribution, clearStoredAttribution } from './attribution'

type Consent = 'granted' | 'denied'
type AnalyticsValue = string | number | boolean | Record<string, string | number>[]
type GoogleTagWindow = Window & {
  dataLayer?: unknown[]
  gtag?: (...args: unknown[]) => void
}

const configuredId = import.meta.env.VITE_GA4_MEASUREMENT_ID?.trim() ?? ''
const measurementId = /^G-[A-Z0-9]+$/.test(configuredId) ? configuredId : ''
const consentKey = 'qm_analytics_consent'
export const analyticsConsentEvent = 'qm-analytics-consent'
export const analyticsConfigured = Boolean(measurementId)

const publicPages = new Set([
  '/', '/about', '/contact', '/courses', '/golden-sections/live', '/login', '/register', '/privacy',
])
const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id']
const sentInPage = new Set<string>()
let tagReady = false
let previousPage = ''

export function getAnalyticsConsent(): Consent | null {
  try {
    const value = window.localStorage.getItem(consentKey)
    return value === 'granted' || value === 'denied' ? value : null
  } catch {
    return null
  }
}

export function setAnalyticsConsent(value: Consent) {
  try { window.localStorage.setItem(consentKey, value) } catch { return }
  if (value === 'denied') {
    clearStoredAttribution()
  } else {
    captureAttribution(window.location.search, 'granted')
  }
  syncAnalyticsOptOut()
  window.dispatchEvent(new Event(analyticsConsentEvent))
}

export function syncAnalyticsOptOut() {
  if (!measurementId) return
  const optedOut = getAnalyticsConsent() !== 'granted'
  Reflect.set(window, `ga-disable-${measurementId}`, optedOut)
  if (optedOut) previousPage = ''
}

export function safeAnalyticsPath(path: string) {
  if (publicPages.has(path)) return path
  if (path === '/dashboard' || path === '/dashboard/verbal') return path
  if (path === '/checkout' || path.startsWith('/checkout/')) return '/checkout'
  if (path.startsWith('/learn/')) return '/learn'
  if (path.startsWith('/quiz/')) return '/quiz'
  if (/^\/golden-sections\/[^/]+\/explanation$/.test(path)) return '/golden-sections/explanation'
  return null
}

function safeCampaign(search: string) {
  const incoming = new URLSearchParams(search)
  const allowed = new URLSearchParams()
  for (const key of campaignKeys) {
    const value = incoming.get(key)
    if (value && /^[a-z][a-z0-9_-]{0,63}$/i.test(value)) allowed.set(key, value)
  }
  const query = allowed.toString()
  return query ? `?${query}` : ''
}

function referrerOrigin() {
  try {
    const url = new URL(document.referrer)
    return /^https?:$/.test(url.protocol) ? url.origin : ''
  } catch { return '' }
}

function queueAnalytics(name: string, path: string, values: Record<string, AnalyticsValue>) {
  if (!measurementId || getAnalyticsConsent() !== 'granted') return false
  const browser = window as GoogleTagWindow
  if (!tagReady) {
    syncAnalyticsOptOut()
    browser.dataLayer ??= []
    browser.gtag ??= function () { browser.dataLayer?.push(arguments) }
    browser.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
    browser.gtag('js', new Date())
    browser.gtag('config', measurementId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: window.location.origin,
      page_referrer: '',
      page_title: 'قدرات المغربي',
    })
    const script = document.createElement('script')
    script.async = true
    script.referrerPolicy = 'origin'
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`
    document.head.appendChild(script)
    tagReady = true
  }
  browser.gtag?.('event', name, { ...values, send_to: measurementId, page_location: `${window.location.origin}${path}`, page_title: 'قدرات المغربي' })
  return true
}

function sendAnalytics(name: string, path: string, values: Record<string, AnalyticsValue> = {}) {
  try { return queueAnalytics(name, path, values) } catch { return false }
}

export function trackPageView(pathname: string, search: string) {
  const path = safeAnalyticsPath(pathname)
  if (!path) return
  const location = `${path}${safeCampaign(search)}`
  const referrer = previousPage ? `${window.location.origin}${previousPage}` : referrerOrigin()
  if (sendAnalytics('page_view', location, { page_referrer: referrer })) previousPage = path
}

function trackOnce(key: string, name: string, path: string, params: Record<string, AnalyticsValue> = {}) {
  if (sentInPage.has(key)) return
  try { if (window.localStorage.getItem(key)) return } catch { /* same-page dedupe still works */ }
  if (!sendAnalytics(name, path, params)) return
  sentInPage.add(key)
  try { window.localStorage.setItem(key, '1') } catch { /* same-page dedupe still works */ }
}

export function trackRegistration() {
  sendAnalytics('sign_up', '/register', { method: 'email' })
}

export function measuresFirstLesson(studentId: string) {
  if (!measurementId || getAnalyticsConsent() !== 'granted') return false
  const key = `qm_ga4_first_lesson:${studentId}`
  if (sentInPage.has(key)) return false
  try { return !window.localStorage.getItem(key) } catch { return true }
}

export function trackFirstLesson(studentId: string) {
  trackOnce(`qm_ga4_first_lesson:${studentId}`, 'first_lesson_start', '/learn')
}

export function trackConfirmedPurchase(confirmation: unknown) {
  if (!confirmation || typeof confirmation !== 'object') return
  const { status, attemptId, amountMinor, currency, courseId, paidAt } = confirmation as Record<string, unknown>
  if (status !== 'paid' || typeof attemptId !== 'string' || typeof courseId !== 'string' ||
      typeof amountMinor !== 'number' || !Number.isSafeInteger(amountMinor) || amountMinor <= 0 ||
      typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency) || typeof paidAt !== 'string') return
  const age = Date.now() - Date.parse(paidAt)
  if (!Number.isFinite(age) || age < -60_000 || age > 24 * 60 * 60 * 1_000) return
  const value = amountMinor / 100
  const transactionId = `web-${attemptId}`
  trackOnce(`qm_ga4_purchase:${attemptId}`, 'purchase', '/payment/success', {
    transaction_id: transactionId, currency, value,
    items: [{ item_id: courseId, item_category: 'subscription', price: value, quantity: 1 }],
  })
}
