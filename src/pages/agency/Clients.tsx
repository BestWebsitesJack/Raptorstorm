import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { score } from '../../lib/brand'
import type { BrandKit, Check, Client, Draft } from '../../lib/types'
import { STATUS_LABEL, dollars, isPaused, monthlyCents, type BillingSettings, type Plan, type Subscription } from '../../lib/billing'
import { Logo } from '../../components/Logo'
import { parseClientList } from '../../lib/clientList'
import { ErrorBox, Loading } from '../../components/Shell'

async function load() {
  const [clients, checks, drafts, plans, subs, settings, kits] = await Promise.all([
    supabase.from('clients').select('*').order('name'),
    supabase.from('checks').select('client_id,weight,passing'),
    supabase.from('drafts').select('client_id').eq('status', 'pending'),
    supabase.from('plans').select('*').order('sort'),
    supabase.from('subscriptions').select('*'),
    supabase.from('billing_settings').select('*').eq('id', 1).single(),
    supabase.from('brand_kits').select('client_id,name,logo_url,primary_color,accent_color,head_font'),
  ])
  return {
    clients: must(clients) as Client[], checks: must(checks) as Check[], drafts: must(drafts) as Pick<Draft, 'client_id'>[],
    plans: must(plans) as Plan[], subs: must(subs) as Subscription[], settings: must(settings) as BillingSettings,
    kits: must(kits) as Pick<BrandKit, 'client_id' | 'name' | 'logo_url' | 'primary_color' | 'accent_color' | 'head_font'>[],
  }
}

