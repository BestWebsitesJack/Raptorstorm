import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { score } from '../../lib/brand'
import type { Check, Client, Draft } from '../../lib/types'
import { ErrorBox, Loading } from '../../components/Shell'

async function load() {
  const [clients, checks, drafts] = await Promise.all([
    supabase.from('clients').select('*').order('name'),
    supabase.from('checks').select('client_id,weight,passing'),
    supabase.from('drafts').select('client_id').eq('status', 'pending'),
  ])
  return { clients: must(clients) as Client[], checks: must(checks) as Check[], drafts: must(drafts) as Pick<Draft, 'client_id'>[] }
}

export default function Clients() {
  const { data, error } = useData(load, [])
  const nav = useNavigate()
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState('')
  if (error) return <ErrorBox msg={error} />
  if (!data) return <Loading />

  const rows = data.clients.map(c => {
    const checks = data.checks.filter(k => k.client_id === c.id)
    const drafts = data.drafts.filter(d => d.client_id === c.id).length
    const failing = checks.filter(k => !k.passing).length
    return { c, drafts, failing, health: score(checks), attention: (c.audit_ready ? failing : 1) + drafts }
  }).sort((a, b) => b.attention - a.attention || a.c.name.localeCompare(b.c.name))
  const ready = rows.filter(r => r.c.audit_ready)
  const avg = ready.length ? Math.round(ready.reduce((a, r) => a + r.health, 0) / ready.length) : 0
  const tone = (h: number) => (h >= 85 ? 'var(--ok)' : h >= 70 ? 'var(--warn)' : 'var(--bad)')

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const f = new FormData(e.currentTarget)
    const { data: row, error } = await supabase.from('clients').insert({
      name: String(f.get('name')).trim(), vertical: String(f.get('vertical')).trim(), plan: f.get('plan'),
      locations: Number(f.get('locations')) || 1, monthly_fee: Number(f.get('fee')) || 0, website: String(f.get('website')).trim(),
    }).select('id').single()
    if (error) return setErr(error.message)
    nav(`/clients/${row.id}`)
  }

  return (
    <>
      <div className="head"><div><h1>Clients</h1><p>Clients that need attention come first. Open one to manage its checks, drafts and logins, or to preview what the owner sees.</p></div>
        <button className="btn gold" onClick={() => setAdding(a => !a)}>{adding ? 'Cancel' : 'Add client'}</button></div>
      <div className="stats">
        <div className="stat"><b>{data.clients.length}</b><span>Active clients</span></div>
        <div className="stat"><b>${data.clients.reduce((a, c) => a + c.monthly_fee, 0).toLocaleString()}</b><span>Monthly retainers</span></div>
        <div className="stat"><b>{ready.length ? avg : '–'}</b><span>Average health</span></div>
      </div>
      {adding && (
        <form className="card" style={{ marginBottom: 16 }} onSubmit={add}>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))', gap: '0 14px' }}>
            <div className="field"><label htmlFor="n-name">Business name</label><input type="text" id="n-name" name="name" required /></div>
            <div className="field"><label htmlFor="n-v">Industry</label><input type="text" id="n-v" name="vertical" /></div>
            <div className="field"><label htmlFor="n-w">Website</label><input type="text" id="n-w" name="website" placeholder="example.com" /></div>
            <div className="field"><label htmlFor="n-p">Plan</label><select id="n-p" name="plan"><option>Essentials</option><option>Signature</option><option>Multi-location</option></select></div>
            <div className="field"><label htmlFor="n-l">Locations</label><input type="number" id="n-l" name="locations" min={1} defaultValue={1} /></div>
            <div className="field"><label htmlFor="n-f">Monthly fee ($)</label><input type="number" id="n-f" name="fee" min={0} defaultValue={500} /></div>
          </div>
          {err && <p className="err">{err}</p>}
          <button className="btn pri">Create client</button>
          <span className="muted sm" style={{ marginLeft: 12 }}>Creates their brand kit, five channels and nine standard checks.</span>
        </form>
      )}
      <div className="card tbl">
        {data.clients.length ? (
          <table className="stack"><thead><tr><th>Client</th><th>Industry</th><th className="n">Locations</th><th>Plan</th><th className="n">Monthly</th><th className="n">Health</th><th className="n">Drafts</th></tr></thead>
            <tbody>{rows.map(({ c, drafts, failing, health }) => (
              <tr key={c.id} className="click" tabIndex={0} onClick={() => nav(`/clients/${c.id}`)} onKeyDown={e => e.key === 'Enter' && nav(`/clients/${c.id}`)}>
                <td data-l="Client"><b>{c.name}</b></td><td data-l="Industry">{c.vertical}</td><td className="n" data-l="Locations">{c.locations}</td><td data-l="Plan">{c.plan}</td>
                <td className="n" data-l="Monthly">${c.monthly_fee.toLocaleString()}</td>
                <td className="n" data-l="Health">{c.audit_ready
                  ? <span className="hnum" style={{ color: tone(health) }} title={`${failing} failing ${failing === 1 ? 'check' : 'checks'}`}>{health}</span>
                  : <span className="pill fix">First audit</span>}</td>
                <td className="n" data-l="Drafts">{drafts || <span className="muted">0</span>}</td>
              </tr>
            ))}</tbody></table>
        ) : <div className="empty">No clients yet. <Link to="#" onClick={() => setAdding(true)}>Add your first one.</Link></div>}
      </div>
    </>
  )
}
