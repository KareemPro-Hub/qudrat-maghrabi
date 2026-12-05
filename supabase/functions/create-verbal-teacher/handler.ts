type Account = { email: string; fullName: string; phone: string; password: string }
export type CreateVerbalTeacherDependencies = {
  canCreateTeacher: (token: string) => Promise<'admin' | 'unauthorized' | 'forbidden'>
  createTeacher: (account: Account) => Promise<'created' | 'duplicate' | 'weak_password' | 'failed'>
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

export function createVerbalTeacherHandler(dependencies: CreateVerbalTeacherDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

    const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1]
    if (!token) return json({ error: 'انتهت الجلسة، سجّل الدخول من جديد' }, 401)

    try {
      const caller = await dependencies.canCreateTeacher(token)
      if (caller === 'unauthorized') return json({ error: 'انتهت الجلسة، سجّل الدخول من جديد' }, 401)
      if (caller !== 'admin') return json({ error: 'إنشاء حساب مدرّس اللفظي متاح لمدير المنصة فقط.' }, 403)

      const input = await request.json().catch(() => null)
      const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : ''
      const fullName = typeof input?.full_name === 'string' ? input.full_name.trim() : ''
      const phone = typeof input?.phone === 'string' ? input.phone.replace(/[\s()-]/g, '') : ''
      const password = typeof input?.password === 'string' ? input.password : ''

      if (!fullName || fullName.length > 160 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json({ error: 'أدخل الاسم والبريد الإلكتروني الصحيح.' }, 400)
      }
      if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
        return json({ error: 'أدخل رقم الجوال بالصيغة الدولية.' }, 400)
      }
      if (password.length < 8 || password.length > 128) {
        return json({ error: 'كلمة المرور يجب أن تكون بين 8 و128 حرفًا.' }, 400)
      }

      const result = await dependencies.createTeacher({ email, fullName, phone, password })
      if (result === 'duplicate') return json({ error: 'البريد الإلكتروني مسجّل بالفعل.' }, 409)
      if (result === 'weak_password') return json({ error: 'اختر كلمة مرور أقوى.' }, 400)
      if (result !== 'created') return json({ error: 'تعذّر إنشاء حساب مدرّس اللفظي. حاول مرة أخرى.' }, 502)
      return json({ success: true }, 201)
    } catch {
      return json({ error: 'تعذّر إنشاء حساب مدرّس اللفظي. حاول مرة أخرى.' }, 500)
    }
  }
}
