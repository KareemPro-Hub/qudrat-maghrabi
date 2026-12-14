import { getSupabaseAdmin, type ApiRequest, type ApiResponse } from '../server/paymob.js'
import {
  dispatchPushNotifications,
  readPushProviderConfig,
  type PushDeviceToken,
} from '../server/push-delivery.js'
import {
  processStudentRecoveryReminder,
  type StudentRecoveryReminder,
} from '../server/student-recovery.js'

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' })

  try {
    const admin = getSupabaseAdmin()
    const resendKey = (process.env.RESEND_API_KEY || '').trim()
    const fromEmail = (process.env.RESEND_FROM_EMAIL || 'قدرات المغربي <noreply@qudratmaghrabi.com>').trim()
    const pushConfig = readPushProviderConfig()

    const ensure = (error: unknown) => {
      if (error) throw new Error('Recovery reminder persistence failed')
    }

    const result = await processStudentRecoveryReminder(req.body, {
      async find(id, token) {
        const { data, error } = await admin
          .from('student_recovery_outbox')
          .select('*')
          .eq('id', id)
          .eq('dispatch_token', token)
          .maybeSingle()
        ensure(error)
        return data as StudentRecoveryReminder | null
      },

      async claim(id, token) {
        const { data, error } = await admin
          .rpc('claim_student_recovery_reminder', { p_id: id, p_token: token })
          .maybeSingle()
        ensure(error)
        return data as StudentRecoveryReminder | null
      },

      async isAlreadySubscribed(row) {
        const { data, error } = await admin.rpc('check_student_recovery_already_subscribed', { p_id: row.id })
        if (error) return false
        return Boolean(data)
      },

      async markCancelled(id) {
        const { error } = await admin
          .from('student_recovery_outbox')
          .update({ status: 'cancelled', locked_until: null })
          .eq('id', id)
        ensure(error)
      },

      async markSent(id, summary) {
        const { error } = await admin
          .from('student_recovery_outbox')
          .update({
            status: 'sent',
            email_sent: summary.emailSent,
            provider_email_id: summary.providerEmailId,
            push_sent_count: summary.pushSentCount,
            in_app_sent: summary.inAppSent,
            sent_at: new Date().toISOString(),
            locked_until: null,
            last_error: summary.lastError,
          })
          .eq('id', id)
          .eq('status', 'processing')
        ensure(error)
      },

      async markFailed(id, reason) {
        const { error } = await admin.rpc('fail_student_recovery_reminder', {
          p_id: id,
          p_reason: reason,
        })
        ensure(error)
      },

      async createInApp(row, notif) {
        const { error } = await admin.from('notifications').insert({
          user_id: row.student_id,
          title: notif.title,
          body: notif.body,
          type: notif.type,
          subject: row.subject || 'quantitative',
        })
        return !error
      },

      async sendPush(row, notif) {
        if (!pushConfig.apns && !pushConfig.fcm) {
          return { sent: 0, failed: 0 }
        }
        const { data, error } = await admin
          .from('device_push_tokens')
          .select('id, user_id, platform, token')
          .eq('user_id', row.student_id)
        if (error || !data || data.length === 0) {
          return { sent: 0, failed: 0 }
        }
        const tokens = (data as PushDeviceToken[]).filter(
          (item) => item.platform === 'ios' || item.platform === 'android',
        )
        if (tokens.length === 0) return { sent: 0, failed: 0 }

        const summary = await dispatchPushNotifications(
          tokens,
          {
            title: notif.title,
            body: notif.body,
            type: notif.type,
            route: notif.route,
          },
          pushConfig,
          {
            pruneInvalidTokens: async (invalidIds) => {
              if (invalidIds.length === 0) return
              await admin.from('device_push_tokens').delete().in('id', invalidIds)
            },
          },
        )
        return { sent: summary.sent, failed: summary.failed }
      },

      async sendEmail(row, email) {
        if (!resendKey) return { ok: false, skipped: true }
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': `student-recovery/${row.id}`,
          },
          body: JSON.stringify({
            from: fromEmail,
            to: email.to,
            subject: email.subject,
            text: email.text,
            html: email.html,
          }),
          signal: AbortSignal.timeout(15000),
        })
        const data = await response.json().catch(() => ({})) as { id?: string; message?: string }
        if (!response.ok || typeof data.id !== 'string') {
          return { ok: false, error: `RESEND_HTTP_${response.status}` }
        }
        return { ok: true, providerId: data.id }
      },
    })

    return res.status(result.status).json(result.body)
  } catch {
    return res.status(500).json({ error: 'RECOVERY_SERVICE_ERROR' })
  }
}
