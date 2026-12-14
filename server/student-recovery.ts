export type RecoveryReminderKind = 'abandoned_checkout' | 'signup_no_purchase'

export type StudentRecoveryReminder = {
  id: string
  event_key: string
  reminder_kind: RecoveryReminderKind
  student_id: string
  student_name: string
  student_email: string
  course_id: string | null
  plan_code: string | null
  plan_name: string
  price_sar: number | string | null
  subject: 'quantitative' | 'verbal'
  resume_url: string
  status: string
  attempts: number
  is_test: boolean
}

const PLATFORM_URL = 'https://www.qudratmaghrabi.com'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  })[character] || character)
}

export function sanitizeResumeUrl(rawUrl: string | null | undefined): string {
  const candidate = (rawUrl || '').trim()
  if (!candidate) return `${PLATFORM_URL}/#qm-prices`
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol === 'https:' && parsed.origin === PLATFORM_URL) {
      return parsed.toString()
    }
  } catch {
    // Fall back to safe platform pricing anchor.
  }
  return `${PLATFORM_URL}/#qm-prices`
}

export function isValidStudentEmail(email: string | null | undefined): boolean {
  const value = (email || '').trim()
  return value.length > 0 && value.length <= 254 && EMAIL_RE.test(value)
}

function formatPriceSar(raw: number | string | null | undefined): string | null {
  if (raw === null || raw === undefined || raw === '') return null
  const num = Number(raw)
  if (!Number.isFinite(num) || num <= 0) return null
  return Number.isInteger(num) ? `${num} ريال` : `${num.toFixed(2)} ريال`
}

export function buildStudentRecoveryNotification(row: StudentRecoveryReminder): {
  title: string
  body: string
  type: 'payment' | 'info'
  route: string
} {
  const planName = (row.plan_name || '').trim() || 'باقة قدرات المغربي'

  if (row.reminder_kind === 'abandoned_checkout') {
    return {
      title: `خطوة واحدة وتكمل اشتراكك في ${planName}`,
      body: `لاحظنا إنك توقفت قبل إتمام الدفع لباقة «${planName}» — ارجع الآن واستكمل اشتراكك لتبدأ رحلتك لفوق الـ 97 في القدرات.`,
      type: 'payment',
      route: '/dashboard',
    }
  }

  return {
    title: 'جاهز تكمل رحلتك في قدرات المغربي؟',
    body: 'حسابك جاهز وفي انتظارك 6 حصص مجانية للتجربة في الكمي واللفظي — ادخل الآن واختر باقتك وابدأ التدريب.',
    type: 'info',
    route: '/dashboard',
  }
}

