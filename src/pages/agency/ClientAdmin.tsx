import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { CHANNELS, score } from '../../lib/brand'
import type { Channel, Check, Client, Profile } from '../../lib/types'
import { ErrorBox, Loading } from '../../components/Shell'

async function load(id: string) {
  const [client, checks, channels, invites, people] = await Promise.all([
    supabase.from('clients').select('*').eq('id', id).single(),
    supabase.from('checks').select('*').eq('client_id', id).order('sort'),
    supabase.from('channels').select('*').eq('client_id', id),
    supabase.from('client_invites').select('email').eq('client_id', id),
    supabase.from('profiles').select('*').eq('client_id', id),
  ])
  return {
    client: must(client) as Client, checks: must(checks) as Check[], channels: must(channels) as Channel[],
    invites: (must(invites) as { email: string }[]).map(i => i.email), people: must(people) as Profile[],
  }
}

export default function ClientAdmin({ onChange }: { onChange: () => void }) {
  const { id = '' } = useParams()
  const toast = useToast()
  const { data, error, reload } = useData(() => load(id), [id])
  const [err, setErr] = useState('')
  if (error) return <ErrorBox msg={error} />
  if (!data) return <Loading />
  const c = data.client

  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setErr('')
    const { error } = await p
    if (error) { setErr(error.message); toast(error.message); return false }
    toast(ok); reload(); onChange(); return true
  }

  async function saveClient(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    await run(supabase.from('clients').update({
      name: String(f.get('name')).trim(), vertical: String(f.get('vertical')).trim(), website: String(f.get('website')).trim(),
      address: String(f.get('address')).trim(), plan: f.get('plan'), locations: Number(f.get('locations')) || 1, monthly_fee: Number(f.get('fee')) || 0,
    }).eq('id', c.id), 'Client details saved.')
  }

  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const email = String(new FormData(form).get('email')).trim().toLowerCase()
    if (!email) return
    if (await run(supabase.from('client_invites').upsert({ email, client_id: c.id }), `${email} can now sign up and will land in ${c.name}.`)) form.reset()
  }

  async function saveCheck(k: Check, passing: boolean, issue: string) {
    await run(supabase.from('checks').update({ passing, issue: passing ? '' : issue }).eq('id', k.id), passing ? `“${k.label}” marked passing.` : `“${k.label}” flagged.`)
  }

  async function newDraft(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget, f = new FormData(form)
    const ok = await run(supabase.from('drafts').insert({
      client_id: c.id, kind: 'fix', check_id: f.get('check') || null, channel_label: String(f.get('channel')), title: String(f.get('title')).trim(),
      source: String(f.get('source')).trim(), why: String(f.get('why')).trim(), before_text: String(f.get('before')).trim(),
      after_text: String(f.get('after')).trim(), client_note: String(f.get('note')).trim(),
    }), 'Draft added to the approval queue.')
    if (ok) form.reset()
  }

  return (
    <>
      <div className="head">
        <div><Link className="backlink" to="/clients">← All clients</Link><h1 style={{ marginTop: 6 }}>{c.name}</h1><p>Health {score(data.checks)} of 100 · {c.plan} plan</p></div>
        <Link className="btn pri" to={`/view/${c.id}/home`}>See what the owner sees</Link>
      </div>
      {err && <p className="err" role="alert" style={{ marginBottom: 12 }}>{err}</p>}
      <div className="grid g2">
        <section className="card">
          <h2>Checks</h2>
          <p className="muted sm" style={{ marginBottom: 8 }}>Flag a check when something is off. The owner sees the issue text on their home page.</p>
          <ul className="list">{data.checks.map(k => <CheckRow key={k.id} k={k} onSave={saveCheck} />)}</ul>
        </section>
        <div className="grid" style={{ alignContent: 'start' }}>
          <form className="card" onSubmit={newDraft}>
            <h2>New draft for approval</h2>
            <div className="field"><label htmlFor="d-title">Title</label><input type="text" id="d-title" name="title" required placeholder="Fix Saturday hours on Google" /></div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,180px),1fr))', gap: '0 12px' }}>
              <div className="field"><label htmlFor="d-check">Fixes check</label><select id="d-check" name="check"><option value="">None</option>{data.checks.map(k => <option key={k.id} value={k.id}>{k.label}{k.passing ? '' : ' (failing)'}</option>)}</select></div>
              <div className="field"><label htmlFor="d-ch">Channel</label><select id="d-ch" name="channel">{['Website', 'Google', 'Social', 'Email', 'Print', 'Website + Google', 'All channels'].map(x => <option key={x}>{x}</option>)}</select></div>
            </div>
            <div className="field"><label htmlFor="d-src">Source</label><input type="text" id="d-src" name="source" placeholder="Found by monthly audit" /></div>
            <div className="field"><label htmlFor="d-why">Why (team only)</label><textarea id="d-why" name="why" rows={3} /></div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,180px),1fr))', gap: '0 12px' }}>
              <div className="field"><label htmlFor="d-b">Now</label><input type="text" id="d-b" name="before" /></div>
              <div className="field"><label htmlFor="d-a">After approval</label><input type="text" id="d-a" name="after" /></div>
            </div>
            <div className="field"><label htmlFor="d-note">Client will see</label><input type="text" id="d-note" name="note" required placeholder="Updated your Saturday hours on Google to match your website." /></div>
            <button className="btn pri">Add to queue</button>
          </form>
          <section className="card">
            <h2>Owner logins</h2>
            {data.people.length > 0 && <ul className="list sm" style={{ marginBottom: 12 }}>{data.people.map(p => <li key={p.id}><span className="pill ok" style={{ gridColumn: '1/-1', justifySelf: 'start' }}>Signed up</span><span style={{ gridColumn: '1/-1' }}>{p.full_name || p.email} · {p.email}</span></li>)}</ul>}
            {data.invites.filter(e => !data.people.some(p => p.email === e)).map(e => <p key={e} className="sm" style={{ marginBottom: 6 }}><span className="pill fix">Invited</span> {e}</p>)}
            <form className="inline" style={{ marginTop: 8 }} onSubmit={invite}>
              <input type="email" name="email" placeholder="owner@business.com" aria-label="Owner email" required style={{ flex: 1 }} />
              <button className="btn">Invite</button>
            </form>
            <p className="muted sm" style={{ marginTop: 8 }}>They sign up at this app’s address with that email and land straight in {c.name}. If they already have an account, they’re linked now.</p>
          </section>
        </div>
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <form className="card" onSubmit={saveClient}>
          <h2>Details</h2>
          <div className="field"><label htmlFor="c-name">Business name</label><input type="text" id="c-name" name="name" defaultValue={c.name} required /></div>
          <div className="field"><label htmlFor="c-v">Industry</label><input type="text" id="c-v" name="vertical" defaultValue={c.vertical} /></div>
          <div className="field"><label htmlFor="c-w">Website</label><input type="text" id="c-w" name="website" defaultValue={c.website} /></div>
          <div className="field"><label htmlFor="c-a">Address</label><input type="text" id="c-a" name="address" defaultValue={c.address} /></div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,140px),1fr))', gap: '0 12px' }}>
            <div className="field"><label htmlFor="c-p">Plan</label><select id="c-p" name="plan" defaultValue={c.plan}><option>Essentials</option><option>Signature</option><option>Multi-location</option></select></div>
            <div className="field"><label htmlFor="c-l">Locations</label><input type="number" id="c-l" name="locations" min={1} defaultValue={c.locations} /></div>
            <div className="field"><label htmlFor="c-f">Monthly ($)</label><input type="number" id="c-f" name="fee" min={0} defaultValue={c.monthly_fee} /></div>
          </div>
          <button className="btn pri">Save details</button>
        </form>
        <section className="card">
          <h2>Channel details</h2>
          <p className="muted sm" style={{ marginBottom: 8 }}>The one-line description the owner sees on each channel card.</p>
          {CHANNELS.map(ch => {
            const row = data.channels.find(x => x.kind === ch.kind)
            if (!row) return null
            return (
              <form key={ch.kind} className="field" onSubmit={e => { e.preventDefault(); run(supabase.from('channels').update({ detail: String(new FormData(e.currentTarget).get('d')) }).eq('id', row.id), `${ch.name} updated.`) }}>
                <label htmlFor={`ch-${ch.kind}`}>{ch.name}</label>
                <div className="inline"><input type="text" id={`ch-${ch.kind}`} name="d" defaultValue={row.detail} style={{ flex: 1 }} /><button className="btn">Save</button></div>
              </form>
            )
          })}
        </section>
      </div>
    </>
  )
}

function CheckRow({ k, onSave }: { k: Check; onSave: (k: Check, passing: boolean, issue: string) => void }) {
  const [issue, setIssue] = useState(k.issue)
  return (
    <li style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span><b>{k.label}</b> <span className="muted sm">{k.weight} pts</span></span>
        <span className={`pill ${k.passing ? 'ok' : 'bad'}`}>{k.passing ? 'Pass' : 'Needs work'}</span>
      </div>
      <div className="inline">
        <input type="text" value={issue} onChange={e => setIssue(e.target.value)} placeholder="What’s wrong, in plain English" aria-label={`Issue for ${k.label}`} style={{ flex: 1 }} />
        {k.passing
          ? <button className="btn" disabled={!issue.trim()} onClick={() => onSave(k, false, issue.trim())}>Flag</button>
          : <>
              {issue !== k.issue && <button className="btn" onClick={() => onSave(k, false, issue.trim())}>Save</button>}
              <button className="btn" onClick={() => { setIssue(''); onSave(k, true, '') }}>Mark passing</button>
            </>}
      </div>
    </li>
  )
}
