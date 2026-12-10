import { Link } from 'react-router-dom'
import { useClientCtx } from './context'
import { useAuth } from '../../lib/auth'
import { CHANNELS, monthName, score, shortDate } from '../../lib/brand'
import { channelStatus } from '../../lib/clientData'
import { Icon } from '../../components/Icon'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export default function Home() {
  const { base, data } = useClientCtx()
  const { profile } = useAuth()
  const sc = score(data.checks)
  const prev = data.scores.length ? data.scores[data.scores.length - 1] : null
  const open = data.checks.filter(c => !c.passing)
  const onIt = open.filter(o => data.pending.check_ids.includes(o.id)).length
  const C = 2 * Math.PI * 64, off = C * (1 - sc / 100)
  const [latest, before] = data.reports
  const first = profile?.role === 'client' && profile.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''

  return (
    <>
      <div className="head">
        <div><h1>{greeting()}{first}</h1><p>Here is how {data.kit.name} looks everywhere people find you.</p></div>
        <Link className="btn" to={`${base}/audit`}>View brand audit</Link>
      </div>
      {data.pending.brand_pending && (
        <div className="banner"><span><b>Your brand kit changes are with your Best Websites team.</b> They go live on every channel once reviewed, usually the same day.</span><Link className="btn" to={`${base}/kit`}>See changes</Link></div>
      )}
      <div className="grid g2">
        <section className="card">
          <div className="score">
            <div className="ring">
              <svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="64" fill="none" stroke="var(--soft)" strokeWidth="12" /><circle cx="75" cy="75" r="64" fill="none" stroke="var(--goldf)" strokeWidth="12" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={off} /></svg>
              <div><div><strong>{sc}</strong><small>of 100</small></div></div>
            </div>
            <div>
              <h2 style={{ marginBottom: 6 }}>Brand health</h2>
              <p>
                {prev && <span className="delta" style={sc < prev.score ? { color: 'var(--bad)' } : undefined}>{sc >= prev.score ? 'Up' : 'Down'} {Math.abs(sc - prev.score)} since {monthName(prev.month)}. </span>}
                {open.length ? `${open.length} ${open.length > 1 ? 'things' : 'thing'} to tidy up, and your team is already on ${onIt}.` : 'Everything is consistent and current.'}
              </p>
              <ul className="list sm" style={{ marginTop: 12 }}>
                {open.length ? open.map(o => (
                  <li key={o.id}>
                    <span className={`pill ${data.pending.check_ids.includes(o.id) ? 'fix' : 'bad'}`} style={{ gridColumn: '1/-1', justifySelf: 'start' }}>{o.label}</span>
                    {o.issue && <span className="muted" style={{ gridColumn: '1/-1' }}>{o.issue}</span>}
                  </li>
                )) : <li><span className="pill ok">All checks passing</span></li>}
              </ul>
            </div>
          </div>
        </section>
        <section className="card">
          <h2>What we did for you</h2>
          {data.activity.length ? (
            <ul className="list">{data.activity.slice(0, 5).map(f => <li key={f.id}><time>{shortDate(f.occurred_at)}</time><div><div>{f.body}</div><div className="tag">{f.channel_label}</div></div></li>)}</ul>
          ) : <p className="muted">Updates from your team will show up here.</p>}
        </section>
      </div>
      {latest && (
        <Link className="card" to={`${base}/search`} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 20px', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, textDecoration: 'none' }}>
          <span>
            <b style={{ font: '600 24px Playfair Display,serif' }}>{latest.clicks.toLocaleString()} people</b> found your website on Google in {monthName(latest.month)}
            {before && latest.clicks !== before.clicks && <span className="delta" style={latest.clicks < before.clicks ? { color: 'var(--bad)' } : undefined}>, {Math.abs(latest.clicks - before.clicks)} {latest.clicks > before.clicks ? 'more' : 'fewer'} than {monthName(before.month)}.</span>}
          </span>
          <span className="btn">See search report</span>
        </Link>
      )}
      <h2 style={{ margin: '28px 0 12px' }}>Your channels</h2>
      <div className="grid g3">
        {CHANNELS.map(c => {
          const s = channelStatus(c.kind, data)
          return (
            <Link key={c.kind} className="card ch" to={`${base}/channels`} style={{ textDecoration: 'none' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><span className="ico"><Icon d={c.ico} /></span><span className={`pill ${s.k}`}>{s.l}</span></div>
              <h3>{c.name}</h3><div className="det">{s.d}</div>
            </Link>
          )
        })}
      </div>
    </>
  )
}
