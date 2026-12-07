import { sign } from 'node:crypto'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const ANALYTICS_URL = 'https://analyticsdata.googleapis.com/v1beta/properties/567786746:runReport'
const WEBSITE_STREAM = '16497917233'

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

const emptyStages = (): StageCounts => ({ visits: 0, registrations: 0, firstLessons: 0, purchases: 0 })

async function getAccessToken(credentials: string) {
  const { client_email: email, private_key: privateKey } = JSON.parse(credentials)
  if (typeof email !== 'string' || typeof privateKey !== 'string') throw new Error('Invalid GA4 credentials')
  const iat = Math.floor(Date.now() / 1000)
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const jwt = [
    encode({ alg: 'RS256', typ: 'JWT' }),
    encode({ iss: email, scope: 'https://www.googleapis.com/auth/analytics.readonly', aud: TOKEN_URL, iat, exp: iat + 3600 }),
  ].join('.')
  const signature = sign('RSA-SHA256', Buffer.from(jwt), privateKey).toString('base64url')
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt + '.' + signature }),
    signal: AbortSignal.timeout(7000),
  })
  if (!response.ok) throw new Error('GA4 authentication unavailable')
  const { access_token: token } = await response.json()
  if (typeof token !== 'string') throw new Error('GA4 token missing')
  return token
}

export async function loadWebsiteAnalytics(credentials: string, days: number) {
  const token = await getAccessToken(credentials)
  const response = await fetch(ANALYTICS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dateRanges: [{ startDate: `${days - 1}daysAgo`, endDate: 'today' }],
      dimensions: [{ name: 'sessionSourceMedium' }, { name: 'sessionCampaignName' }, { name: 'eventName' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: { andGroup: { expressions: [
        { filter: { fieldName: 'streamId', stringFilter: { value: WEBSITE_STREAM, matchType: 'EXACT' } } },
        { filter: { fieldName: 'eventName', inListFilter: { values: Object.keys(eventMetrics), caseSensitive: true } } },
      ] } },
      limit: '250000',
    }),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error('GA4 report unavailable')
  const { rows = [], rowCount = 0 }: { rows?: ReportRow[]; rowCount?: number } = await response.json()
  if (!Array.isArray(rows) || rowCount > rows.length) throw new Error('GA4 report truncated')

  const totals = emptyStages()
  const grouped = new Map<string, Campaign>()
  for (const row of rows) {
    const [source = '—', name = '—', event = ''] = (row.dimensionValues || []).map(({ value }) => value)
    if (!Object.prototype.hasOwnProperty.call(eventMetrics, event)) continue
    const count = Number(row.metricValues?.[0]?.value)
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('GA4 count invalid')
    const key = JSON.stringify([source, name])
    const campaign = grouped.get(key) ?? { ...emptyStages(), source, name }
    const stage = eventMetrics[event as keyof typeof eventMetrics]
    totals[stage] += count
    campaign[stage] += count
    grouped.set(key, campaign)
  }
  const campaigns = Array.from(grouped.values()).sort((a, b) => b.visits - a.visits || b.registrations - a.registrations)
  return { totals, campaigns: campaigns.slice(0, 50), campaignCount: campaigns.length }
}
