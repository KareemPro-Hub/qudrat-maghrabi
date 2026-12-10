import { getSupabaseAdmin, type ApiRequest, type ApiResponse } from '../server/paymob.js'
import { createClient } from '@supabase/supabase-js'
import {
  dispatchPushNotifications,
  readPushProviderConfig,
  type PushDeviceToken,
} from '../server/push-delivery.js'

const STAFF_ROLES = new Set(['admin', 'teacher', 'content_manager', 'student_manager', 'quiz_manager'])

type PushRequestBody = {
  action?: 'status' | 'send'
  audience?: 'students' | 'course' | 'team'
  courseId?: string
  userIds?: string[]
  title?: string
  body?: string
  type?: string
  route?: string
  createInApp?: boolean
}

async function verifyStaffCaller(req: ApiRequest) {
  const authHeader = Array.isArray(req.headers?.authorization)
    ? req.headers.authorization[0]
    : req.headers?.authorization || ''
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!authHeader.startsWith('Bearer ') || !supabaseUrl || !supabaseAnonKey) return null

  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: authHeader, apikey: supabaseAnonKey },
  })
  if (!userRes.ok) return null
  const user = await userRes.json() as { id?: string }
  if (!user.id) return null

  const scoped = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: authHeader } } })
  const { data: profile, error } = await scoped
    .from('profiles')
    .select('role, staff_subject, is_active')
    .eq('id', user.id)
    .maybeSingle()

  if (error || !profile?.is_active || !STAFF_ROLES.has(profile.role)) return null
  return { scoped, staffSubject: profile.staff_subject || null }
}

async function resolveTargetUserIds(
  body: PushRequestBody,
  caller: NonNullable<Awaited<ReturnType<typeof verifyStaffCaller>>>,
): Promise<{ userIds: string[]; subject: string }> {
  const defaultSubject = caller.staffSubject || 'quantitative'
  if (Array.isArray(body.userIds) && body.userIds.length > 0) {
    const ids = [...new Set(body.userIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))]
    const allowed: string[] = []
    for (let offset = 0; offset < ids.length; offset += 150) {
      const { data, error } = await caller.scoped.from('profiles').select('id').in('id', ids.slice(offset, offset + 150))
      if (error) throw new Error('TARGET_LOOKUP_FAILED')
      allowed.push(...(data || []).map((row) => row.id))
    }
    return { userIds: allowed, subject: defaultSubject }
  }

  const admin = getSupabaseAdmin()
  const audience = body.audience || 'students'

  if (audience === 'students') {
    const { data, error } = await caller.scoped.from('profiles').select('id').eq('role', 'student')
    if (error) throw new Error('TARGET_LOOKUP_FAILED')
    return { userIds: (data || []).map((row: { id: string }) => row.id), subject: defaultSubject }
  }

  if (audience === 'team') {
    const { data, error } = await caller.scoped
      .from('profiles')
      .select('id')
      .in('role', ['admin', 'teacher', 'content_manager', 'student_manager', 'quiz_manager'])
    if (error) throw new Error('TARGET_LOOKUP_FAILED')
    return { userIds: (data || []).map((row: { id: string }) => row.id), subject: defaultSubject }
  }

  if (audience === 'course') {
    const courseId = (body.courseId || '').trim()
    if (!courseId) throw new Error('COURSE_REQUIRED')
    // Include students enrolled directly in the course OR in its parent bundle course.
    let courseQuery = admin
      .from('courses')
      .select('id, parent_course_id, subject')
      .eq('id', courseId)
    if (caller.staffSubject) {
      courseQuery = courseQuery.eq('subject', caller.staffSubject)
    }
    const { data: courseRow } = await courseQuery.maybeSingle()

    if (!courseRow) return { userIds: [], subject: caller.staffSubject || 'quantitative' }
    const courseIds = [courseId]
    if (courseRow?.parent_course_id) courseIds.push(courseRow.parent_course_id)

    const nowIso = new Date().toISOString()
    const { data, error } = await admin
      .from('enrollments')
      .select('student_id')
      .eq('payment_status', 'paid')
      .in('course_id', courseIds)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)

    if (error) throw new Error('TARGET_LOOKUP_FAILED')
    return {
      userIds: Array.from(new Set((data || []).map((row: { student_id: string }) => row.student_id).filter(Boolean))),
      subject: courseRow.subject || caller.staffSubject || 'quantitative',
    }
  }

  return { userIds: [], subject: defaultSubject }
}

