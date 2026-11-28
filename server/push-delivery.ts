import crypto from 'node:crypto'
import http2 from 'node:http2'

export type PushPlatform = 'ios' | 'android'

export type PushDeviceToken = {
  id: string
  user_id: string
  platform: PushPlatform
  token: string
}

export type PushPayload = {
  title: string
  body: string
  type?: string
  route?: string
}

export type ApnsConfig = {
  keyId: string
  teamId: string
  bundleId: string
  privateKeyPem: string
  sandbox: boolean
}

export type FcmConfig = {
  projectId: string
  clientEmail: string
  privateKeyPem: string
}

export type PushProviderConfig = {
  apns: ApnsConfig | null
  fcm: FcmConfig | null
}

export type SinglePushOutcome = {
  tokenId: string
  platform: PushPlatform
  ok: boolean
  invalidToken?: boolean
  error?: string
}

export type PushDispatchSummary = {
  configured: boolean
  iosConfigured: boolean
  androidConfigured: boolean
  targetedDevices: number
  sent: number
  failed: number
  skippedUnconfigured: number
  prunedTokens: number
}

const DEFAULT_APPLE_TEAM_ID = 'ZJ9N48228T'
const DEFAULT_APPLE_BUNDLE_ID = 'com.alimaghrabi.qudrat.ios'
const ANDROID_CHANNEL_ID = 'qudrat_general'

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function normalizePemKey(raw: string | undefined): string | null {
  const trimmed = (raw || '').trim()
  if (!trimmed) return null
  if (trimmed.includes('BEGIN PRIVATE KEY') || trimmed.includes('BEGIN EC PRIVATE KEY')) {
    return trimmed.replace(/\\n/g, '\n').trim()
  }
  try {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim()
    if (decoded.includes('BEGIN PRIVATE KEY') || decoded.includes('BEGIN EC PRIVATE KEY')) {
      return decoded.replace(/\\n/g, '\n').trim()
    }
  } catch {
    // Ignore malformed base64.
  }
  return null
}

export function parseFirebaseServiceAccount(raw: string | undefined): FcmConfig | null {
  const trimmed = (raw || '').trim()
  if (!trimmed) return null
  let parsed: Record<string, unknown> | null = null
  try {
    parsed = JSON.parse(trimmed) as Record<string, unknown>
  } catch {
    try {
      parsed = JSON.parse(Buffer.from(trimmed, 'base64').toString('utf8')) as Record<string, unknown>
    } catch {
      return null
    }
  }
  const projectId = typeof parsed?.project_id === 'string' ? parsed.project_id.trim() : ''
  const clientEmail = typeof parsed?.client_email === 'string' ? parsed.client_email.trim() : ''
  const privateKeyPem = typeof parsed?.private_key === 'string' ? normalizePemKey(parsed.private_key) : null
  if (!projectId || !clientEmail || !privateKeyPem) return null
  return { projectId, clientEmail, privateKeyPem }
}

export function readPushProviderConfig(env: Record<string, string | undefined> = process.env): PushProviderConfig {
  const keyId = (env.APPLE_APNS_KEY_ID || '').trim()
  const privateKeyPem = normalizePemKey(env.APPLE_APNS_PRIVATE_KEY)
  const teamId = (env.APPLE_TEAM_ID || DEFAULT_APPLE_TEAM_ID).trim()
  const bundleId = (env.APPLE_BUNDLE_ID || DEFAULT_APPLE_BUNDLE_ID).trim()
  const sandbox = (env.APPLE_APNS_ENV || 'production').trim().toLowerCase() === 'sandbox'

  const apns: ApnsConfig | null = keyId && privateKeyPem && teamId && bundleId
    ? { keyId, teamId, bundleId, privateKeyPem, sandbox }
    : null

  const fcm = parseFirebaseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON)

  return { apns, fcm }
}