export default function Clients({ onChange }: { onChange: () => void }) {
  const { data, error, reload } = useData(load, [])
  const nav = useNavigate()
  const [adding, setAdding] = useState<'' | 'one' | 'list'>('')
  const [list, setList] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (error) return <ErrorBox msg={error} />
  if (!data) return <Loading />

  const rows = data.clients.map(c => {
    const checks = data.checks.filter(k => k.client_id === c.id)
    const drafts = data.drafts.filter(d => d.client_id === c.id).length
    const failing = checks.filter(k => !k.passing).length
    const sub = data.subs.find(x => x.client_id === c.id)
    const plan = data.plans.find(p => p.id === sub?.plan_id)
    const bill = !sub ? 'none' : isPaused(sub.status, sub.past_due_since, data.settings.grace_days, new Date()) ? 'paused' : sub.status
    const price = plan && sub ? monthlyCents(plan, sub.price_override_cents) : 0
    const payIssue = bill === 'past_due' || bill === 'paused' ? 5 : 0
    return { c, kit: data.kits.find(k => k.client_id === c.id), drafts, failing, health: score(checks), plan, price, bill, attention: (c.audit_ready ? failing : 1) + drafts + payIssue }
  }).sort((a, b) => b.attention - a.attention || a.c.name.localeCompare(b.c.name))
  const ready = rows.filter(r => r.c.audit_ready)
  const avg = ready.length ? Math.round(ready.reduce((a, r) => a + r.health, 0) / ready.length) : 0
  const tone = (h: number) => (h >= 85 ? 'var(--ok)' : h >= 70 ? 'var(--warn)' : 'var(--bad)')

  const mrr = rows.filter(r => r.bill === 'active' || r.bill === 'past_due').reduce((a, r) => a + r.price, 0)

  const parsed = parseClientList(list, data.clients)
  async function addList(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true)
    const { error } = await supabase.from('clients').insert(parsed.add)
    setBusy(false)
    if (error) return setErr(error.message)
    setList(''); setAdding(''); reload(); onChange()
  }

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const f = new FormData(e.currentTarget)
    const { data: row, error } = await supabase.from('clients').insert({
      name: String(f.get('name')).trim(), vertical: String(f.get('vertical')).trim(),
      locations: Number(f.get('locations')) || 1, website: String(f.get('website')).trim(),
    }).select('id').single()
    if (error) return setErr(error.message)
    const plan = data!.plans.find(p => p.id === f.get('plan'))
    if (plan) {
      const { error: e2 } = await supabase.from('subscriptions').insert({ client_id: row.id, plan_id: plan.id, price_override_cents: plan.new_client_cents })
      if (e2) return setErr(`Client added, but the plan wasn’t saved: ${e2.message}`)
    }
    nav(`/clients/${row.id}`)
  }

  return (
    <>
      <div className="head"><div><h1>Clients</h1><p>Clients that need attention come first. Open one to manage its checks, drafts and logins, or to preview what the owner sees.</p></div>
        <div className="row">{adding
          ? <button className="btn" onClick={() => { setAdding(''); setErr('') }}>Cancel</button>
          : <><button className="btn" onClick={() => setAdding('list')}>Paste a list</button><button className="btn gold" onClick={() => setAdding('one')}>Add client</button></>}</div></div>
      <div className="stats">
        <div className="stat"><b>{data.clients.length}</b><span>Active clients</span></div>
        <div className="stat"><b>{dollars(mrr)}</b><span>Monthly plans on autopay</span></div>
        <div className="stat"><b>{ready.length ? avg : '–'}</b><span>Average health</span></div>
      </div>
      {adding === 'list' && (
        <form className="card" style={{ marginBottom: 16 }} onSubmit={addList}>
          <div className="field"><label htmlFor="n-list">Your clients, one per line</label>
            <span className="muted sm">Name, website, industry. You can also paste rows straight from a spreadsheet.</span>
            <textarea id="n-list" rows={7} value={list} onChange={e => setList(e.target.value)} placeholder={'Smith Family Dental, smithdental.com, Dental\nOak Hill Landscaping, oakhill.com, Home services'} /></div>
          {parsed.add.length > 0 && <ul className="list sm" style={{ marginBottom: 12 }}>{parsed.add.map(p => <li key={p.name} style={{ gridTemplateColumns: 'minmax(0,1fr)' }}><span><b>{p.name}</b> <span className="muted">{[p.website || 'no website', p.vertical].filter(Boolean).join(' · ')}</span></span></li>)}</ul>}
          {parsed.skipped.length > 0 && <p className="muted sm" style={{ marginBottom: 12 }}>Already added, so skipped: {parsed.skipped.join(', ')}</p>}
          {err && <p className="err" role="alert" style={{ marginBottom: 12 }}>{err}</p>}
          <button className="btn pri" disabled={!parsed.add.length || busy}>{busy ? 'Adding…' : parsed.add.length ? `Add ${parsed.add.length} ${parsed.add.length === 1 ? 'client' : 'clients'}` : 'Add clients'}</button>
          <span className="muted sm" style={{ marginLeft: 12 }}>Then open each one and press “Pull from their website”.</span>
        </form>
      )}
      {adding === 'one' && (
        <form className="card" style={{ marginBottom: 16 }} onSubmit={add}>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))', gap: '0 14px' }}>
            <div className="field"><label htmlFor="n-name">Business name</label><input type="text" id="n-name" name="name" required /></div>
            <div className="field"><label htmlFor="n-v">Industry</label><input type="text" id="n-v" name="vertical" /></div>
            <div className="field"><label htmlFor="n-w">Website</label><input type="text" id="n-w" name="website" placeholder="example.com" /></div>
            <div className="field"><label htmlFor="n-p">Plan</label><select id="n-p" name="plan" defaultValue=""><option value="">Decide later</option>{data.plans.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name} · {dollars(p.new_client_cents ?? p.monthly_cents)}</option>)}</select></div>
            <div className="field"><label htmlFor="n-l">Locations</label><input type="number" id="n-l" name="locations" min={1} defaultValue={1} /></div>
          </div>
          {err && <p className="err">{err}</p>}
          <button className="btn pri">Create client</button>
          <span className="muted sm" style={{ marginLeft: 12 }}>Creates their brand kit, five channels and nine standard checks.</span>
        </form>
      )}
      <div className="card tbl">
        {data.clients.length ? (
          <table className="stack"><thead><tr><th>Client</th><th>Industry</th><th className="n">Locations</th><th>Plan</th><th className="n">Monthly</th><th>Billing</th><th className="n">Health</th><th className="n">Drafts</th></tr></thead>
            <tbody>{rows.map(({ c, kit, drafts, failing, health, plan, price, bill }) => (
              <tr key={c.id} className="click" tabIndex={0} onClick={() => nav(`/clients/${c.id}`)} onKeyDown={e => e.key === 'Enter' && nav(`/clients/${c.id}`)}>
                <td data-l="Client"><span className="cname">{kit && <Logo kit={kit} size={32} />}<b>{c.name}</b></span></td><td data-l="Industry">{c.vertical}</td><td className="n" data-l="Locations">{c.locations}</td><td data-l="Plan">{plan?.name ?? <span className="muted">None</span>}</td>
                <td className="n" data-l="Monthly">{plan ? dollars(price) : '–'}</td>
                <td data-l="Billing"><span className={`pill ${STATUS_LABEL[bill].k}`}>{STATUS_LABEL[bill].l}</span></td>
                <td className="n" data-l="Health">{c.audit_ready
                  ? <span className="hnum" style={{ color: tone(health) }} title={`${failing} failing ${failing === 1 ? 'check' : 'checks'}`}>{health}</span>
                  : <span className="pill fix">First audit</span>}</td>
                <td className="n" data-l="Drafts">{drafts || <span className="muted">0</span>}</td>
              </tr>
            ))}</tbody></table>
        ) : <div className="empty">No clients yet. <Link to="#" onClick={() => setAdding('one')}>Add your first one.</Link></div>}
      </div>
    </>
  )
}
