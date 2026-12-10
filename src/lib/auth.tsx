import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile } from './types'

interface AuthState { session: Session | null; profile: Profile | null; profileError: string; loading: boolean; refresh: () => Promise<void> }
const Ctx = createContext<AuthState>({ session: null, profile: null, profileError: '', loading: true, refresh: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [profileError, setProfileError] = useState('')

  async function loadProfile(s: Session | null) {
    if (!s) { setProfile(null); setLoading(false); return }
    let { data, error } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle()
    if (!error && !data) {
      // Account made before the database was set up: ask the database to create the profile.
      const fix = await supabase.rpc('ensure_profile')
      if (fix.error) error = fix.error
      else ({ data, error } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle())
    }
    setProfile(data as Profile | null)
    setProfileError(error ? error.message : data ? '' : 'No profile was found for this account.')
    setLoading(false)
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); loadProfile(data.session) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      // Defer so we don't call Supabase inside the auth callback.
      setTimeout(() => loadProfile(s), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  return <Ctx.Provider value={{ session, profile, profileError, loading, refresh: () => loadProfile(session) }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
