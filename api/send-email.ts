type ApiRequest = {
  method?: string
  headers?: {
    authorization?: string
  }
  body?: {
    to?: string
    type?: string
    data?: {
      studentName?: string
      courseName?: string
      lessonName?: string
      quizTitle?: string
      score?: string | number
      totalMarks?: string | number
      courseId?: string
      title?: string
      body?: string
      memberName?: string
      inviteLink?: string
      roleLabel?: string
      bookingId?: string
    }
  }
}

type ApiResponse = {
  status(code: number): ApiResponse
  json(body: unknown): ApiResponse
}

type ResendError = {
  message?: string
  name?: string
  statusCode?: number
}

const PLATFORM_URL = 'https://www.qudratmaghrabi.com'
const PRIVATE_TUTORING_TEACHER_EMAIL = 'mr.ali.maths1@gmail.com'
const ARABIC_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

function formatSlotDateArabic(slotDate: string) {
  const parts = slotDate.split('-').map((n) => Number(n))
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return slotDate
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
  const dayName = ARABIC_DAYS[dt.getUTCDay()] || ''
  return `${dayName} ${slotDate}`
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function isSafeZoomUrl(value: string) {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:'
      && (parsed.hostname === 'zoom.us' || parsed.hostname.endsWith('.zoom.us') || parsed.hostname === 'meet.google.com')
  } catch {
    return false
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  })[character] || character)
}

type Requester = { id: string, email: string, role: string, staffSubject: string | null }

// يتحقق من توكن المستخدم ويرجع هويته ودوره، أو null لو التوكن غائب أو غير صالح.
async function getRequester(req: ApiRequest): Promise<Requester | null> {
  const authHeader = req.headers?.authorization ?? ''
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY

  if (!authHeader.startsWith('Bearer ') || !supabaseUrl || !supabaseAnonKey) return null

  const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      Authorization: authHeader,
      apikey: supabaseAnonKey,
    },
  })
  if (!authResponse.ok) return null

  const user = await authResponse.json() as { id?: string, email?: string }
  if (!user.id) return null

  const profileResponse = await fetch(
    `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role,email,is_active,staff_subject`,
    {
      headers: {
        Authorization: authHeader,
        apikey: supabaseAnonKey,
      },
    },
  )
  if (!profileResponse.ok) return null

  const profiles = await profileResponse.json() as Array<{ role?: string, email?: string, is_active?: boolean, staff_subject?: string | null }>
  if (profiles.length !== 1 || profiles[0].is_active !== true) return null

  return {
    id: user.id,
    email: (profiles[0].email || user.email || '').trim().toLowerCase(),
    role: profiles[0].role || '',
    staffSubject: profiles[0].staff_subject ?? null,
  }
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254
}

function isTrustedInviteLink(value: string) {
  try {
    const inviteUrl = new URL(value)
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
    if (!supabaseUrl) return false
    const expectedOrigin = new URL(supabaseUrl).origin
    return inviteUrl.protocol === 'https:'
      && inviteUrl.origin === expectedOrigin
      && inviteUrl.pathname === '/auth/v1/verify'
  } catch {
    return false
  }
}

