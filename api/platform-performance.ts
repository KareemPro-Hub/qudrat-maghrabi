import { getBearerToken, getQueryValue, getSupabaseAdmin, type ApiRequest, type ApiResponse } from '../server/paymob.js'
import { loadWebsiteAnalytics, PlatformAnalyticsError } from '../server/platform-analytics.js'

export default async function handler(req: ApiRequest, res: ApiResponse & { setHeader(name: string, value: string): void }) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  const token = getBearerToken(req)
  if (!token) return res.status(401).json({ error: 'UNAUTHORIZED' })
  const days = Number(getQueryValue(req, 'days'))
  if (![7, 30, 90].includes(days)) return res.status(400).json({ error: 'INVALID_PERIOD' })

  try {
    const admin = getSupabaseAdmin()
    const { data: { user }, error: authError } = await admin.auth.getUser(token)
    if (authError || !user) return res.status(401).json({ error: 'UNAUTHORIZED' })
    const { data: profile, error } = await admin.from('profiles')
      .select('role, is_active, staff_subject').eq('id', user.id).maybeSingle()
    if (error) return res.status(503).json({ error: 'AUTHORIZATION_UNAVAILABLE' })
    if (!profile || profile.role !== 'admin' || profile.is_active !== true || profile.staff_subject !== null) {
      return res.status(403).json({ error: 'FORBIDDEN' })
    }

    const audience = process.env.GA4_FEDERATION_AUDIENCE
    const serviceAccount = process.env.GA4_SERVICE_ACCOUNT_EMAIL
    let credentials: Parameters<typeof loadWebsiteAnalytics>[0] | undefined = process.env.GA4_SERVICE_ACCOUNT_JSON
    if (audience && serviceAccount) {
      const subjectToken = req.headers['x-vercel-oidc-token']
      if (typeof subjectToken !== 'string') {
        console.error('Platform Analytics: Vercel did not supply the workload identity')
        return res.status(503).json({ error: 'ANALYTICS_UNAVAILABLE' })
      }
      credentials = { audience, serviceAccount, subjectToken }
    }
    if (!credentials) return res.status(200).json({ status: 'not_configured' })
    const analytics = await loadWebsiteAnalytics(credentials, days)
    return res.status(200).json({ status: 'connected', ...analytics })
  } catch (error) {
    if (error instanceof PlatformAnalyticsError) console.error('Platform Analytics:', error.message)
    return res.status(503).json({ error: 'ANALYTICS_UNAVAILABLE' })
  }
}
