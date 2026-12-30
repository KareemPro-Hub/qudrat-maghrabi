import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { analyticsConfigured, analyticsConsentEvent, getAnalyticsConsent, safeAnalyticsPath, setAnalyticsConsent, syncAnalyticsOptOut, trackPageView } from '../lib/analytics'
import { captureAttribution } from '../lib/attribution'

export function useAnalyticsConsent() {
  const [consent, setConsent] = useState(getAnalyticsConsent)
  useEffect(() => {
    function update() {
      syncAnalyticsOptOut()
      setConsent(getAnalyticsConsent())
    }
    window.addEventListener('storage', update)
    window.addEventListener(analyticsConsentEvent, update)
    update()
    return () => {
      window.removeEventListener('storage', update)
      window.removeEventListener(analyticsConsentEvent, update)
    }
  }, [])
  return consent
}

export function AnalyticsPreferences() {
  const consent = useAnalyticsConsent()
  if (!analyticsConfigured) return null
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" className="btn-primary" onClick={() => setAnalyticsConsent('granted')} disabled={consent === 'granted'}>السماح بالقياس</button>
      <button type="button" className="btn-outline" onClick={() => setAnalyticsConsent('denied')} disabled={consent === 'denied'}>إيقاف القياس</button>
      <span role="status" className="text-sm">{consent === 'granted' ? 'القياس مفعّل' : 'القياس متوقف'}</span>
    </div>
  )
}

export default function AnalyticsTracking() {
  const { pathname, search, key } = useLocation()
  const consent = useAnalyticsConsent()
  const lastNavigation = useRef('')

  useEffect(() => {
    captureAttribution(search, consent)
  }, [consent, pathname, search])

  useEffect(() => {
    if (!analyticsConfigured || consent !== 'granted') { lastNavigation.current = ''; return }
    const navigation = `${key}:${pathname}:${search}`
    if (lastNavigation.current === navigation) return
    lastNavigation.current = navigation
    trackPageView(pathname, search)
  }, [consent, key, pathname, search])

  if (!analyticsConfigured || consent || !safeAnalyticsPath(pathname) || pathname === '/privacy') return null
  return (
    <aside dir="rtl" aria-label="خيارات قياس الاستخدام" className="fixed inset-x-3 bottom-3 z-[70] rounded-2xl border border-purple-100 bg-white p-4 text-brand-navy shadow-xl sm:inset-x-auto sm:right-4 sm:max-w-sm">
      <p className="text-sm leading-6">هل تسمح بقياس استخدام الموقع لتحسين المنصة ؟ يمكنك تغيير اختيارك من <Link className="font-bold text-brand-purple underline" to="/privacy">سياسة الخصوصية</Link>.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => setAnalyticsConsent('granted')}>السماح بالقياس</button>
        <button type="button" className="btn-outline" onClick={() => setAnalyticsConsent('denied')}>متابعة بدون قياس</button>
      </div>
    </aside>
  )
}
