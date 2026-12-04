import { useEffect, useState } from 'react'
import { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { Profile } from '../types'

export function useAuth() {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let disposed = false
    let revision = 0
    let currentId: string | undefined

    function updateSession(nextUser: User | null) {
      const request = ++revision
      setUser(nextUser)
      if (nextUser?.id !== currentId) {
        currentId = nextUser?.id
        setProfile(null)
        setLoading(Boolean(nextUser))
      }
      if (!nextUser) { setLoading(false); return }

      void supabase.from('profiles')
        .select('id, full_name, email, role, phone, avatar_url, created_at, staff_subject, is_active')
        .eq('id', nextUser.id).maybeSingle()
        .then(({ data }) => {
          if (disposed || request !== revision) return
          setProfile(data as Profile | null)
          setLoading(false)
        })
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      updateSession(session?.user ?? null)
    })
    return () => { disposed = true; subscription.unsubscribe() }
  }, [])

  async function signOut() {
    await supabase.auth.signOut()
  }

  return { user, profile, loading, signOut }
}
