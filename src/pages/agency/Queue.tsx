import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { KIT_FIELDS, hx, shortDate } from '../../lib/brand'
import type { BrandKit, Client, Draft } from '../../lib/types'
import type { PlanRequest } from '../../lib/billing'
import { ErrorBox, Loading } from '../../components/Shell'

async function load() {
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const week = new Date(Date.now() - 7 * 864e5)
  const [drafts, done, clients, kits, returned, requests, plans] = await Promise.all([
    supabase.from('drafts').select('*').eq('status', 'pending').order('created_at'),
    supabase.from('drafts').select('*').eq('status', 'approved').gte('decided_at', today.toISOString()).order('decided_at', { ascending: false }),
    supabase.from('clients').select('*').order('name'),
    supabase.from('brand_kits').select('*'),
    supabase.from('drafts').select('*').eq('status', 'returned').gte('decided_at', week.toISOString()).order('decided_at', { ascending: false }),
    supabase.from('plan_requests').select('*').eq('status', 'new').order('created_at'),
    supabase.from('plans').select('id,name'),
  ])
  return { drafts: must(drafts) as Draft[], done: must(done) as Draft[], clients: must(clients) as Client[], kits: must(kits) as BrandKit[], returned: must(returned) as Draft[],
    requests: must(requests) as PlanRequest[], plans: must(plans) as { id: string; name: string }[] }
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
  const [returning, setReturning] = useState<string | null>(null)
  const [returnNote, setReturnNote] = useState('')
  const [notes, setNotes] = useState<Record<string, string>>({})
  if (error) return <ErrorBox msg={error} />
  if (!data) return <Loading />

  const cname = (id: string) => data.clients.find(c => c.id === id)?.name ?? 'Client'
  const list = data.drafts.filter(d => filter === 'all' || d.client_id === filter)
  const withDrafts = data.clients.filter(c => data.drafts.some(d => d.client_id === c.id))

  async function approve(d: Draft) {
    const note = (notes[d.id] ?? d.client_note).trim()
    if (!note) return toast('Write the note the client will see first.')
    setBusy(d.id)
    if (note !== d.client_note) {
      const { error } = await supabase.from('drafts').update({ client_note: note }).eq('id', d.id)
      if (error) { setBusy(null); return toast(error.message) }
    }
    const { error } = await supabase.rpc('approve_draft', { d: d.id })
    setBusy(null)
    if (error) return toast(error.message)
    toast(`Done. ${cname(d.client_id)} now sees: “${note}”`)
    reload(); onChange()
  }

  async function sendBack(d: Draft) {
    setBusy(d.id)
    const { error } = await supabase.rpc('return_draft', { d: d.id, note: returnNote.trim() })
    setBusy(null)
    if (error) return toast(error.message)
    toast(d.kind === 'brand' ? 'Sent back. The owner sees your note on their brand kit.' : 'Sent back. The client sees nothing.')
    setReturning(null); setReturnNote('')
    reload(); onChange()
  }

  return (
    <>
      <div className="head"><div><h1>To approve</h1><p>Plan requests and drafts. For drafts, make the change first, then press Done. The client sees the short note in their feed straight away. The reasoning stays here.</p></div></div>
      {data.requests.length > 0 && (
        <section className="card" style={{ marginBottom: 16, borderColor: 'var(--goldf)' }}>
          <h2>Plan change requests</h2>
          <ul className="list">{data.requests.map(r => {
            const pn = (id: string | null) => data.plans.find(p => p.id === id)?.name ?? 'no plan'
            return (
              <li key={r.id}><time>{shortDate(r.created_at)}</time>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span><b>{cname(r.client_id)}</b> wants to move from {pn(r.from_plan)} to <b>{pn(r.to_plan)}</b>.</span>
                  <Link className="btn" to={`/clients/${r.client_id}`}>Review and apply</Link>
                </div></li>
            )
          })}</ul>
        </section>
      )}
      <div className="stats" style={{ maxWidth: 420 }}>
        <div className="stat"><b>{data.drafts.length}</b><span>Waiting</span></div>
        <div className="stat"><b>{data.done.length}</b><span>Done today</span></div>
      </div>
      {withDrafts.length > 1 && (
        <div className="chips">
          {[['all', 'All clients', data.drafts.length] as const, ...withDrafts.map(c => [c.id, c.name, data.drafts.filter(d => d.client_id === c.id).length] as const)].map(([id, n, count]) => (
            <button key={id} className={`chip${filter === id ? ' on' : ''}`} onClick={() => setFilter(id)}>{n} <span className={filter === id ? '' : 'muted'}>{count}</span></button>
          ))}
        </div>
      )}
      <div className="grid">
        {list.length ? list.map(d => {
          const kit = data.kits.find(k => k.client_id === d.client_id)
          const isBrand = d.kind === 'brand'
          return (
            <article className="card draft" key={d.id}>
              <div className="meta"><b style={{ color: 'var(--ink)' }}>{cname(d.client_id)}</b><span>{d.channel_label}</span><span>{d.source}</span></div>
              <h2 style={{ margin: 0 }}>{d.title}</h2>
              {d.why && <div className="why"><b>Why</b>{d.why}</div>}
              {isBrand && d.payload ? (
                <div className="tbl"><table><thead><tr><th>Field</th><th>Now</th><th>Proposed</th></tr></thead>
                  <tbody>{KIT_FIELDS.filter(([k]) => k in d.payload!).map(([k, l]) => (
                    <tr key={k}><td>{l}</td><td><Val k={k} v={kit?.[k] as string} /></td><td><Val k={k} v={d.payload![k] as string} /></td></tr>
                  ))}</tbody></table></div>
              ) : (d.before_text || d.after_text) && (
                <div className="ba"><div><small>Now</small>{d.before_text}</div><div className="after"><small>After</small>{d.after_text}</div></div>
              )}
              <div className="sees">
                <label htmlFor={`note-${d.id}`}><small>Client will see (you can edit this)</small></label>
                <input id={`note-${d.id}`} type="text" value={notes[d.id] ?? d.client_note} onChange={e => setNotes({ ...notes, [d.id]: e.target.value })} />
              </div>
              {returning === d.id ? (
                <div className="sendback">
                  <label htmlFor={`ret-${d.id}`} className="sm" style={{ fontWeight: 600 }}>
                    {isBrand ? 'Note to the owner. They’ll see it on their brand kit page.' : 'Note for whoever drafted this. The client sees nothing.'}
                  </label>
                  <textarea id={`ret-${d.id}`} rows={2} value={returnNote} onChange={e => setReturnNote(e.target.value)}
                    placeholder={isBrand ? 'We kept your accent color because it was hard to read on buttons. Want to try a darker shade?' : 'Check the suite number with the client first.'} />
                  <div className="row">
                    <button className="btn pri" disabled={busy === d.id} onClick={() => sendBack(d)}>Send back</button>
                    <button className="btn" onClick={() => { setReturning(null); setReturnNote('') }}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="row">
                  <button className="btn pri" disabled={busy === d.id} onClick={() => approve(d)}>Done, tell the client</button>
                  <button className="btn" disabled={busy === d.id} onClick={() => { setReturning(d.id); setReturnNote('') }}>Send back with a note</button>
                  <Link className="sm" style={{ marginLeft: 'auto', fontWeight: 600, color: 'var(--gold)' }} to={`/view/${d.client_id}/home`}>Preview as the owner</Link>
                </div>
              )}
            </article>
          )
        }) : <div className="card empty">Nothing waiting. Add a draft from a client’s page, or wait for a client to send brand kit changes.</div>}
      </div>
      {data.done.length > 0 && (
        <>
          <h2 style={{ margin: '28px 0 12px' }}>Done today</h2>
          <div className="card"><ul className="list">{data.done.map(d => <li key={d.id}><time>Today</time><div><b>{cname(d.client_id)}</b><div className="muted sm">{d.client_note}</div></div></li>)}</ul></div>
        </>
      )}
      {data.returned.length > 0 && (
        <>
          <h2 style={{ margin: '28px 0 12px' }}>Sent back this week</h2>
          <div className="card"><ul className="list">{data.returned.map(d => <li key={d.id}><time>{d.decided_at ? shortDate(d.decided_at) : ''}</time><div><b>{cname(d.client_id)}</b>: {d.title}<div className="muted sm">{d.return_note || 'No note'}{d.kind === 'brand' ? ' (shown to the owner)' : ''}</div></div></li>)}</ul></div>
        </>
      )}
    </>
  )
}
