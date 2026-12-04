import { createClient } from 'npm:@supabase/supabase-js@2.106.2'

const ALLOWED_ROLES = new Set([
  'teacher',
  'verbal_teacher',
  'content_manager',
  'student_manager',
  'quiz_manager',
])
const REDIRECT_TO = 'https://www.qudratmaghrabi.com/reset-password'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    if (!authHeader.startsWith('Bearer ')) {
      return json({ error: 'انتهت الجلسة، سجّل الدخول من جديد' }, 401)
    }

    const body = await req.json()
    const email = String(body?.email ?? '').trim().toLowerCase()
    const fullName = String(body?.full_name ?? '').trim()
    const requestedRole = String(body?.role ?? '').trim()
    const isVerbal = requestedRole === 'verbal_teacher'
    const role = isVerbal ? 'teacher' : requestedRole
    const phone = String(body?.phone ?? '').replace(/[\s()-]/g, '')

    if (!email || !fullName || !role) {
      return json({ error: 'البريد الإلكتروني والاسم والدور مطلوبون' }, 400)
    }
    if (!isEmail(email)) {
      return json({ error: 'البريد الإلكتروني غير صالح' }, 400)
    }
    if (!ALLOWED_ROLES.has(requestedRole)) {
      return json({ error: 'دور غير صالح' }, 400)
    }
    if (isVerbal && !/^\+[1-9][0-9]{7,14}$/.test(phone)) {
      return json({ error: 'أدخل رقم الجوال بالصيغة الدولية' }, 400)
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !serviceRoleKey) {
      console.error('Missing required Supabase environment variables')
      return json({ error: 'إعدادات الخدمة غير مكتملة' }, 500)
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    })

    const token = authHeader.slice('Bearer '.length)
    const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token)
    if (userError || !user) {
      return json({ error: 'انتهت الجلسة، سجّل الدخول من جديد' }, 401)
    }

    const { data: callerProfile, error: callerProfileError } = await supabaseAdmin
      .from('profiles')
      .select('role, is_active')
      .eq('id', user.id)
      .single()

    if (callerProfileError) {
      console.error('Could not load caller profile', callerProfileError)
      return json({ error: 'تعذّر التحقق من صلاحيات الحساب' }, 500)
    }
    if (callerProfile.role !== 'admin' || !callerProfile.is_active) {
      return json({ error: 'غير مصرح لك بإضافة أعضاء فريق' }, 403)
    }

    if (isVerbal) {
      // Only the teacher receives a link to the verbal account.
      const { data: invitation, error: inviteError } = await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName, phone },
        redirectTo: REDIRECT_TO,
      })
      if (inviteError || !invitation.user) {
        return json({ error: 'تعذّر إرسال الدعوة. استخدم بريدًا جديدًا لمدرّس اللفظي.' }, 400)
      }
      const { error: profileError } = await supabaseAdmin.from('profiles').upsert({
        id: invitation.user.id, full_name: fullName, email, role: 'teacher', staff_subject: 'verbal',
      }, { onConflict: 'id' })
      if (profileError) return json({ error: 'أُرسلت الدعوة لكن تعذّر تعيين صلاحية اللفظي.' }, 500)
      return json({ success: true, invitation_sent: true })
    }

    let memberId: string | null = null
    let inviteLink: string | null = null
    let existing = false

    const { data: invited, error: inviteError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'invite',
      email,
      options: {
        data: { role, full_name: fullName },
        redirectTo: REDIRECT_TO,
      },
    })

    if (!inviteError && invited.user && invited.properties?.action_link) {
      memberId = invited.user.id
      inviteLink = invited.properties.action_link
    } else {
      // Reissue a link only for an existing quantitative staff member.
      const { data: existingProfile, error: profileLookupError } = await supabaseAdmin
        .from('profiles').select('id, role, staff_subject').ilike('email', email).maybeSingle()
      if (profileLookupError || !existingProfile || existingProfile.staff_subject
        || !ALLOWED_ROLES.has(existingProfile.role)) {
        return json({ error: 'تعذّر إنشاء الدعوة لهذا البريد. استخدم بريدًا جديدًا لمدرّس اللفظي.' }, 400)
      }
      const { data: recovered, error: recoveryError } = await supabaseAdmin.auth.admin.generateLink({
        type: 'recovery',
        email,
        options: { redirectTo: REDIRECT_TO },
      })

      if (recoveryError || !recovered.user || recovered.user.id !== existingProfile.id || !recovered.properties?.action_link) {
        console.error('Could not generate team invite link', { inviteError, recoveryError })
        return json({ error: 'تعذّر إنشاء رابط الدعوة. حاول مرة أخرى.' }, 400)
      }

      existing = true
      memberId = recovered.user.id
      inviteLink = recovered.properties.action_link
    }

    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .upsert({
        id: memberId,
        email,
        full_name: fullName,
        role,
        staff_subject: null,
      }, { onConflict: 'id' })

    if (profileError) {
      console.error('Could not save invited team profile', profileError)
      return json({ error: 'تم إنشاء الحساب لكن تعذّر حفظ دوره. حاول مرة أخرى.' }, 500)
    }

    return json({
      success: true,
      existing,
      invite_link: inviteLink,
    })
  } catch (error) {
    console.error('Unexpected invite-team-member error', error)
    return json({ error: 'حدث خطأ غير متوقع. حاول مرة أخرى.' }, 500)
  }
})
