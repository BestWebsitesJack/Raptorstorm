import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { KIT_FIELDS, hx, score } from '../../lib/brand'
import type { BrandKit, Check, Client, Draft } from '../../lib/types'
import { ErrorBox, Loading } from '../../components/Shell'

async function load() {
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const [drafts, done, clients, kits, checks] = await Promise.all([
    supabase.from('drafts').select('*').eq('status', 'pending').order('created_at'),
    supabase.from('drafts').select('*').eq('status', 'approved').gte('decided_at', today.toISOString()).order('decided_at', { ascending: false }),
    supabase.from('clients').select('*').order('name'),
    supabase.from('brand_kits').select('*'),
    supabase.from('checks').select('*'),
  ])
  return { drafts: must(drafts) as Draft[], done: must(done) as Draft[], clients: must(clients) as Client[], kits: must(kits) as BrandKit[], checks: must(checks) as Check[] }
}

function Val({ k, v }: { k: string; v: string | undefined }) {
  if (k === 'logo_url') return v ? <img src={v} alt="Proposed logo" style={{ width: 40, height: 40, objectFit: 'contain', background: '#fff', borderRadius: 6 }} /> : <>Monogram</>
  if (v && /^#/.test(v)) return <><span className="dot" style={{ background: hx(v, '#cccccc') }} /> {v}</>
  return <>{v}</>
}

export default function Queue({ onChange }: { onChange: () => void }) {
  const toast = useToast()
  const { data, error, reload } = useData(load, [])
  const [filter, setFilter] = useState('all')
  const [busy, setBusy] = useState<string | null>(null)
  if (error) return <ErrorBox msg={error} />
  if (!data) return <Loading />

  const cname = (id: string) => data.clients.find(c => c.id === id)?.name ?? 'Client'
  const list = data.drafts.filter(d => filter === 'all' || d.client_id === filter)
  const health = data.clients.map(c => score(data.checks.filter(k => k.client_id === c.id)))
  const avg = health.length ? Math.round(health.reduce((a, b) => a + b, 0) / health.length) : 0

  async function act(d: Draft, kind: 'approve' | 'return') {
    let note = ''
    if (kind === 'return') {
      const n = window.prompt('Note for whoever drafted this (the client sees nothing):', '')
      if (n === null) return
      note = n
    }
    setBusy(d.id)
    const { error } = kind === 'approve' ? await supabase.rpc('approve_draft', { d: d.id }) : await supabase.rpc('return_draft', { d: d.id, note })
    setBusy(null)
    if (error) return toast(error.message)
    toast(kind === 'approve' ? `Published. ${cname(d.client_id)} will see: “${d.client_note}”` : 'Sent back. The client sees nothing.')
    reload(); onChange()
  }

  return (
    <>
      <div className="head"><div><h1>Approval queue</h1><p>Drafts and reasoning stay here. Clients only see the short note once you approve and it publishes.</p></div></div>
      <div className="stats">
        <div className="stat"><b>{data.drafts.length}</b><span>Drafts waiting</span></div>
        <div className="stat"><b>{data.done.length}</b><span>Published today</span></div>
        <div className="stat"><b>{data.clients.length}</b><span>Active clients</span></div>
        <div className="stat"><b>${data.clients.reduce((a, c) => a + c.monthly_fee, 0).toLocaleString()}</b><span>Monthly retainers</span></div>
        <div className="stat"><b>{avg}</b><span>Average health</span></div>
      </div>
      <div className="chips">
        {[['all', 'All clients'], ...data.clients.map(c => [c.id, c.name])].map(([id, n]) => (
          <button key={id} className={`chip${filter === id ? ' on' : ''}`} onClick={() => setFilter(id)}>{n} <span className="muted">{id === 'all' ? data.drafts.length : data.drafts.filter(d => d.client_id === id).length}</span></button>
        ))}
      </div>
      <div className="grid">
        {list.length ? list.map(d => {
          const kit = data.kits.find(k => k.client_id === d.client_id)
          return (
            <article className="card draft" key={d.id}>
              <div className="meta"><b style={{ color: 'var(--ink)' }}>{cname(d.client_id)}</b><span>{d.channel_label}</span><span>{d.source}</span></div>
              <h2 style={{ margin: 0 }}>{d.title}</h2>
              {d.why && <div className="why"><b>Why</b>{d.why}</div>}
              {d.kind === 'brand' && d.payload ? (
                <div className="tbl"><table><thead><tr><th>Field</th><th>Now</th><th>Proposed</th></tr></thead>
                  <tbody>{KIT_FIELDS.filter(([k]) => k in d.payload!).map(([k, l]) => (
                    <tr key={k}><td>{l}</td><td><Val k={k} v={kit?.[k] as string} /></td><td><Val k={k} v={d.payload![k] as string} /></td></tr>
                  ))}</tbody></table></div>
              ) : (d.before_text || d.after_text) && (
                <div className="ba"><div><small>Now</small>{d.before_text}</div><div className="after"><small>After approval</small>{d.after_text}</div></div>
              )}
              <div className="sees"><small>Client will see</small>“{d.client_note}”</div>
              <div className="row">
                <button className="btn pri" disabled={busy === d.id} onClick={() => act(d, 'approve')}>Approve and publish</button>
                <button className="btn" disabled={busy === d.id} onClick={() => act(d, 'return')}>Send back</button>
              </div>
            </article>
          )
        }) : <div className="card empty">Nothing waiting here. Add a draft from a client’s page, or wait for a client to send brand kit changes.</div>}
      </div>
      {data.done.length > 0 && (
        <>
          <h2 style={{ margin: '28px 0 12px' }}>Published today</h2>
          <div className="card"><ul className="list">{data.done.map(d => <li key={d.id}><time>Today</time><div><b>{cname(d.client_id)}</b><div className="muted sm">{d.client_note}</div></div></li>)}</ul></div>
        </>
      )}
    </>
  )
}