export function createApnsJwt(config: ApnsConfig, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'ES256', kid: config.keyId }))
  const payload = base64UrlEncode(JSON.stringify({ iss: config.teamId, iat: nowSeconds }))
  const signingInput = `${header}.${payload}`
  const signature = crypto.sign('sha256', Buffer.from(signingInput, 'utf8'), {
    key: config.privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  })
  return `${signingInput}.${base64UrlEncode(signature)}`
}

export function createGoogleOAuthJwt(config: FcmConfig, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = base64UrlEncode(JSON.stringify({
    iss: config.clientEmail,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  }))
  const signingInput = `${header}.${payload}`
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput, 'utf8'), config.privateKeyPem)
  return `${signingInput}.${base64UrlEncode(signature)}`
}

export function isApnsTokenInvalid(status: number, reason?: string): boolean {
  if (status === 410) return true
  if (status === 400 && (reason === 'BadDeviceToken' || reason === 'Unregistered' || reason === 'DeviceTokenNotForTopic')) {
    return true
  }
  return false
}

export function isFcmTokenInvalid(status: number, bodyText: string): boolean {
  if (status === 404) return true
  if (status === 400 && (bodyText.includes('UNREGISTERED') || bodyText.includes('registration token is not a valid FCM'))) {
    return true
  }
  return false
}

export function buildApnsRequestBody(payload: PushPayload): string {
  return JSON.stringify({
    aps: {
      alert: {
        title: payload.title.slice(0, 140),
        body: payload.body.slice(0, 500),
      },
      sound: 'default',
      badge: 1,
    },
    type: payload.type || 'info',
    route: payload.route || 'notifications',
  })
}

export function buildFcmRequestBody(token: string, payload: PushPayload): string {
  return JSON.stringify({
    message: {
      token,
      notification: {
        title: payload.title.slice(0, 140),
        body: payload.body.slice(0, 500),
      },
      android: {
        priority: 'HIGH',
        notification: {
          channel_id: ANDROID_CHANNEL_ID,
          sound: 'default',
        },
      },
      data: {
        type: payload.type || 'info',
        route: payload.route || 'notifications',
      },
    },
  })
}

async function sendApnsBatch(
  config: ApnsConfig,
  devices: PushDeviceToken[],
  payload: PushPayload,
): Promise<SinglePushOutcome[]> {
  if (devices.length === 0) return []
  const jwt = createApnsJwt(config)
  const host = config.sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com'
  const body = buildApnsRequestBody(payload)

  const client = http2.connect(host)
  let sessionError: Error | null = null
  client.on('error', (error) => {
    sessionError = error
  })

  try {
    const outcomes = await mapWithConcurrency(devices, 10, (device) => new Promise<SinglePushOutcome>((resolve) => {
      if (sessionError || client.destroyed || client.closed) {
        resolve({ tokenId: device.id, platform: 'ios', ok: false, error: 'APNS_SESSION_CLOSED' })
        return
      }
      const req = client.request({
        ':method': 'POST',
        ':path': `/3/device/${encodeURIComponent(device.token)}`,
        authorization: `bearer ${jwt}`,
        'apns-topic': config.bundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'content-type': 'application/json',
      })
      req.setTimeout(10000, () => {
        req.close()
        resolve({ tokenId: device.id, platform: 'ios', ok: false, error: 'APNS_TIMEOUT' })
      })

      let status = 0
      const chunks: Buffer[] = []
      req.on('response', (headers) => {
        const rawStatus = headers[':status']
        status = typeof rawStatus === 'number' ? rawStatus : Number(rawStatus || 0)
      })
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('error', () => {
        resolve({ tokenId: device.id, platform: 'ios', ok: false, error: 'APNS_REQUEST_ERROR' })
      })
      req.on('end', () => {
        if (status >= 200 && status < 300) {
          resolve({ tokenId: device.id, platform: 'ios', ok: true })
          return
        }
        let reason: string | undefined
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { reason?: string }
          reason = parsed.reason
        } catch {
          // Ignore non-JSON body.
        }
        resolve({
          tokenId: device.id,
          platform: 'ios',
          ok: false,
          invalidToken: isApnsTokenInvalid(status, reason),
          error: reason || `APNS_HTTP_${status}`,
        })
      })
      req.end(body)
    }))
    return outcomes
  } finally {
    client.close()
  }
}

