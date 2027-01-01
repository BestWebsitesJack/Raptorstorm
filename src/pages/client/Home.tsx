import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useClientCtx } from './context'
import { useAuth } from '../../lib/auth'
import { CHANNELS, monthName, score, shortDate } from '../../lib/brand'
import { channelStatus } from '../../lib/clientData'
import { SiteShot, siteDomain } from '../../components/SiteShot'
import Trending from '../../components/Trending'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

const welcomeKey = (id: string) => `bos-welcome-done-${id}`
function seenWelcome(id: string) {
  try { return localStorage.getItem(welcomeKey(id)) === '1' } catch { return false }
}

export default function Home() {
  const { base, data, asStaff } = useClientCtx()
  const { profile } = useAuth()
  const [welcome, setWelcome] = useState(() => !seenWelcome(data.client.id + (profile?.id ?? '')))
  const ready = data.client.audit_ready
  const sc = score(data.checks)
  const prev = data.scores.length ? data.scores[data.scores.length - 1] : null
  const open = data.checks.filter(c => !c.passing)
  const onIt = open.filter(o => data.pending.check_ids.includes(o.id)).length
  const [latest, before] = data.reports
  const first = profile?.role === 'client' && profile.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''

  const sub = !ready ? 'Your first brand audit is in progress. Here is what to expect.'
    : !open.length ? 'Your brand is consistent everywhere people find you.'
    : onIt === open.length ? `Your team is handling the ${open.length === 1 ? 'one thing' : `${open.length} things`} left. Nothing needs you.`
    : `${open.length} ${open.length > 1 ? 'things' : 'thing'} to tidy up, and your team is already on ${onIt}.`

  function closeWelcome() {
    try { localStorage.setItem(welcomeKey(data.client.id + (profile?.id ?? '')), '1') } catch { /* private mode */ }
    setWelcome(false)
  }

  return (
    <>
      {data.client.site_shot_url ? (
        <section className="hero">
          <div className="hcopy">
            <h1>{greeting()}{first}</h1><p>{sub}</p>
            <div className="row">
              <a className="btn gold" href={`https://${siteDomain(data.client)}`} target="_blank" rel="noreferrer">Visit your website</a>
              <Link className="btn ghost" to={`${base}/photos`}>Send photos or wording</Link>
              <Link className="btn ghost" to={`${base}/audit`}>Monthly report</Link>
            </div>
          </div>
          <SiteShot client={data.client} />
        </section>
      ) : (
        <div className="head">
          <div><h1>{greeting()}{first}</h1><p>{sub}</p></div>
          <div className="row"><Link className="btn gold" to={`${base}/photos`}>Send photos or wording</Link><Link className="btn" to={`${base}/audit`}>Monthly report</Link></div>
        </div>
      )}

      {welcome && (
        <section className="welcome" aria-labelledby="welcome-h">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 id="welcome-h">Welcome to Brand OS{asStaff ? '' : first}</h2>
            <button className="linkbtn" style={{ color: 'var(--muted)' }} onClick={closeWelcome}>Got it, hide this</button>
          </div>
          <p className="muted sm" style={{ marginTop: 4 }}>This is where you see how {data.kit.name} looks everywhere people find you, and everything your Best Websites team does for you.</p>
          <ol>
            <li><b>1. Check your brand kit</b>Are your logo, phone and tagline right? Fix anything and press Send to my team. <Link to={`${base}/kit`}>Open brand kit</Link></li>
            <li><b>2. See where you appear</b>Your website, Google, social, email and print, all drawn from your kit. <Link to={`${base}/channels`}>Take a look</Link></li>
            <li><b>3. That's it</b>We handle the fixes. Everything we do shows up under "What we did for you", and your Google report arrives each month.</li>
          </ol>
        </section>
      )}

      {data.pending.brand_pending && (
        <div className="banner"><span><b>Your brand kit changes are with your Best Websites team.</b> They go live on every channel once reviewed, usually the same day.</span><Link className="btn" to={`${base}/kit`}>See changes</Link></div>
      )}
      {!data.pending.brand_pending && data.pending.brand_returned_note && (
        <div className="banner"><span><b>About your last brand kit request:</b> {data.pending.brand_returned_note}</span><Link className="btn" to={`${base}/kit`}>Open brand kit</Link></div>
      )}

      <Trending clientId={data.client.id} base={base} kit={data.kit} />

      <div className="grid g2">
        <section className="card">
          {ready ? (
            <>
              <div className="score">
                <div className="ring" role="img" aria-label={`Brand health ${sc} of 100`}>
                  <svg viewBox="0 0 150 150" aria-hidden="true"><circle cx="75" cy="75" r="64" fill="none" stroke="var(--soft)" strokeWidth="14" /><circle cx="75" cy="75" r="64" fill="none" stroke="var(--goldf)" strokeWidth="14" strokeLinecap="round" strokeDasharray={2 * Math.PI * 64} strokeDashoffset={2 * Math.PI * 64 * (1 - sc / 100)} /></svg>
                  <div><div><strong>{sc}</strong><small>of 100</small></div></div>
                </div>
                <div>
                  <h2 style={{ marginBottom: 4 }}>Brand health</h2>
                  <p className="sm muted">
                    Based on {data.checks.length} checks across your website, Google, social, email and print.{' '}
                    {prev && <span className="delta" style={sc < prev.score ? { color: 'var(--bad)' } : undefined}>{sc >= prev.score ? 'Up' : 'Down'} {Math.abs(sc - prev.score)} since {monthName(prev.month)}.</span>}
                  </p>
                  <Link className="sm" to={`${base}/audit`} style={{ color: 'var(--gold)', fontWeight: 600 }}>See every check</Link>
                </div>
              </div>
              <ul className="issues">
                {open.length ? open.map(o => {
                  const fixing = data.pending.check_ids.includes(o.id)
                  return (
                    <li key={o.id}>
                      <span className={`pill ${fixing ? 'fix' : 'bad'}`}>{fixing ? 'Team on it' : 'Needs attention'}</span>
                      <span>{o.issue || o.label}</span>
                    </li>
                  )
                }) : <li><span className="pill ok">All checks pass</span></li>}
              </ul>
            </>
          ) : (
            <>
              <h2 style={{ marginBottom: 6 }}>Your first audit is in progress</h2>
              <p className="muted">Your Best Websites team is checking your website, Google profile, social pages, email signatures and print against your brand kit. Your brand health score shows up here as soon as they finish.</p>
            </>
          )}
        </section>
        <section className="card">
          <h2>What we did for you</h2>
          {data.activity.length ? (
            <ul className="list">{data.activity.slice(0, 5).map(f => <li key={f.id}><time>{shortDate(f.occurred_at)}</time><div><div>{f.body}</div><div className="tag">{f.channel_label}</div></div></li>)}</ul>
          ) : <p className="muted">Every update your team makes will show up here, newest first.</p>}
        </section>
      </div>

      {latest && (
        <Link className="gband" to={`${base}/search`}>
          <span>
            <b>{latest.clicks.toLocaleString()} people</b> found your website on Google in {monthName(latest.month)}
            {before && latest.clicks !== before.clicks ? `, ${Math.abs(latest.clicks - before.clicks)} ${latest.clicks > before.clicks ? 'more' : 'fewer'} than ${monthName(before.month)}.` : '.'}
          </span>
          <span className="go">See Google report</span>
        </Link>
      )}

      <h2 style={{ margin: '28px 0 12px' }}>Where you appear</h2>
      <div className="chrow">
        {CHANNELS.map(c => {
          const s = channelStatus(c.kind, data)
          return (
            <Link key={c.kind} to={`${base}/channels`}>
              <b>{c.name}</b>
              <span className={`pill ${s.k}`} style={{ alignSelf: 'start' }}>{s.l}</span>
              {s.d && <span className="det">{s.d}</span>}
            </Link>
          )
        })}
      </div>
    </>
  )
}
