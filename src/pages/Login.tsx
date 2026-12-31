import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

const UNREACHABLE = "Can't reach the sign-in server. The Supabase project may be paused: open it in the Supabase dashboard and choose Restore, then try again."

// Supabase calls can hang with no answer when the project is paused, so give up after 15 seconds and say why.
async function withTimeout<T extends { error: { message: string } | null }>(p: Promise<T>): Promise<{ error: { message: string } | null; data?: T extends { data: infer D } ? D : never }> {
  try {
    return await Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 15000))]) as never
  } catch {
    return { error: { message: UNREACHABLE } }
  }
}
const friendly = (m: string) => /failed to fetch|network|load failed/i.test(m) ? UNREACHABLE : m

export default function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true)
    const f = new FormData(e.currentTarget)
    const email = String(f.get('email')).trim(), password = String(f.get('password'))
    if (mode === 'in') {
      const { error } = await withTimeout(supabase.auth.signInWithPassword({ email, password }))
      if (error) setErr(friendly(error.message))
    } else {
      const { data, error } = await withTimeout(supabase.auth.signUp({
        email, password, options: { data: { full_name: String(f.get('name')).trim() }, emailRedirectTo: window.location.origin },
      }))
      if (error) setErr(friendly(error.message))
      else if (!data?.session) setMsg('Check your email for a link to confirm your account, then sign in.')
    }
    setBusy(false)
  }

  async function reset() {
    const email = (document.getElementById('l-email') as HTMLInputElement).value.trim()
    setErr(''); setMsg('')
    if (!email) return setErr('Type your email above first, then choose Forgot password.')
    setBusy(true); setMsg('Sending a reset link…')
    const { error } = await withTimeout(supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/reset' }))
    setBusy(false)
    if (error) { setMsg(''); setErr(friendly(error.message)) } else setMsg('If that email has an account, a reset link is on its way. Check your spam folder too.')
  }

  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <div className="mark" style={{ marginBottom: 18, color: 'var(--ink)' }}><b>B</b><div>Brand OS<small style={{ color: 'var(--gold)' }}>by Best Websites</small></div></div>
        <h2 style={{ marginBottom: 16 }}>{mode === 'in' ? 'Sign in' : 'Create your account'}</h2>
        {mode === 'up' && <div className="field"><label htmlFor="l-name">Your name</label><input type="text" id="l-name" name="name" autoComplete="name" required /></div>}
        <div className="field"><label htmlFor="l-email">Email</label><input type="email" id="l-email" name="email" autoComplete="email" required /></div>
        <div className="field"><label htmlFor="l-pw">Password</label><input type="password" id="l-pw" name="password" minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required /></div>
        {err && <p className="err" role="alert" style={{ marginBottom: 10 }}>{err}</p>}
        {msg && <p className="sm" role="status" style={{ marginBottom: 10 }}>{msg}</p>}
        <button className="btn pri" style={{ width: '100%' }} disabled={busy}>{busy ? 'One moment…' : mode === 'in' ? 'Sign in' : 'Create account'}</button>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
          <button type="button" className="linkbtn" style={{ color: 'var(--gold)' }} onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setErr(''); setMsg('') }}>
            {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}</button>
          {mode === 'in' && <button type="button" className="linkbtn" style={{ color: 'var(--muted)' }} onClick={reset} disabled={busy}>Forgot password</button>}
        </div>
        <p className="legal"><a href="/about">About Brand OS</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></p>
      </form>
    </div>
  )
}

export function ResetPassword() {
  const [msg, setMsg] = useState(''), [err, setErr] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password: String(new FormData(e.currentTarget).get('pw')) })
    if (error) setErr(error.message); else { setMsg('Password updated.'); setTimeout(() => window.location.assign('/'), 1200) }
  }
  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <h2 style={{ marginBottom: 16 }}>Choose a new password</h2>
        <div className="field"><label htmlFor="r-pw">New password</label><input type="password" id="r-pw" name="pw" minLength={8} autoComplete="new-password" required /></div>
        {err && <p className="err">{err}</p>}{msg && <p className="sm">{msg}</p>}
        <button className="btn pri">Save password</button>
      </form>
    </div>
  )
}