export function buildStudentRecoveryEmail(row: StudentRecoveryReminder): {
  to: string[]
  subject: string
  text: string
  html: string
} {
  const recipient = (row.student_email || '').trim().toLowerCase()
  const studentName = (row.student_name || '').trim() || 'طالبنا العزيز'
  const planName = (row.plan_name || '').trim() || 'قدرات المغربي'
  const resumeUrl = sanitizeResumeUrl(row.resume_url)
  const priceLabel = formatPriceSar(row.price_sar)

  const safeName = escapeHtml(studentName)
  const safePlan = escapeHtml(planName)
  const safeResumeUrl = escapeHtml(resumeUrl)
  const safeDashboardUrl = escapeHtml(`${PLATFORM_URL}/dashboard`)

  const isAbandoned = row.reminder_kind === 'abandoned_checkout'
  const testPrefix = row.is_test ? '[اختبار] ' : ''

  const subject = isAbandoned
    ? `${testPrefix}خطوة واحدة وتكمل اشتراكك في ${planName} — قدرات المغربي`
    : `${testPrefix}جاهز تكمل رحلتك لفوق الـ 97 في القدرات؟ — قدرات المغربي`

  const preheader = isAbandoned
    ? `توقفت قبل إتمام الاشتراك في ${planName} — ارجع وأكمل خطوتك في ثوانٍ.`
    : 'حسابك جاهز في قدرات المغربي — جرّب 6 حصص مجانية وابدأ رحلتك الآن.'

  const badgeText = isAbandoned ? 'تذكير باستكمال الاشتراك' : 'استكمل رحلتك التعليمية'
  const heroTitle = isAbandoned
    ? 'باقتك جاهزة… لم يتبقَّ إلا خطوة واحدة'
    : 'حسابك جاهز للانطلاق نحو +97 في القدرات'
  const heroSubtitle = isAbandoned
    ? 'يمكنك إكمال اشتراكك مباشرة من حيث توقفت دون إعادة أي خطوة.'
    : 'منصة واحدة تجمع الكمي واللفظي بخطوات سهلة مع حصص مجانية للتجربة.'

  const bodyCopy = isAbandoned
    ? `لاحظنا أنك بدأت خطوة الاشتراك في <strong>${safePlan}</strong>${priceLabel ? ` (${escapeHtml(priceLabel)})` : ''} ولم تكتمل العملية بعد. كل ما تحتاجه لتفعيل حسابك والوصول الكامل للشرح والأقسام الذهبية هو استكمال الخطوة من الزر بالأسفل:`
    : `سعدنا بانضمامك إلى منصة <strong>قدرات المغربي</strong>! حسابك مفعّل وجاهز الآن، ويمكنك تجربة <strong>6 حصص مجانية</strong> (3 في بابا الكمي و3 في بابا اللفظي) أو اختيار الباقة المناسبة لك والانطلاق مباشرة:`

  const highlights = isAbandoned
    ? [
        'تفعيل فوري للحساب فور إتمام الدفع لمدة 6 أشهر كاملة',
        'شرح تأسيسي مبسّط + الأقسام الذهبية + اختبارات محاكاة حقيقية',
        'قسم «أخطائي» الذكي لمراجعة أخطائك وإعادة حلها بسهولة',
      ]
    : [
        '6 حصص مجانية للتجربة قبل الاشتراك في الكمي واللفظي',
        'باقة بابا الكمي، باقة بابا اللفظي، أو الباكدج الشامل الأوفر للاثنين معًا',
        'تدريبات منظمة وخطة مذاكرة تساعدك توصل لفوق الـ 97 بإذن الله',
      ]

  const ctaLabel = isAbandoned ? 'أكمل اشتراكك الآن ←' : 'استعرض الباقات واستكمل رحلتك ←'
  const secondaryCta = isAbandoned
    ? ''
    : `<p style="margin:14px 0 0;text-align:center;font-size:14px;line-height:24px;"><a href="${safeDashboardUrl}" style="color:#7428af;font-weight:700;text-decoration:underline;">أو ادخل لحسابك وجرّب الحصص المجانية أولًا</a></p>`

  const text = [
    subject,
    '',
    `أهلًا ${studentName}،`,
    isAbandoned
      ? `لاحظنا أنك بدأت الاشتراك في ${planName}${priceLabel ? ` (${priceLabel})` : ''} ولم تكمل الدفع بعد.`
      : 'حسابك جاهز في منصة قدرات المغربي مع 6 حصص مجانية للتجربة في الكمي واللفظي.',
    '',
    `${ctaLabel.replace(' ←', '')}: ${resumeUrl}`,
    '',
    'بالتوفيق في رحلتك نحو التفوق — منصة قدرات المغربي',
  ].join('\n')

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>${escapeHtml(subject)}</title>
    <style>
      body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
      table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
      img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
      table { border-collapse: collapse !important; }
      @media only screen and (max-width: 640px) {
        .email-shell { width: 100% !important; border-radius: 0 !important; }
        .email-pad { padding-right: 22px !important; padding-left: 22px !important; }
        .email-title { font-size: 25px !important; line-height: 36px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background-color:#f3eff8;font-family:Arial,Tahoma,sans-serif;color:#2d2140;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
      ${escapeHtml(preheader)}
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f3eff8" style="width:100%;background-color:#f3eff8;">
      <tr>
        <td align="center" style="padding:30px 14px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" align="center" bgcolor="#ffffff" class="email-shell" style="width:600px;max-width:600px;background-color:#ffffff;border:1px solid #e8e0f1;border-radius:24px;overflow:hidden;box-shadow:0 14px 38px rgba(55,20,95,0.12);">
            <tr>
              <td align="center" bgcolor="#3d1070" style="padding:28px 26px 32px;background-color:#3d1070;background-image:linear-gradient(135deg,#3d1070 0%,#7428af 54%,#d52f8c 100%);">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" bgcolor="#ffffff" style="background-color:#ffffff;border-radius:18px;">
                  <tr>
                    <td align="center" style="padding:10px 20px;">
                      <img src="${PLATFORM_URL}/home/brand/logo.png" width="118" alt="قدرات المغربي" style="display:block;width:118px;max-width:118px;height:auto;">
                    </td>
                  </tr>
                </table>
                <p style="margin:22px 0 8px;color:#ffc33d;font-size:13px;line-height:22px;font-weight:700;">${escapeHtml(badgeText)}</p>
                <h1 class="email-title" style="margin:0;color:#ffffff;font-size:29px;line-height:42px;font-weight:800;">${escapeHtml(heroTitle)}</h1>
                <p style="margin:10px 0 0;color:#eadff5;font-size:15px;line-height:26px;">${escapeHtml(heroSubtitle)}</p>
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:34px 40px 14px;text-align:right;">
                <p style="margin:0 0 14px;color:#281a3d;font-size:20px;line-height:32px;font-weight:700;">أهلًا ${safeName}،</p>
                <p style="margin:0 0 20px;color:#554a63;font-size:16px;line-height:30px;">${bodyCopy}</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#faf7fd;border:1px solid #ece3f6;border-radius:16px;margin-bottom:26px;">
                  <tr>
                    <td style="padding:18px 20px;">
                      ${highlights.map((item) => `<p style="margin:0 0 10px;color:#34234d;font-size:14.5px;line-height:26px;">✓ &nbsp;${escapeHtml(item)}</p>`).join('')}
                    </td>
                  </tr>
                </table>
                <div style="text-align:center;margin:26px 0 10px;">
                  <a href="${safeResumeUrl}" style="display:inline-block;background-color:#7428af;background-image:linear-gradient(135deg,#ff8008 0%,#e91e8c 100%);color:#ffffff;padding:15px 38px;border-radius:999px;text-decoration:none;font-weight:800;font-size:16px;">
                    ${escapeHtml(ctaLabel)}
                  </a>
                </div>
                ${secondaryCta}
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:20px 40px 30px;text-align:center;border-top:1px solid #f0e9f7;">
                <p style="margin:0;color:#8a7f98;font-size:13px;line-height:24px;">
                  تمنياتنا لك بالتوفيق والدرجة العالية — فريق منصة قدرات المغربي<br>
                  <a href="${PLATFORM_URL}" style="color:#7428af;text-decoration:none;font-weight:700;">www.qudratmaghrabi.com</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

  return { to: [recipient], subject, text, html }
}

export type StudentRecoveryDependencies = {
  find: (id: string, token: string) => Promise<StudentRecoveryReminder | null>
  claim: (id: string, token: string) => Promise<StudentRecoveryReminder | null>
  isAlreadySubscribed: (row: StudentRecoveryReminder) => Promise<boolean>
  markCancelled: (id: string) => Promise<void>
  markSent: (id: string, summary: {
    emailSent: boolean
    providerEmailId: string | null
    pushSentCount: number
    inAppSent: boolean
    lastError: string | null
  }) => Promise<void>
  markFailed: (id: string, reason: string) => Promise<void>
  createInApp: (row: StudentRecoveryReminder, notif: ReturnType<typeof buildStudentRecoveryNotification>) => Promise<boolean>
  sendPush: (row: StudentRecoveryReminder, notif: ReturnType<typeof buildStudentRecoveryNotification>) => Promise<{ sent: number; failed: number }>
  sendEmail: (row: StudentRecoveryReminder, email: ReturnType<typeof buildStudentRecoveryEmail>) => Promise<{ ok: boolean; providerId?: string; skipped?: boolean; error?: string }>
}

export async function processStudentRecoveryReminder(
  input: unknown,
  deps: StudentRecoveryDependencies,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const body = input as { reminder_id?: unknown; token?: unknown } | null
  if (
    typeof body?.reminder_id !== 'string'
    || !UUID_RE.test(body.reminder_id)
    || typeof body.token !== 'string'
    || !UUID_RE.test(body.token)
  ) {
    return { status: 401, body: { error: 'UNAUTHORIZED' } }
  }

  const row = await deps.find(body.reminder_id, body.token)
  if (!row) return { status: 401, body: { error: 'UNAUTHORIZED' } }

  if (row.status === 'sent') return { status: 200, body: { state: 'sent', duplicate: true } }
  if (row.status === 'cancelled') return { status: 200, body: { state: 'cancelled', duplicate: true } }

  const claimed = await deps.claim(row.id, body.token)
  if (!claimed) return { status: 200, body: { state: 'not_due' } }

  // Live re-check right before sending: if the student subscribed meanwhile, cancel silently.
  const alreadySubscribed = await deps.isAlreadySubscribed(claimed)
  if (alreadySubscribed) {
    await deps.markCancelled(claimed.id)
    return { status: 200, body: { state: 'cancelled', reason: 'already_subscribed' } }
  }

  const notif = buildStudentRecoveryNotification(claimed)
  let inAppSent = false
  let pushSentCount = 0
  let emailSent = false
  let providerEmailId: string | null = null
  let emailAttemptedAndFailed = false
  let lastError: string | null = null

  // 1) In-app notification (best-effort, never blocks email/push).
  try {
    inAppSent = await deps.createInApp(claimed, notif)
  } catch {
    lastError = 'IN_APP_INSERT_FAILED'
  }

  // 2) Mobile App Push (best-effort for students who have the mobile app installed).
  try {
    const pushRes = await deps.sendPush(claimed, notif)
    pushSentCount = pushRes.sent
  } catch {
    lastError = lastError ? `${lastError};PUSH_FAILED` : 'PUSH_FAILED'
  }

  // 3) Branded Email via Resend.
  if (isValidStudentEmail(claimed.student_email)) {
    try {
      const emailPayload = buildStudentRecoveryEmail(claimed)
      const emailRes = await deps.sendEmail(claimed, emailPayload)
      if (emailRes.ok) {
        emailSent = true
        providerEmailId = emailRes.providerId || null
      } else if (!emailRes.skipped) {
        emailAttemptedAndFailed = true
        lastError = emailRes.error || 'EMAIL_SEND_FAILED'
      }
    } catch {
      emailAttemptedAndFailed = true
      lastError = 'EMAIL_SEND_EXCEPTION'
    }
  }

  // Retry only if email failed AND no mobile push got delivered.
  if (emailAttemptedAndFailed && pushSentCount === 0) {
    await deps.markFailed(claimed.id, lastError || 'DELIVERY_FAILED')
    return { status: 502, body: { state: 'retry_pending', inAppSent, pushSentCount, emailSent } }
  }

  await deps.markSent(claimed.id, {
    emailSent,
    providerEmailId,
    pushSentCount,
    inAppSent,
    lastError,
  })

  return {
    status: 200,
    body: {
      state: 'sent',
      emailSent,
      pushSentCount,
      inAppSent,
    },
  }
}