async function fetchFcmAccessToken(config: FcmConfig): Promise<string> {
  const assertion = createGoogleOAuthJwt(config)
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(10000),
  })
  const data = await response.json().catch(() => ({})) as { access_token?: string }
  if (!response.ok || typeof data.access_token !== 'string') {
    throw new Error('FCM_AUTH_FAILED')
  }
  return data.access_token
}

async function sendFcmBatch(
  config: FcmConfig,
  devices: PushDeviceToken[],
  payload: PushPayload,
): Promise<SinglePushOutcome[]> {
  if (devices.length === 0) return []
  let accessToken: string
  try {
    accessToken = await fetchFcmAccessToken(config)
  } catch {
    return devices.map((device) => ({
      tokenId: device.id,
      platform: 'android',
      ok: false,
      error: 'FCM_AUTH_FAILED',
    }))
  }

  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/messages:send`
  return mapWithConcurrency(devices, 10, async (device): Promise<SinglePushOutcome> => {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: buildFcmRequestBody(device.token, payload),
        signal: AbortSignal.timeout(10000),
      })
      if (response.ok) return { tokenId: device.id, platform: 'android', ok: true }
      const text = await response.text().catch(() => '')
      return {
        tokenId: device.id,
        platform: 'android',
        ok: false,
        invalidToken: isFcmTokenInvalid(response.status, text),
        error: `FCM_HTTP_${response.status}`,
      }
    } catch {
      return { tokenId: device.id, platform: 'android', ok: false, error: 'FCM_NETWORK_ERROR' }
    }
  })
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let nextIndex = 0
  async function run() {
    while (nextIndex < items.length) {
      const index = nextIndex++
      results[index] = await worker(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
  return results
}

export type DispatchDependencies = {
  sendIos?: (config: ApnsConfig, devices: PushDeviceToken[], payload: PushPayload) => Promise<SinglePushOutcome[]>
  sendAndroid?: (config: FcmConfig, devices: PushDeviceToken[], payload: PushPayload) => Promise<SinglePushOutcome[]>
  pruneInvalidTokenIds?: (ids: string[]) => Promise<void>
}

export async function dispatchPushNotifications(
  config: PushProviderConfig,
  devices: PushDeviceToken[],
  payload: PushPayload,
  deps: DispatchDependencies = {},
): Promise<PushDispatchSummary> {
  const iosDevices = devices.filter((d) => d.platform === 'ios')
  const androidDevices = devices.filter((d) => d.platform === 'android')

  let skippedUnconfigured = 0
  const outcomes: SinglePushOutcome[] = []

  const iosSender = deps.sendIos || sendApnsBatch
  const androidSender = deps.sendAndroid || sendFcmBatch

  if (iosDevices.length > 0) {
    if (config.apns) {
      outcomes.push(...await iosSender(config.apns, iosDevices, payload))
    } else {
      skippedUnconfigured += iosDevices.length
    }
  }

  if (androidDevices.length > 0) {
    if (config.fcm) {
      outcomes.push(...await androidSender(config.fcm, androidDevices, payload))
    } else {
      skippedUnconfigured += androidDevices.length
    }
  }

  const invalidIds = outcomes.filter((o) => o.invalidToken).map((o) => o.tokenId)
  if (invalidIds.length > 0 && deps.pruneInvalidTokenIds) {
    await deps.pruneInvalidTokenIds(invalidIds).catch(() => {})
  }

  const sent = outcomes.filter((o) => o.ok).length
  const failed = outcomes.length - sent

  return {
    configured: Boolean(config.apns || config.fcm),
    iosConfigured: Boolean(config.apns),
    androidConfigured: Boolean(config.fcm),
    targetedDevices: devices.length,
    sent,
    failed,
    skippedUnconfigured,
    prunedTokens: invalidIds.length,
  }
}
