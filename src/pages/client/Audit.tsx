import { Link } from 'react-router-dom'
import { useClientCtx } from './context'
import { firstOfMonth, monthName, score, shortDate } from '../../lib/brand'
import { Logo } from '../../components/Logo'
import { SearchFigures } from '../../components/SearchFigures'

export default function Audit() {
  const { base, data } = useClientCtx()
  const sc = score(data.checks)
  const thisMonth = firstOfMonth()
  const past = data.scores.filter(s => s.month < thisMonth)
  const prev = past[past.length - 1]
  const hist = [...past.slice(-5).map(s => ({ m: monthName(s.month, 'short'), v: s.score })), { m: monthName(thisMonth, 'short'), v: sc }]
  const since = new Date(thisMonth + 'T00:00:00')
  const handled = data.activity.filter(a => new Date(a.occurred_at) >= since)
  const [rep, repPrev] = data.reports
  if (!data.client.audit_ready) return (
    <>
      <div className="head"><div><h1>Monthly report</h1><p>Your brand health, the checks behind it and what your team handled this month.</p></div></div>
      <div className="card empty">Your first brand audit is in progress. Your report appears here as soon as your Best Websites team finishes it.</div>
    </>
  )

  return (
    <>
      <div className="head"><div><h1>Monthly report</h1><p>Your brand health, the checks behind it and what your team handled this month.</p></div><button className="btn pri noprint" onClick={() => window.print()}>Save as PDF</button></div>
      <article className="report">
        <div className="rcover">
          <div>{data.kit.logo_url && <div style={{ marginBottom: 14 }}><Logo kit={data.kit} size={48} /></div>}<div style={{ color: 'var(--sideaccent)', fontWeight: 600 }}>{monthName(thisMonth)} {thisMonth.slice(0, 4)} brand audit</div><h2>{data.kit.name}</h2><div style={{ color: '#D8D3C6', marginTop: 6 }}>Prepared by Best Websites</div></div>
          <div className="big">{sc}{prev && <small>{sc >= prev.score ? 'up' : 'down'} {Math.abs(sc - prev.score)} from {monthName(prev.month)}</small>}</div>
        </div>
        <div className="rbody">
          {hist.length > 1 && <section><h3>Score over time</h3><div className="bars">{hist.map((h, i) => <div key={i}><i style={{ height: `${h.v}%` }}><b>{h.v}</b></i>{h.m}</div>)}</div></section>}
          {rep && (
            <section><h3 style={{ marginBottom: 8 }}>How people found you on Google</h3>
              {rep.summary && <p style={{ marginBottom: 12 }}>{rep.summary}</p>}
              <SearchFigures now={rep} prev={repPrev} />
              <Link to={`${base}/search`} className="sm noprint" style={{ color: 'var(--gold)', fontWeight: 600 }}>See every search and where visitors came from</Link>
            </section>
          )}
          <section><h3 style={{ marginBottom: 8 }}>Checks</h3>
            <div className="tbl"><table className="stack"><thead><tr><th>Check</th><th>Result</th><th className="n">Points</th></tr></thead>
              <tbody>{data.checks.map(c => (
                <tr key={c.id}><td data-l="Check">{c.label}{!c.passing && c.issue && <div className="muted sm">{c.issue}</div>}</td>
                  <td data-l="Result"><span className={`pill ${c.passing ? 'ok' : 'bad'}`}>{c.passing ? 'Pass' : 'Needs work'}</span></td>
                  <td className="n" data-l="Points">{c.passing ? c.weight : 0} / {c.weight}</td></tr>
              ))}</tbody></table></div>
          </section>
          <section><h3 style={{ marginBottom: 8 }}>What we handled this month</h3>
            {handled.length ? <ul className="list">{handled.map(f => <li key={f.id}><time>{shortDate(f.occurred_at)}</time><div>{f.body}</div></li>)}</ul> : <p className="muted">Nothing yet this month.</p>}
          </section>
        </div>
      </article>
    </>
  )
}
