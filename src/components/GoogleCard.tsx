import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { ApiError, google } from '../lib/api'
import { matchProperty, matchSite, siteLabel, type GoogleOptions } from '../lib/google'
import { useToast } from '../lib/toast'
import type { Client } from '../lib/types'

interface Status { ready: boolean; email: string; connected?: boolean }
const BACK = 'bos-google-back'
const APIS = 'https://console.cloud.google.com/flows/enableapi?apiid=analyticsdata.googleapis.com,analyticsadmin.googleapis.com,searchconsole.googleapis.com'

/** Staff card on a client's page: connect Google once, then choose which Analytics and Search Console are theirs. */
export default function GoogleCard({ client, onSaved }: { client: Client; onSaved: () => void }) {
  const toast = useToast()
  const [st, setSt] = useState<Status | null>(null)
  const [opts, setOpts] = useState<GoogleOptions | null>(null)
  const [err, setErr] = useState('')
  const [reconnect, setReconnect] = useState(false)
  const [busy, setBusy] = useState(false)
  const [ga, setGa] = useState(client.ga_property_id ?? '')
  const [gsc, setGsc] = useState(client.gsc_site ?? '')

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const s = await google<Status>('status')
        if (!live) return
        setSt(s)
        if (!s.connected) return
        const o = await google<GoogleOptions>('options')
        if (!live) return
        setOpts(o)
        // Suggest the obvious match. Nothing is saved until they press Save.
        setGa(v => v || matchProperty(client, o.properties))
        setGsc(v => v || matchSite(client.website, o.sites))
      } catch (e) { if (live) { setErr((e as Error).message); setReconnect(e instanceof ApiError && e.code === 'reconnect') } }
    })()
    return () => { live = false }
  }, [client.id])

  async function connect() {
    setBusy(true); setErr('')
    try {
      const { url } = await google<{ url: string }>('start')
      try { sessionStorage.setItem(BACK, `/clients/${client.id}`) } catch { /* they land on Clients instead */ }
      window.location.assign(url)
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  async function disconnect() {
    if (!window.confirm('Disconnect Google for every client? Reports you already sent stay as they are.')) return
    setBusy(true); setErr('')
    try { setSt(await google<Status>('disconnect')); setOpts(null); setReconnect(false); toast('Google disconnected.') } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }
  async function save() {
    setBusy(true); setErr('')
    const { error } = await supabase.from('clients').update({ ga_property_id: ga, gsc_site: gsc }).eq('id', client.id)
    setBusy(false)
    if (error) return setErr(/column/.test(error.message) ? 'The database isn’t ready for Google yet. Run 20261230000000_google.sql in the Supabase SQL Editor.' : error.message)
    toast(`Saved. You can now pull ${client.name}’s numbers in Reports.`); onSaved()
  }

  const dirty = ga !== (client.ga_property_id ?? '') || gsc !== (client.gsc_site ?? '')
  return (
    <section className="card" id="google">
      <h2 style={{ marginBottom: 2 }}>Google numbers</h2>
      <p className="muted sm" style={{ marginBottom: 12 }}>Fills in their monthly Google report from Analytics and Search Console.</p>
      {err && <p className="err" role="alert" style={{ marginBottom: 12 }}>{err}</p>}
      {!st && !err && <p className="muted">Checking…</p>}
      {st && !st.ready && <SetupSteps />}
      {(reconnect || (st?.ready && !st.connected)) && (
        <div>
          <p style={{ marginBottom: 12 }}>Sign in once with the Google account that can open your clients’ Analytics and Search Console. It covers every client, and can only read, never change anything. <a href="/privacy#google" target="_blank" rel="noreferrer">What we read and keep</a></p>
          <button className="btn gold" disabled={busy} onClick={connect}>{busy ? 'Opening Google…' : 'Connect Google'}</button>
        </div>
      )}
      {st?.connected && !reconnect && (
        <>
          <p className="sm row" style={{ marginBottom: 12, gap: 8 }}><span className="pill ok">Connected</span>{st.email}
            <button className="linkbtn" style={{ color: 'var(--gold)' }} disabled={busy} onClick={disconnect}>Disconnect</button></p>
          {!opts && !err && <p className="muted sm">Looking up what this account can open…</p>}
          {opts?.problems.map(p => <p key={p} className="err" role="alert" style={{ marginBottom: 10 }}>{p}</p>)}
          {opts && (
            <>
              <div className="field"><label htmlFor="g-ga">Google Analytics</label>
                <select id="g-ga" value={ga} onChange={e => setGa(e.target.value)}>
                  <option value="">Not chosen</option>
                  {ga && !opts.properties.some(p => p.id === ga) && <option value={ga}>Property {ga}</option>}
                  {opts.properties.map(p => <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}
                </select></div>
              <div className="field"><label htmlFor="g-sc">Search Console</label>
                <select id="g-sc" value={gsc} onChange={e => setGsc(e.target.value)}>
                  <option value="">Not chosen</option>
                  {gsc && !opts.sites.includes(gsc) && <option value={gsc}>{siteLabel(gsc)}</option>}
                  {opts.sites.map(s => <option key={s} value={s}>{siteLabel(s)}</option>)}
                </select></div>
              <div className="row"><button className="btn pri" disabled={!dirty || busy} onClick={save}>Save</button>
                {!dirty && (ga || gsc) && <Link className="btn" to={`/reports?client=${client.id}`}>Go to their report</Link>}
                <span className="muted sm">{dirty ? 'Check these are the right ones, then save.' : ''}</span></div>
            </>
          )}
        </>
      )}
    </section>
  )
}

function SetupSteps() {
  const site = window.location.origin
  const back = `${site}/google-connected`
  return (
    <div className="gsetup">
      <p><b>One-time setup, about 10 minutes.</b> After this, every client works from one Google sign-in.</p>
      <ol>
        <li>Open <a href={APIS} target="_blank" rel="noreferrer">this Google Cloud page</a>, signed in with the Google account that sees your clients’ Analytics. Create a project called <b>Brand OS</b> if it asks, and turn on the three APIs.</li>
        <li>Open <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noreferrer">Google Auth Platform</a> and press <b>Get started</b>. App name <b>Brand OS</b>, your email, and choose <b>External</b>.</li>
        <li>Under <b>Branding</b>, choose a support email. In <b>App domain</b>, fill in:
          <code className="copybox">{`Home page: ${site}/about\nPrivacy policy: ${site}/privacy\nTerms of service: ${site}/terms`}</code>
          Under <b>Authorized domains</b>, add <b>{window.location.hostname}</b>. Add your email under <b>Developer contact information</b>, then <b>Save</b>. Leave the logo empty.</li>
        <li>Under <b>Audience</b>, press <b>Publish app</b>. If you skip this, Google signs you out every 7 days.</li>
        <li>Under <b>Clients</b>, press <b>Create client</b> and choose <b>Web application</b>. Under <b>Authorized redirect URIs</b>, add exactly:<code className="copybox">{back}</code></li>
        <li>Google shows a <b>Client ID</b> and a <b>Client secret</b>. Keep that window open, because it shows the secret only once. In Cloudflare, open the <b>raptorstorm</b> project, then <b>Settings &gt; Variables and Secrets</b>, and add them as <code>GOOGLE_CLIENT_ID</code> (Text) and <code>GOOGLE_CLIENT_SECRET</code> (Secret).</li>
        <li>In <b>Deployments</b>, retry the latest one. Then refresh this page and press <b>Connect Google</b>.</li>
      </ol>
      <p className="muted sm">Google will warn that it hasn’t verified the app. That’s expected, because the app is your own: choose <b>Advanced</b>, then <b>Go to Brand OS</b>, and tick both boxes. Never paste the secret into a chat or email.</p>
    </div>
  )
}

/** Where Google sends the browser back to after sign-in. */
export function GoogleConnected() {
  const nav = useNavigate(), toast = useToast()
  const [err, setErr] = useState('')
  useEffect(() => {
    const q = new URLSearchParams(window.location.search), code = q.get('code'), state = q.get('state')
    // Take the one-time code out of the address bar and history straight away.
    window.history.replaceState(window.history.state, '', window.location.pathname)
    let back = '/clients'
    try { const b = sessionStorage.getItem(BACK); if (b && /^\/clients\/[0-9a-f-]{36}$/i.test(b)) back = b } catch { /* default */ }
    // React can run this twice in development. The code only works once, so both runs share one request.
    if (code) pending ??= google<Status>('finish', { code, state })
    if (!pending) return setErr(q.get('error') === 'access_denied' ? 'You didn’t finish signing in to Google, so nothing was connected.' : 'Google didn’t send a sign-in back.')
    pending.then(s => { toast(`Google connected${s.email ? ` as ${s.email}` : ''}.`); nav(back, { replace: true }) }, e => setErr((e as Error).message)).finally(() => { pending = null })
  }, [])
  return (
    <div className="card" style={{ maxWidth: 520 }}>
      <h1 style={{ fontSize: 28, marginBottom: 10 }}>{err ? 'Google isn’t connected' : 'Connecting Google…'}</h1>
      {err ? <><p className="err" role="alert" style={{ marginBottom: 14 }}>{err}</p><Link className="btn" to="/clients">Back to Clients</Link></> : <p className="muted">One moment.</p>}
    </div>
  )
}
let pending: Promise<Status> | null = null