export function buildTeamInviteEmail(memberName: string, roleLabel: string, inviteLink: string) {
  const safeMemberName = escapeHtml(memberName)
  const safeRoleLabel = escapeHtml(roleLabel)
  const safeInviteLink = escapeHtml(inviteLink)

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>دعوتك للانضمام إلى فريق قدرات المغربي</title>
    <style>
      body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
      table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
      img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
      table { border-collapse: collapse !important; }
      @media only screen and (max-width: 640px) {
        .email-shell { width: 100% !important; border-radius: 0 !important; }
        .email-pad { padding-right: 22px !important; padding-left: 22px !important; }
        .email-title { font-size: 27px !important; line-height: 38px !important; }
        .email-button { display: block !important; padding-right: 18px !important; padding-left: 18px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background-color:#f3eff8;font-family:Arial,Tahoma,sans-serif;color:#2d2140;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
      تم إنشاء حسابك في فريق قدرات المغربي — عيّن كلمة المرور وابدأ الآن.
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f3eff8" style="width:100%;background-color:#f3eff8;">
      <tr>
        <td align="center" style="padding:32px 14px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" align="center" bgcolor="#ffffff" class="email-shell" style="width:600px;max-width:600px;background-color:#ffffff;border:1px solid #e8e0f1;border-radius:24px;overflow:hidden;box-shadow:0 14px 38px rgba(55,20,95,0.12);">
            <tr>
              <td align="center" bgcolor="#3d1070" style="padding:30px 28px 34px;background-color:#3d1070;background-image:linear-gradient(135deg,#3d1070 0%,#7428af 54%,#d52f8c 100%);">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" bgcolor="#ffffff" style="background-color:#ffffff;border-radius:18px;">
                  <tr>
                    <td align="center" style="padding:10px 20px;">
                      <img src="${PLATFORM_URL}/home/brand/logo.png" width="118" alt="قدرات المغربي" style="display:block;width:118px;max-width:118px;height:auto;">
                    </td>
                  </tr>
                </table>
                <p style="margin:24px 0 8px;color:#ffc33d;font-size:13px;line-height:22px;font-weight:700;letter-spacing:.3px;">دعوة خاصة لفريق العمل</p>
                <h1 class="email-title" style="margin:0;color:#ffffff;font-size:32px;line-height:44px;font-weight:800;">مرحبًا بك في فريق قدرات المغربي</h1>
                <p style="margin:10px 0 0;color:#eadff5;font-size:16px;line-height:28px;">حسابك جاهز، ولم يتبقَّ سوى تعيين كلمة المرور.</p>
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:36px 42px 14px;text-align:right;">
                <p style="margin:0 0 16px;color:#281a3d;font-size:20px;line-height:32px;font-weight:700;">أهلًا ${safeMemberName}،</p>
                <p style="margin:0;color:#655a70;font-size:16px;line-height:30px;">
                  تمت إضافتك إلى فريق منصة قدرات المغربي. يمكنك الدخول إلى لوحة العمل بالصلاحيات المرتبطة بالدور التالي:
                </p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:24px 0;">
                  <tr>
                    <td bgcolor="#fbf7ff" style="padding:18px 20px;background-color:#fbf7ff;border:1px solid #eadff4;border-radius:14px;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td style="color:#776b82;font-size:13px;line-height:22px;">الدور المعيّن</td>
                          <td align="left">
                            <span style="display:inline-block;padding:7px 14px;background-color:#fbe8b7;border:1px solid #f3cf72;border-radius:999px;color:#8c5a00;font-size:14px;line-height:20px;font-weight:700;">${safeRoleLabel}</span>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 24px;color:#655a70;font-size:15px;line-height:28px;">
                  اضغط على الزر التالي لإنشاء كلمة المرور، وبعدها ستنتقل مباشرةً إلى حسابك على المنصة.
                </p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                  <tr>
                    <td align="center" bgcolor="#f5ac19" style="background-color:#f5ac19;border-radius:13px;box-shadow:0 8px 20px rgba(245,172,25,.28);">
                      <a href="${safeInviteLink}" class="email-button" style="display:block;padding:16px 28px;color:#2d1643;font-size:16px;line-height:24px;font-weight:800;text-align:center;text-decoration:none;border-radius:13px;">
                        تعيين كلمة المرور والدخول
                      </a>
                    </td>
                  </tr>
                </table>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin-top:24px;">
                  <tr>
                    <td bgcolor="#f7f5fa" style="padding:16px 18px;background-color:#f7f5fa;border-right:4px solid #7b31b5;border-radius:10px;color:#776b82;font-size:13px;line-height:24px;">
                      هذا الرابط مخصص لك. حفاظًا على أمان حسابك، لا تشاركه مع أي شخص.
                    </td>
                  </tr>
                </table>
                <p style="margin:20px 0 0;color:#94899e;font-size:12px;line-height:22px;text-align:center;">
                  إذا واجهتك مشكلة في الزر،
                  <a href="${safeInviteLink}" style="color:#6e2ca6;font-weight:700;text-decoration:underline;">افتح رابط التعيين مباشرةً</a>.
                </p>
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:22px 42px 34px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-top:1px solid #eee8f4;">
                  <tr>
                    <td align="center" style="padding-top:22px;color:#9a90a3;font-size:12px;line-height:22px;">
                      وصلت إليك هذه الرسالة لأن مدير المنصة أضافك إلى فريق العمل.<br>
                      <a href="${PLATFORM_URL}" style="color:#6e2ca6;text-decoration:none;font-weight:700;">منصة قدرات المغربي</a>
                      &nbsp;•&nbsp; طريقك للتفوّق في القدرات
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

function providerErrorResponse(result: ResendError | null) {
  const message = result?.message?.toLowerCase() || ''

  if (message.includes('domain') && (message.includes('not verified') || message.includes('associated domain'))) {
    return {
      status: 503,
      body: {
        code: 'EMAIL_DOMAIN_NOT_VERIFIED',
        error: 'تعذّر إرسال الدعوة لأن نطاق البريد لم يكتمل توثيقه بعد. حاول مرة أخرى بعد قليل.',
      },
    }
  }

  if (message.includes('api key') || message.includes('unauthorized')) {
    return {
      status: 503,
      body: {
        code: 'EMAIL_PROVIDER_AUTH_FAILED',
        error: 'خدمة البريد غير متاحة مؤقتًا بسبب مشكلة في إعدادات الإرسال.',
      },
    }
  }

  return {
    status: 502,
    body: {
      code: 'EMAIL_PROVIDER_REJECTED',
      error: 'تعذّر إرسال الإيميل من مزوّد البريد. حاول مرة أخرى بعد قليل.',
    },
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { to, type, data } = req.body ?? {}

  if (!type) {
    return res.status(400).json({ error: 'Missing required fields' })
  }

  // كل الأنواع تتطلب مستخدمًا مسجّلًا. الأنواع الإدارية تتطلب دور admin،
  // و quiz_passed مسموح للطالب لنفسه فقط، وإلا كانت النقطة مفتوحة للعالم.
  const requester = await getRequester(req)
  if (!requester) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const RESEND_API_KEY = process.env.RESEND_API_KEY
  if (!RESEND_API_KEY) {
    return res.status(500).json({ error: 'Email service not configured' })
  }

  // إشعارات الكورس الفردي الخاص (تحقق مباشر من قاعدة البيانات بدون الاعتماد على عناوين من العميل)
  if (type === 'private_tutoring_booking' || type === 'private_tutoring_update') {
    const bookingId = (data?.bookingId ?? '').toString().trim()
    if (!isUuid(bookingId)) {
      return res.status(400).json({ error: 'Invalid booking id' })
    }
    if (type === 'private_tutoring_update' && !(requester.role === 'admin' && !requester.staffSubject)) {
      return res.status(403).json({ error: 'Forbidden' })
    }

    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
    const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
    if (!supabaseUrl || !supabaseAnonKey) {
      return res.status(500).json({ error: 'Database service not configured' })
    }

    const bookingResponse = await fetch(
      `${supabaseUrl}/rest/v1/private_tutoring_bookings?id=eq.${encodeURIComponent(bookingId)}&select=id,student_id,slot_date,status,zoom_url,teacher_notes,student_name,student_email,student_phone&limit=1`,
      {
        headers: {
          Authorization: String(req.headers?.authorization),
          apikey: supabaseAnonKey,
        },
      },
    )
    if (!bookingResponse.ok) {
      return res.status(500).json({ error: 'Booking lookup failed' })
    }
    const bookings = await bookingResponse.json().catch(() => []) as Array<{
      id: string
      student_id: string
      slot_date: string
      status: string
      zoom_url: string
      teacher_notes: string
      student_name: string
      student_email: string
      student_phone: string
    }>
    const booking = bookings[0]
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' })
    }
    if (type === 'private_tutoring_booking' && requester.role !== 'admin' && booking.student_id !== requester.id) {
      return res.status(403).json({ error: 'Forbidden' })
    }

    const from = process.env.RESEND_FROM_EMAIL || 'قدرات المغربي <noreply@qudratmaghrabi.com>'
    const safeName = escapeHtml(booking.student_name || 'طالبنا العزيز')
    const safeEmail = escapeHtml(booking.student_email || requester.email || 'غير مسجّل')
    const safePhone = escapeHtml(booking.student_phone || 'غير مسجّل')
    const safeSlotLabel = escapeHtml(formatSlotDateArabic(booking.slot_date))
    const safeNotes = escapeHtml(booking.teacher_notes || '')
    const zoomUrl = (booking.zoom_url || '').trim()
    const validZoomUrl = zoomUrl && isSafeZoomUrl(zoomUrl) ? escapeHtml(zoomUrl) : ''
    const studentRecipient = (booking.student_email || requester.email || '').trim().toLowerCase()

    const sendOne = async (target: string, emailSubject: string, emailHtml: string) => {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [target], subject: emailSubject, html: emailHtml }),
      })
      const payload = await resp.json().catch(() => null) as ({ id?: string } & ResendError) | null
      return { ok: resp.ok, status: resp.status, payload }
    }

    if (type === 'private_tutoring_booking') {
      const teacherHtml = `
        <div dir="rtl" style="font-family:Arial,Tahoma,sans-serif;max-width:600px;margin:0 auto;background:#f3eff8;padding:24px">
          <div style="background:#fff;border-radius:22px;overflow:hidden;border:1px solid #e8e0f1">
            <div style="background:linear-gradient(135deg,#3d1070,#7428af,#d52f8c);padding:28px;text-align:center">
              <img src="${PLATFORM_URL}/home/brand/logo.png" width="110" alt="قدرات المغربي" style="background:#fff;padding:8px 16px;border-radius:14px;height:auto">
              <h1 style="color:#fff;font-size:24px;margin:18px 0 6px">حجز جديد لحصة فردية مجانية</h1>
              <p style="color:#ffe28a;margin:0;font-weight:700">${safeSlotLabel} · 7:00 – 8:00 مساءً بتوقيت السعودية</p>
            </div>
            <div style="padding:30px;color:#281a3d;line-height:1.9">
              <p style="margin:0 0 14px">مرحبًا أ. علي، حجز طالب جديد موعد الحصة المجانية الأولى لكورس التأسيس الفردي الخاص:</p>
              <div style="background:#fbf7ff;border:1px solid #eadff4;border-radius:14px;padding:16px 20px;margin-bottom:22px">
                <p style="margin:0 0 8px"><strong>اسم الطالب:</strong> ${safeName}</p>
                <p style="margin:0 0 8px"><strong>البريد الإلكتروني:</strong> ${safeEmail}</p>
                <p style="margin:0 0 8px"><strong>رقم الجوال:</strong> ${safePhone}</p>
                <p style="margin:0 0 8px"><strong>اليوم والتاريخ:</strong> ${safeSlotLabel}</p>
                <p style="margin:0"><strong>الوقت:</strong> من 7:00 إلى 8:00 مساءً بتوقيت السعودية</p>
              </div>
              <a href="${PLATFORM_URL}/admin/private-tutoring" style="display:block;padding:15px;text-align:center;background:#ffc337;color:#2d1643;border-radius:13px;text-decoration:none;font-weight:800">إدارة الحجز وإضافة رابط اللقاء</a>
            </div>
          </div>
        </div>`

      const studentHtml = `
        <div dir="rtl" style="font-family:Arial,Tahoma,sans-serif;max-width:600px;margin:0 auto;background:#f3eff8;padding:24px">
          <div style="background:#fff;border-radius:22px;overflow:hidden;border:1px solid #e8e0f1">
            <div style="background:linear-gradient(135deg,#3d1070,#7428af,#d52f8c);padding:30px;text-align:center">
              <img src="${PLATFORM_URL}/home/brand/logo.png" width="118" alt="قدرات المغربي" style="background:#fff;padding:10px 18px;border-radius:16px;height:auto">
              <h1 style="color:#fff;font-size:25px;margin:20px 0 6px">تم تأكيد حجز حصتك المجانية مع المعلم</h1>
              <p style="color:#eadff5;margin:0">كورس التأسيس الفردي الخاص — قدرات المغربي</p>
            </div>
            <div style="padding:32px;color:#281a3d;line-height:1.9">
              <p style="font-size:18px;font-weight:700;margin:0 0 12px">أهلًا ${safeName}،</p>
              <p style="color:#5c506b;margin:0 0 16px">تم تأكيد حجز موعد حصتك المجانية الأولى مع أ. علي مغربي بنجاح، وهذه تفاصيل موعدك ومتابعة دورتك:</p>
              <div style="background:#fbf7ff;border:1px solid #eadff4;border-radius:14px;padding:18px 20px;margin-bottom:20px">
                <p style="margin:0 0 8px"><strong>اليوم والتاريخ:</strong> ${safeSlotLabel}</p>
                <p style="margin:0 0 8px"><strong>الموعد:</strong> من 7:00 إلى 8:00 مساءً بتوقيت السعودية</p>
                <p style="margin:0"><strong>نوع الحصة:</strong> حصة فردية مجانية تمهيدية (1 إلى 1)</p>
              </div>
              <div style="background:#f7f5fa;border-right:4px solid #7b31b5;border-radius:10px;padding:14px 16px;color:#524663;font-size:14px;margin-bottom:24px">
                <strong>كيف تتابع دورتك الفردية ؟</strong><br/>
                • سيصلك رابط دخول الحصة المباشرة على هذا البريد الإلكتروني وسيظهر داخل صفحتك في المنصة والتطبيق قبل الموعد.<br/>
                • بعد الحصة المجانية الأولى، يمكنك تفعيل اشتراك كورس التأسيس الفردي الخاص (2500 ريال) مباشرة من حسابك ومتابعة جدولك الكامل مع المعلم.
              </div>
              <a href="${PLATFORM_URL}/private-tutoring" style="display:block;padding:15px;text-align:center;background:#ffc337;color:#2d1643;border-radius:13px;text-decoration:none;font-weight:800">عرض موعدي ومتابعة الكورس الفردي</a>
            </div>
          </div>
        </div>`

      const teacherPromise = sendOne(
        PRIVATE_TUTORING_TEACHER_EMAIL,
        `حجز حصة فردية مجانية — ${booking.student_name || 'طالب'} (${formatSlotDateArabic(booking.slot_date)})`,
        teacherHtml,
      )
      const studentPromise = isValidEmail(studentRecipient)
        ? sendOne(
            studentRecipient,
            `تم تأكيد حجز حصتك المجانية مع أ. علي مغربي (${formatSlotDateArabic(booking.slot_date)})`,
            studentHtml,
          )
        : Promise.resolve({ ok: true, status: 200, payload: null })

      const [teacherRes, studentRes] = await Promise.all([teacherPromise, studentPromise])
      if (!teacherRes.ok && !studentRes.ok) {
        const failure = providerErrorResponse(teacherRes.payload || studentRes.payload)
        return res.status(failure.status).json(failure.body)
      }
      return res.status(200).json({
        success: true,
        teacherSent: teacherRes.ok,
        studentSent: studentRes.ok,
      })
    }

    // type === 'private_tutoring_update' -> إرسال تحديث ومتابعة للطالب على إيميله
    if (!isValidEmail(studentRecipient)) {
      return res.status(400).json({ error: 'Student email missing' })
    }
    const statusLabel = booking.status === 'completed'
      ? 'اكتملت الحصة المجانية بنجاح'
      : booking.status === 'cancelled'
        ? 'تم إلغاء الموعد السابق — يمكنك حجز موعد آخر متاح'
        : 'تحديث تفاصيل موعد الحصة المجانية'
    const updateHtml = `
      <div dir="rtl" style="font-family:Arial,Tahoma,sans-serif;max-width:600px;margin:0 auto;background:#f3eff8;padding:24px">
        <div style="background:#fff;border-radius:22px;overflow:hidden;border:1px solid #e8e0f1">
          <div style="background:linear-gradient(135deg,#3d1070,#7428af,#d52f8c);padding:28px;text-align:center">
            <img src="${PLATFORM_URL}/home/brand/logo.png" width="110" alt="قدرات المغربي" style="background:#fff;padding:8px 16px;border-radius:14px;height:auto">
            <h1 style="color:#fff;font-size:24px;margin:18px 0 6px">${escapeHtml(statusLabel)}</h1>
            <p style="color:#eadff5;margin:0">كورس التأسيس الفردي الخاص مع أ. علي مغربي</p>
          </div>
          <div style="padding:30px;color:#281a3d;line-height:1.9">
            <p style="font-size:18px;font-weight:700;margin:0 0 12px">أهلًا ${safeName}،</p>
            <div style="background:#fbf7ff;border:1px solid #eadff4;border-radius:14px;padding:16px 20px;margin-bottom:18px">
              <p style="margin:0 0 8px"><strong>الموعد:</strong> ${safeSlotLabel} · 7:00 – 8:00 مساءً بتوقيت السعودية</p>
              ${validZoomUrl ? `<p style="margin:0 0 8px"><strong>رابط حضور اللقاء:</strong> <a href="${validZoomUrl}" style="color:#6e2ca6;font-weight:700">اضغط هنا للدخول للقاء</a></p>` : ''}
              ${safeNotes ? `<p style="margin:0"><strong>ملاحظة المعلم:</strong> ${safeNotes}</p>` : ''}
            </div>
            ${validZoomUrl ? `<a href="${validZoomUrl}" style="display:block;margin-bottom:12px;padding:15px;text-align:center;background:#6e2ca6;color:#fff;border-radius:13px;text-decoration:none;font-weight:800">الدخول إلى الحصة المباشرة</a>` : ''}
            <a href="${PLATFORM_URL}/private-tutoring" style="display:block;padding:15px;text-align:center;background:#ffc337;color:#2d1643;border-radius:13px;text-decoration:none;font-weight:800">متابعة الكورس الفردي في حسابك</a>
          </div>
        </div>
      </div>`

    const updateRes = await sendOne(
      studentRecipient,
      `${statusLabel} — كورس التأسيس الفردي الخاص`,
      updateHtml,
    )
    if (!updateRes.ok) {
      const failure = providerErrorResponse(updateRes.payload)
      return res.status(failure.status).json(failure.body)
    }
    return res.status(200).json({ success: true, id: updateRes.payload?.id })
  }

  if (!to) {
    return res.status(400).json({ error: 'Missing required fields' })
  }

  const recipient = to.trim().toLowerCase()
  if (!isValidEmail(recipient)) {
    return res.status(400).json({ error: 'Invalid recipient' })
  }

  const ADMIN_ONLY_TYPES = ['team_invite', 'admin_broadcast', 'enrollment', 'payment_failed', 'new_lesson']
  if (ADMIN_ONLY_TYPES.includes(type) && requester.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' })
  }
  if (type === 'quiz_passed' && requester.role !== 'admin' && recipient !== requester.email) {
    return res.status(403).json({ error: 'Forbidden' })
  }
  if (requester.role === 'admin' && type !== 'team_invite' && recipient !== requester.email) {
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
    const apiKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
    const query = new URLSearchParams({ email: `eq.${recipient}`, select: 'id', limit: '1' })
    const response = await fetch(`${url}/rest/v1/profiles?${query}`, {
      headers: { Authorization: String(req.headers?.authorization), apikey: String(apiKey) },
    }).catch(() => null)
    const rows = response?.ok ? await response.json().catch(() => []) : []
    if (!Array.isArray(rows) || !rows.length) return res.status(403).json({ error: 'Forbidden' })
  }

  // كل قيمة قادمة من العميل تُهرَّب قبل حقنها في HTML.
  const safeText = (value: unknown) => escapeHtml((value ?? '').toString().trim())
  const safe = {
    studentName: safeText(data?.studentName),
    courseName: safeText(data?.courseName),
    lessonName: safeText(data?.lessonName),
    quizTitle: safeText(data?.quizTitle),
    score: safeText(data?.score),
    totalMarks: safeText(data?.totalMarks),
    title: safeText(data?.title),
    body: safeText(data?.body),
    courseId: encodeURIComponent((data?.courseId ?? '').toString().trim()),
  }

  let subject = ''
  let html = ''

  const baseStyle = `
    font-family: Arial, sans-serif;
    max-width: 600px;
    margin: 0 auto;
    background: #f9f9f9;
    padding: 30px;
    border-radius: 12px;
  `
  const header = `
    <div style="text-align:center;margin-bottom:24px;">
      <h1 style="color:#1B1B5E;font-size:26px;margin:0;">قدرات المغربي</h1>
      <p style="color:#E91E8C;font-size:14px;margin:4px 0 0;">منصتك للتفوق في القدرات</p>
    </div>
  `
  const footer = `<p style="color:#aaa;font-size:12px;text-align:center;margin-top:20px;">منصة قدرات المغربي | qudratmaghrabi.com</p>`

  if (type === 'team_invite') {
    const memberName = data?.memberName?.trim() || ''
    const inviteLink = data?.inviteLink?.trim() || ''
    const roleLabel = data?.roleLabel?.trim() || ''
    if (!memberName || !inviteLink || !roleLabel || !isTrustedInviteLink(inviteLink)) {
      return res.status(400).json({ error: 'Invalid team invitation data' })
    }

    subject = 'دعوة للانضمام إلى فريق قدرات المغربي'
    html = buildTeamInviteEmail(memberName, roleLabel, inviteLink)
  } else if (type === 'enrollment') {
    subject = 'تم تفعيل اشتراكك بنجاح 🎉 — قدرات المغربي'
    html = `
      <div dir="rtl" style="${baseStyle}">
        ${header}
        <div style="background:white;padding:28px;border-radius:10px;border-right:4px solid #E91E8C;">
          <h2 style="color:#1B1B5E;">مبروك! تم تفعيل اشتراكك 🎉</h2>
          <p style="color:#444;line-height:1.8;">
            أهلاً <strong>${safe.studentName || 'طالبنا العزيز'}</strong>،<br/>
            تم تفعيل اشتراكك في كورس <strong>${safe.courseName}</strong> بنجاح.
            يمكنك الآن الدخول للمنصة والبدء في الدراسة فوراً.
          </p>
          <div style="text-align:center;margin:28px 0;">
            <a href="${PLATFORM_URL}/dashboard"
               style="background:linear-gradient(135deg,#FF8008,#E91E8C);color:white;padding:14px 40px;border-radius:25px;text-decoration:none;font-weight:bold;font-size:16px;">
              ابدأ الدراسة الآن ←
            </a>
          </div>
          <p style="color:#888;font-size:13px;text-align:center;">نتمنى لك رحلة تعليمية موفقة ⭐</p>
        </div>
        ${footer}
      </div>`

  } else if (type === 'payment_failed') {
    subject = 'لم تتم عملية الدفع — قدرات المغربي'
    html = `
      <div dir="rtl" style="${baseStyle}">
        ${header}
        <div style="background:white;padding:28px;border-radius:10px;border-right:4px solid #FF8008;">
          <h2 style="color:#1B1B5E;">لم تتم عملية الدفع ⚠️</h2>
          <p style="color:#444;line-height:1.8;">
            أهلاً <strong>${safe.studentName || 'طالبنا العزيز'}</strong>،<br/>
            للأسف لم تتم عملية الدفع لكورس <strong>${safe.courseName}</strong>.
            يمكنك المحاولة مجدداً من خلال الرابط أدناه.
          </p>
          <div style="text-align:center;margin:28px 0;">
            <a href="${PLATFORM_URL}/courses"
               style="background:linear-gradient(135deg,#3D1070,#E91E8C);color:white;padding:14px 40px;border-radius:25px;text-decoration:none;font-weight:bold;font-size:16px;">
              حاول مجدداً ←
            </a>
          </div>
        </div>
        ${footer}
      </div>`

  } else if (type === 'new_lesson') {
    subject = `درس جديد متاح الآن — ${(data?.courseName || '').toString().trim() || 'قدرات المغربي'}`
    html = `
      <div dir="rtl" style="${baseStyle}">
        ${header}
        <div style="background:white;padding:28px;border-radius:10px;border-right:4px solid #3D1070;">
          <h2 style="color:#1B1B5E;">درس جديد متاح الآن 📚</h2>
          <p style="color:#444;line-height:1.8;">
            أهلاً <strong>${safe.studentName || 'طالبنا العزيز'}</strong>،<br/>
            تم إضافة درس جديد <strong>${safe.lessonName}</strong> في كورس <strong>${safe.courseName}</strong>.
          </p>
          <div style="text-align:center;margin:28px 0;">
            <a href="${PLATFORM_URL}/dashboard"
               style="background:linear-gradient(135deg,#FF8008,#E91E8C);color:white;padding:14px 40px;border-radius:25px;text-decoration:none;font-weight:bold;font-size:16px;">
              شاهد الدرس الآن ←
            </a>
          </div>
        </div>
        ${footer}
      </div>`
  } else if (type === 'quiz_passed') {
    subject = `أحسنت! اجتزت اختبار "${safe.quizTitle}" 🎉 — قدرات المغربي`
    html = `
      <div dir="rtl" style="${baseStyle}">
        ${header}
        <div style="background:white;padding:28px;border-radius:10px;border-right:4px solid #22c55e;">
          <h2 style="color:#1B1B5E;">أحسنت! لقد اجتزت الاختبار 🏆</h2>
          <p style="color:#444;line-height:1.8;">
            أهلاً <strong>${safe.studentName || 'طالبنا العزيز'}</strong>،<br/>
            لقد اجتزت اختبار <strong>${safe.quizTitle}</strong> بدرجة <strong>${safe.score} / ${safe.totalMarks}</strong>.
            يمكنك الآن الانتقال للدرس التالي.
          </p>
          <div style="text-align:center;margin:28px 0;">
            <a href="${PLATFORM_URL}/learn/${safe.courseId}"
               style="background:linear-gradient(135deg,#FF8008,#E91E8C);color:white;padding:14px 40px;border-radius:25px;text-decoration:none;font-weight:bold;font-size:16px;">
              تابع التعلم الآن ←
            </a>
          </div>
          <p style="color:#888;font-size:13px;text-align:center;">استمر في التفوق ⭐</p>
        </div>
        ${footer}
      </div>`

  } else if (type === 'admin_broadcast') {
    subject = (data?.title || '').toString().trim() || 'إشعار جديد — قدرات المغربي'
    html = `
      <div dir="rtl" style="${baseStyle}">
        ${header}
        <div style="background:white;padding:28px;border-radius:10px;border-right:4px solid #3D1070;">
          <h2 style="color:#1B1B5E;">${safe.title}</h2>
          <p style="color:#444;line-height:1.8;white-space:pre-wrap;">
            أهلاً <strong>${safe.studentName || 'طالبنا العزيز'}</strong>،<br/>
            ${safe.body}
          </p>
          <div style="text-align:center;margin:28px 0;">
            <a href="${PLATFORM_URL}/dashboard"
               style="background:linear-gradient(135deg,#FF8008,#E91E8C);color:white;padding:14px 40px;border-radius:25px;text-decoration:none;font-weight:bold;font-size:16px;">
              الذهاب للمنصة ←
            </a>
          </div>
        </div>
        ${footer}
      </div>`

  } else {
    return res.status(400).json({ error: 'Unknown email type' })
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || 'قدرات المغربي <noreply@qudratmaghrabi.com>',
        to: [recipient],
        subject,
        html,
      }),
    })

    const result = await response.json().catch(() => null) as ({ id?: string } & ResendError) | null
    if (!response.ok) {
      console.error('Resend rejected email', {
        status: response.status,
        name: result?.name,
        message: result?.message,
        type,
      })
      const failure = providerErrorResponse(result)
      return res.status(failure.status).json(failure.body)
    }

    return res.status(200).json({ success: true, id: result?.id })
  } catch (error) {
    console.error('Email request failed', { error, type })
    return res.status(502).json({
      code: 'EMAIL_PROVIDER_UNREACHABLE',
      error: 'تعذّر الاتصال بخدمة البريد. حاول مرة أخرى بعد قليل.',
    })
  }
}
