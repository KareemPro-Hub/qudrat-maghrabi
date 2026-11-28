import { supabase } from './supabase'

export type PushStatusResult = {
  configured: boolean
  iosConfigured: boolean
  androidConfigured: boolean
  tableReady: boolean
  targetedUsers: number
  devicesCount: number
}

export type PushSendResult = {
  success: boolean
  configured: boolean
  iosConfigured: boolean
  androidConfigured: boolean
  tableReady?: boolean
  inAppCreated?: number
  targetedDevices: number
  sent: number
  failed: number
  skippedUnconfigured: number
  prunedTokens: number
}

async function callPushApi<T>(payload: Record<string, unknown>): Promise<T> {
  const { data: sessionData } = await supabase.auth.getSession()
  const token = sessionData.session?.access_token
  if (!token) throw new Error('انتهت جلسة الدخول. سجّل الدخول مرة أخرى.')

  const response = await fetch('/api/send-push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error((result as { error?: string }).error || 'تعذّر الاتصال بخدمة إشعارات الجوال.')
  }
  return result as T
}

export function fetchPushStatus(audience: 'students' | 'course' | 'team', courseId?: string) {
  return callPushApi<PushStatusResult>({
    action: 'status',
    audience,
    courseId: courseId || undefined,
  })
}

export function sendMobilePush(params: {
  audience?: 'students' | 'course' | 'team'
  courseId?: string
  userIds?: string[]
  title: string
  body: string
  type?: string
  route?: string
  createInApp?: boolean
}) {
  return callPushApi<PushSendResult>({
    action: 'send',
    ...params,
  })
}