async function fetchDeviceTokens(userIds: string[]): Promise<PushDeviceToken[]> {
  if (userIds.length === 0) return []
  const admin = getSupabaseAdmin()
  const tokens: PushDeviceToken[] = []
  // Chunk IN queries to stay well under PostgREST URL limits.
  for (let i = 0; i < userIds.length; i += 150) {
    const slice = userIds.slice(i, i + 150)
    const { data, error } = await admin
      .from('device_push_tokens')
      .select('id, user_id, platform, token')
      .in('user_id', slice)
    if (error) {
      // Table might not be migrated yet — fail cleanly so admin UX stays clear.
      if (error.code === '42P01' || error.message?.includes('device_push_tokens')) {
        throw new Error('PUSH_TABLE_NOT_READY')
      }
      throw new Error('TOKEN_LOOKUP_FAILED')
    }
    for (const row of (data || []) as PushDeviceToken[]) {
      if (row.platform === 'ios' || row.platform === 'android') {
        tokens.push(row)
      }
    }
  }
  return tokens
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const caller = await verifyStaffCaller(req)
  if (!caller) return res.status(401).json({ error: 'غير مصرح لك بتنفيذ هذا الإجراء.' })

  const body = (req.body || {}) as PushRequestBody
  const action = body.action || 'send'
  const config = readPushProviderConfig()

  try {
    if (action === 'status') {
      const { userIds } = await resolveTargetUserIds(body, caller)
      let devicesCount = 0
      let tableReady = true
      try {
        const devices = await fetchDeviceTokens(userIds)
        devicesCount = devices.length
      } catch (err) {
        if (err instanceof Error && err.message === 'PUSH_TABLE_NOT_READY') {
          tableReady = false
        } else {
          throw err
        }
      }
      return res.status(200).json({
        configured: Boolean(config.apns || config.fcm),
        iosConfigured: Boolean(config.apns),
        androidConfigured: Boolean(config.fcm),
        tableReady,
        targetedUsers: userIds.length,
        devicesCount,
      })
    }

    const title = (body.title || '').trim()
    const messageBody = (body.body || '').trim()
    const type = (body.type || 'info').trim() || 'info'
    const route = (body.route || 'notifications').trim() || 'notifications'
    if (!title || !messageBody) {
      return res.status(400).json({ error: 'العنوان ونص الإشعار مطلوبان.' })
    }

    const { userIds, subject: targetSubject } = await resolveTargetUserIds(body, caller)
    if (userIds.length === 0) {
      return res.status(200).json({
        success: true,
        configured: Boolean(config.apns || config.fcm),
        iosConfigured: Boolean(config.apns),
        androidConfigured: Boolean(config.fcm),
        inAppCreated: 0,
        targetedDevices: 0,
        sent: 0,
        failed: 0,
        skippedUnconfigured: 0,
        prunedTokens: 0,
      })
    }

    const admin = getSupabaseAdmin()
    let inAppCreated = 0
    if (body.createInApp) {
      const rows = userIds.map((userId) => ({ user_id: userId, title, body: messageBody, type, subject: targetSubject }))
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200)
        const { error } = await admin.from('notifications').insert(chunk)
        if (!error) inAppCreated += chunk.length
      }
    }

    let devices: PushDeviceToken[] = []
    try {
      devices = await fetchDeviceTokens(userIds)
    } catch (err) {
      if (err instanceof Error && err.message === 'PUSH_TABLE_NOT_READY') {
        return res.status(200).json({
          success: true,
          configured: false,
          iosConfigured: Boolean(config.apns),
          androidConfigured: Boolean(config.fcm),
          tableReady: false,
          inAppCreated,
          targetedDevices: 0,
          sent: 0,
          failed: 0,
          skippedUnconfigured: 0,
          prunedTokens: 0,
        })
      }
      throw err
    }

    const summary = await dispatchPushNotifications(
      config,
      devices,
      { title, body: messageBody, type, route },
      {
        async pruneInvalidTokenIds(ids) {
          if (ids.length === 0) return
          await admin.from('device_push_tokens').delete().in('id', ids)
        },
      },
    )

    return res.status(200).json({
      success: true,
      tableReady: true,
      inAppCreated,
      ...summary,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'COURSE_REQUIRED') {
      return res.status(400).json({ error: 'اختر الكورس المستهدف.' })
    }
    return res.status(500).json({ error: 'تعذّر إرسال إشعارات الجوال حاليًا.' })
  }
}
