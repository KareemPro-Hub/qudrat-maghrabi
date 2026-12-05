import { createClient } from 'npm:@supabase/supabase-js@2.106.2'
import { createVerbalTeacherHandler } from './handler.ts'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
})

Deno.serve(createVerbalTeacherHandler({
  async canCreateTeacher(token) {
    const { data, error } = await admin.auth.getUser(token)
    if (error || !data.user) return 'unauthorized'
    const { data: profile, error: profileError } = await admin.from('profiles').select('role, is_active')
      .eq('id', data.user.id).maybeSingle()
    if (profileError) throw new Error('Profile lookup failed')
    return profile?.role === 'admin' && profile.is_active ? 'admin' : 'forbidden'
  },
  async createTeacher({ email, fullName, phone, password }) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone },
      app_metadata: { qudrat_provisioned_role: 'verbal_teacher' },
    })
    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') return 'duplicate'
    if (error?.code === 'weak_password') return 'weak_password'
    if (error || !data.user) return 'failed'
    const { data: profile, error: profileError } = await admin.from('profiles').select('role, staff_subject, is_active')
      .eq('id', data.user.id).maybeSingle()
    return !profileError && profile?.role === 'teacher' && profile.staff_subject === 'verbal' && profile.is_active
      ? 'created'
      : 'failed'
  },
}))
