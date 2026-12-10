import { useClientCtx } from './context'
import { monthName } from '../../lib/brand'
import { SearchFigures, spot } from '../../components/SearchFigures'

export default function Search() {
  const { data } = useClientCtx()
  const [now, prev] = data.reports
  if (!now) return (
    <>
      <div className="head"><div><h1>How people find you</h1><p>Your Google numbers, translated into plain English by your Best Websites team.</p></div></div>
      <div className="card empty">Your first monthly search report will appear here once your team sends it.</div>
    </>
  )
  const hist = [...data.reports].reverse().slice(-6)
  const mx = Math.max(1, ...hist.map(r => r.clicks))
  return (
    <>
      <div className="head"><div><h1>How people find you</h1><p>Your Google numbers, translated into plain English by your Best Websites team.</p></div><span className="muted sm">{monthName(now.month)} {now.month.slice(0, 4)}</span></div>
      {now.summary && <section className="card" style={{ marginBottom: 16, borderColor: 'var(--goldf)' }}><h2 style={{ marginBottom: 8 }}>This month in a minute</h2><p style={{ fontSize: 17, maxWidth: '70ch' }}>{now.summary}</p><p className="muted sm" style={{ marginTop: 8 }}>From your Best Websites team</p></section>}
      <SearchFigures now={now} prev={prev} />
      <div className="grid g2">
        <section className="card"><h2>People who came from Google</h2><p className="muted sm">Each month, the number of people who clicked from a Google search to your website.</p>
          <div className="bars">{hist.map(r => <div key={r.id}><i style={{ height: `${Math.round((r.clicks / mx) * 100)}%` }}><b>{r.clicks}</b></i>{monthName(r.month, 'short')}</div>)}</div>
        </section>
        {now.sources.length > 0 && (
          <section className="card"><h2>Where your visitors came from</h2>
            {now.sources.map(s => (
              <div key={s.label} style={{ margin: '10px 0' }}>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: 15 }}><span>{s.label}</span><b>{s.pct}%</b></div>
                <div style={{ height: 8, borderRadius: 4, background: 'var(--soft)' }}><div style={{ height: '100%', width: `${Math.min(100, s.pct)}%`, background: s.pct >= 40 ? 'var(--goldf)' : 'color-mix(in srgb,var(--ink) 35%,transparent)', borderRadius: 4 }} /></div>
              </div>
            ))}
          </section>
        )}
      </div>
      {now.queries.length > 0 && (
        <section className="card" style={{ marginTop: 16 }}><h2>What people searched to find you</h2>
          <div className="tbl"><table className="stack"><thead><tr><th>They searched</th><th>Where you show up</th><th>Change</th><th className="n">Clicked to you</th></tr></thead>
            <tbody>{now.queries.map(q => {
              const d = q.prev_position - q.position
              return (
                <tr key={q.q}><td data-l="They searched">“{q.q}”</td><td data-l="Where you show up">{spot(q.position)}</td>
                  <td data-l="Change">{Math.abs(d) < 0.5 ? <span className="muted">About the same</span> : <span style={{ color: d > 0 ? 'var(--ok)' : 'var(--bad)', fontWeight: 600 }}>{d > 0 ? 'Up' : 'Down'} {Math.abs(d).toFixed(1)} spots</span>}</td>
                  <td className="n" data-l="Clicked to you">{q.clicks}</td></tr>
              )
            })}</tbody></table></div>
        </section>
      )}
      {now.next_steps.length > 0 && <section className="card" style={{ marginTop: 16 }}><h2>What we’re doing next</h2><ul className="list">{now.next_steps.map(t => <li key={t}><time>Next</time><div>{t}</div></li>)}</ul></section>}
    </>
  )
}
