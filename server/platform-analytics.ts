import { sign } from 'node:crypto'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const ANALYTICS_URL = 'https://analyticsdata.googleapis.com/v1beta/properties/567786746:runReport'
const WEBSITE_STREAM = '16497917233'
const ANALYTICS_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'

const eventMetrics = {
  session_start: 'visits',
  sign_up: 'registrations',
  first_lesson_start: 'firstLessons',
  purchase: 'purchases',
} as const

type Stage = typeof eventMetrics[keyof typeof eventMetrics]
type StageCounts = Record<Stage, number>
type Campaign = StageCounts & { source: string; name: string }
type ReportRow = {
  dimensionValues?: { value?: string }[]
  metricValues?: { value?: string }[]
}

export class PlatformAnalyticsError extends Error {}

const emptyStages = (): StageCounts => ({ visits: 0, registrations: 0, firstLessons: 0, purchases: 0 })

function cleanGaDimension(value: string | undefined): string {
  const normalized = (value ?? '').trim().toLowerCase()
  if (!normalized || normalized === '(not set)' || normalized === '(none)' || normalized === '(direct)' || normalized === '—') {
    return ''
  }
  return normalized
}

export function buildGaAdCampaignKey(sourceMedium: string, campaignName: string, adContent: string): string | null {
  const parts = sourceMedium.split('/').map((part) => cleanGaDimension(part))
  const utmSource = parts[0] ?? ''
  const utmMedium = parts[1] ?? ''
  const utmCampaign = cleanGaDimension(campaignName)
  const utmContent = cleanGaDimension(adContent)
  if (!utmSource && !utmMedium && !utmCampaign && !utmContent) return null
  return `utm:${utmSource}|${utmMedium}|${utmCampaign}|${utmContent}`
}

async function getServiceAccountToken(credentials: string) {
  const { client_email: email, private_key: privateKey } = JSON.parse(credentials)
  if (typeof email !== 'string' || typeof privateKey !== 'string') throw new PlatformAnalyticsError('Invalid GA4 credentials')
  const iat = Math.floor(Date.now() / 1000)
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const jwt = [
    encode({ alg: 'RS256', typ: 'JWT' }),
    encode({ iss: email, scope: ANALYTICS_SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 }),
  ].join('.')
  const signature = sign('RSA-SHA256', Buffer.from(jwt), privateKey).toString('base64url')
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt + '.' + signature }),
    signal: AbortSignal.timeout(7000),
  })
  if (!response.ok) throw new PlatformAnalyticsError('GA4 authentication unavailable')
  const { access_token: token } = await response.json()
  if (typeof token !== 'string') throw new PlatformAnalyticsError('GA4 token missing')
  return token
}

type FederatedIdentity = { audience: string; serviceAccount: string; subjectToken: string }

async function getFederatedToken({ audience, serviceAccount, subjectToken }: FederatedIdentity) {
  const exchange = await fetch('https://sts.googleapis.com/v1/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audience,
      grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
      requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
      subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
      subjectToken,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
    }),
    signal: AbortSignal.timeout(5000),
  })
  if (!exchange.ok) throw new PlatformAnalyticsError(`Google identity exchange failed (${exchange.status})`)
  const { access_token: exchangedToken } = await exchange.json()
  if (typeof exchangedToken !== 'string') throw new PlatformAnalyticsError('Google identity exchange returned no token')

  const access = await fetch(
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(serviceAccount)}:generateAccessToken`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${exchangedToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: [ANALYTICS_SCOPE], lifetime: '600s' }),
      signal: AbortSignal.timeout(5000),
    },
  )
  if (!access.ok) throw new PlatformAnalyticsError(`Google reporting identity unavailable (${access.status})`)
  const { accessToken } = await access.json()
  if (typeof accessToken !== 'string') throw new PlatformAnalyticsError('Google reporting identity returned no token')
  return accessToken
}

async function runGaReport(token: string, days: number, includeAdContent: boolean) {
  const dimensions = includeAdContent
    ? [
      { name: 'sessionSourceMedium' },
      { name: 'sessionCampaignName' },
      { name: 'sessionManualAdContent' },
      { name: 'eventName' },
    ]
    : [
      { name: 'sessionSourceMedium' },
      { name: 'sessionCampaignName' },
      { name: 'eventName' },
    ]

  return fetch(ANALYTICS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dateRanges: [{ startDate: `${days - 1}daysAgo`, endDate: 'today' }],
      dimensions,
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: {
        andGroup: {
          expressions: [
            { filter: { fieldName: 'streamId', stringFilter: { value: WEBSITE_STREAM, matchType: 'EXACT' } } },
            { filter: { fieldName: 'eventName', inListFilter: { values: Object.keys(eventMetrics), caseSensitive: true } } },
          ],
        },
      },
      limit: '250000',
    }),
    signal: AbortSignal.timeout(8000),
  })
}

export async function loadWebsiteAnalytics(credentials: string | FederatedIdentity, days: number) {
  const token = typeof credentials === 'string'
    ? await getServiceAccountToken(credentials)
    : await getFederatedToken(credentials)

  let includeAdContent = true
  let response = await runGaReport(token, days, true)
  if (response.status === 400) {
    includeAdContent = false
    response = await runGaReport(token, days, false)
  }
  if (!response.ok) throw new PlatformAnalyticsError(`GA4 report unavailable (${response.status})`)

  const { rows = [], rowCount = 0 }: { rows?: ReportRow[]; rowCount?: number } = await response.json()
  if (!Array.isArray(rows) || rowCount > rows.length) throw new PlatformAnalyticsError('GA4 report truncated')

  const totals = emptyStages()
  const grouped = new Map<string, Campaign>()
  const adVisits: Record<string, number> = {}

  for (const row of rows) {
    const dims = (row.dimensionValues || []).map(({ value }) => value)
    const source = dims[0] || '—'
    const name = dims[1] || '—'
    const adContent = includeAdContent ? (dims[2] || '') : ''
    const event = includeAdContent ? (dims[3] || '') : (dims[2] || '')

    if (!Object.prototype.hasOwnProperty.call(eventMetrics, event)) continue
    const count = Number(row.metricValues?.[0]?.value)
    if (!Number.isSafeInteger(count) || count < 0) throw new PlatformAnalyticsError('GA4 count invalid')

    const key = JSON.stringify([source, name])
    const campaign = grouped.get(key) ?? { ...emptyStages(), source, name }
    const stage = eventMetrics[event as keyof typeof eventMetrics]
    totals[stage] += count
    campaign[stage] += count
    grouped.set(key, campaign)

    if (stage === 'visits') {
      const adKey = buildGaAdCampaignKey(source, name, adContent)
      if (adKey) {
        adVisits[adKey] = (adVisits[adKey] ?? 0) + count
      }
    }
  }

  const campaigns = Array.from(grouped.values()).sort((a, b) => b.visits - a.visits || b.registrations - a.registrations)
  return { totals, campaigns: campaigns.slice(0, 50), campaignCount: campaigns.length, adVisits }
}
