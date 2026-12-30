import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { firstOfMonth, monthName } from '../../lib/brand'
import type { Client, Query, SearchReport, Source } from '../../lib/types'
import { google } from '../../lib/api'
import type { GoogleMonth } from '../../lib/google'
import { ErrorBox, Loading } from '../../components/Shell'
import { METRICS, SearchFigures } from '../../components/SearchFigures'

type Nums = Pick<SearchReport, 'impressions' | 'clicks' | 'calls' | 'directions' | 'sessions' | 'forms'>
const lastMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return firstOfMonth(d) }
const blank = (client_id: string, month: string): SearchReport => ({
  id: '', client_id, month, impressions: 0, clicks: 0, calls: 0, directions: 0, sessions: 0, forms: 0,
  queries: [], sources: [], next_steps: [], summary: '', status: 'draft', sent_at: null,
})

// Plain text editors for the lists, one item per line, fields split by "|".
const qToText = (q: Query[]) => q.map(x => [x.q, x.clicks, x.impressions, x.position, x.prev_position].join(' | ')).join('\n')
const textToQ = (t: string): Query[] => t.split('\n').map(l => l.split('|').map(s => s.trim())).filter(p => p[0]).map(([q, c, i, p, pp]) => ({ q, clicks: +c || 0, impressions: +i || 0, position: +p || 0, prev_position: +pp || +p || 0 }))
const sToText = (s: Source[]) => s.map(x => `${x.label} | ${x.pct}`).join('\n')
const textToS = (t: string): Source[] => t.split('\n').map(l => l.split('|').map(s => s.trim())).filter(p => p[0]).map(([label, pct]) => ({ label, pct: +pct || 0 }))

function autoSummary(r: SearchReport, p?: SearchReport) {
  const m = monthName(r.month)
  const parts = [`In ${m}, ${r.clicks.toLocaleString()} people clicked through to your website from Google`]
  if (p) parts[0] += r.clicks >= p.clicks ? `, ${r.clicks - p.clicks} more than ${monthName(p.month)}` : `, ${p.clicks - r.clicks} fewer than ${monthName(p.month)}`
  parts[0] += '.'
  if (r.calls) parts.push(`${r.calls} people called straight from your Google listing.`)
  if (r.forms) parts.push(`${r.forms} filled out your contact form.`)
  const best = [...r.queries].sort((a, b) => (b.prev_position - b.position) - (a.prev_position - a.position))[0]
  if (best && best.prev_position - best.position >= 1) parts.push(`You moved up for “${best.q}”, now around spot ${Math.round(best.position)}.`)
  return parts.join(' ')
}

export default function Reports({ onChange }: { onChange: () => void }) {
  const toast = useToast()
  const clients = useData(async () => must(await supabase.from('clients').select('*').order('name')) as Client[], [])
  const [params] = useSearchParams()
  const [clientId, setClientId] = useState(params.get('client') ?? '')
  const [pulling, setPulling] = useState(false)
  const [notes, setNotes] = useState<string[]>([])
  const [month, setMonth] = useState(lastMonth())
  useEffect(() => { if (clients.data?.length && !clients.data.some(c => c.id === clientId)) setClientId(clients.data[0].id) }, [clients.data, clientId])

  const reps = useData(async () => {
    if (!clientId) return [] as SearchReport[]
    return must(await supabase.from('search_reports').select('*').eq('client_id', clientId).order('month', { ascending: false })) as SearchReport[]
  }, [clientId])

  const [r, setR] = useState<SearchReport | null>(null)
  const [qText, setQText] = useState(''), [sText, setSText] = useState(''), [nText, setNText] = useState('')
  useEffect(() => {
    if (!reps.data || !clientId) return
    setNotes([])
    const found = reps.data.find(x => x.month === month) ?? blank(clientId, month)
    setR(found); setQText(qToText(found.queries)); setSText(sToText(found.sources)); setNText(found.next_steps.join('\n'))
  }, [reps.data, month, clientId])

  if (clients.error) return <ErrorBox msg={clients.error} />
  if (!clients.data) return <Loading />
  if (!clients.data.length) return <div className="card empty">Add a client first.</div>

  const prev = reps.data?.find(x => x.month < month)
  const full = r && { ...r, queries: textToQ(qText), sources: textToS(sText), next_steps: nText.split('\n').map(s => s.trim()).filter(Boolean) }
  const words = r?.summary.split(/\s+/).filter(Boolean).length ?? 0

  const client = clients.data.find(c => c.id === clientId)
  const linked = !!(client?.ga_property_id || client?.gsc_site)
  const early = month >= firstOfMonth()

  /** Fills the form from Google. Anything Google can't answer keeps what's already typed. */
  async function pull() {
    setPulling(true); setNotes([])
    try {
      const g = await google<GoogleMonth>('month', { client_id: clientId, month })
      if (g.search) setQText(qToText(g.search.queries))
      if (g.analytics) setSText(sToText(g.analytics.sources))
      setR(x => x && { ...x, ...(g.search && { clicks: g.search.clicks, impressions: g.search.impressions }), ...(g.analytics && { sessions: g.analytics.sessions, forms: g.analytics.forms }) })
      setNotes(g.problems)
      if (g.search || g.analytics) toast('Filled in from Google. Check it, then save.')
    } catch (e) { setNotes([(e as Error).message]) }
    setPulling(false)
  }

  async function save(send: boolean) {
    if (!full) return
    if (send && METRICS.every(m => !full[m.k])) return toast('Enter this month’s numbers before sending.')
    const { id: _id, status: _s, sent_at: _a, ...row } = full
    const res = await supabase.from('search_reports').upsert(row, { onConflict: 'client_id,month' }).select('id').single()
    if (res.error) return toast(res.error.message)
    if (send) {
      const { error } = await supabase.rpc('send_search_report', { r: res.data.id })
      if (error) return toast(error.message)
    }
    toast(send ? 'Sent. The client now sees this on their Search page and in the audit.' : 'Draft saved.')
    reps.reload(); onChange()
  }

  return (
    <>
      <div className="head"><div><h1>Search reports</h1><p>Pull the month’s Google numbers, write the plain-English version, then send it to the client.</p></div>
        {r && <span className={`pill ${r.status === 'sent' ? 'ok' : 'fix'}`}>{r.status === 'sent' ? 'Sent to client' : r.id ? 'Draft' : 'Not started'}</span>}</div>
      <div className="inline" style={{ marginBottom: 14 }}>
        <select value={clientId} onChange={e => setClientId(e.target.value)} aria-label="Client" disabled={pulling}>{clients.data.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <input type="month" value={month.slice(0, 7)} onChange={e => e.target.value && setMonth(e.target.value + '-01')} aria-label="Month" disabled={pulling} />
      </div>
      {reps.error && <ErrorBox msg={reps.error} />}
      {r && full && (
        <div className="grid g2">
          <section className="card">
            <h2>Numbers from Google</h2>
            {linked
              ? <div className="row" style={{ marginBottom: 10 }}><button className="btn gold" disabled={pulling || month > firstOfMonth()} onClick={pull}>{pulling ? 'Asking Google…' : `Pull ${monthName(month)} from Google`}</button>
                  {early && <span className="muted sm">This month isn’t over, so these numbers will still change.</span>}</div>
              : <p className="sm" style={{ marginBottom: 10 }}><Link to={`/clients/${clientId}#google`} style={{ color: 'var(--gold)', fontWeight: 600 }}>Connect {client?.name ?? 'this client'}’s Google accounts</Link> to fill this in for you, or type the numbers.</p>}
            {notes.map(n => <p key={n} className="sm" role="status" style={{ marginBottom: 8, color: 'var(--warn)' }}>{n}</p>)}
            <p className="muted sm" style={{ marginBottom: 8 }}>Calls and direction requests come from Business Profile, under Performance. Type those in by hand for now.</p>
            <div className="tbl"><table><thead><tr><th>Google calls it</th><th className="n">{monthName(month, 'short')}</th><th className="n">{prev ? monthName(prev.month, 'short') : 'Before'}</th></tr></thead>
              <tbody>{METRICS.map(m => (
                <tr key={m.k}><td>{m.raw}<div className="muted sm">Client sees: {m.plain}</div></td>
                  <td className="n"><input type="number" min={0} value={r[m.k] as number} style={{ width: 90, textAlign: 'right' }} aria-label={m.raw}
                    onChange={e => setR({ ...r, [m.k as keyof Nums]: Number(e.target.value) || 0 })} /></td>
                  <td className="n">{prev ? (prev[m.k] as number).toLocaleString() : '—'}</td></tr>
              ))}</tbody></table></div>
            <div className="field" style={{ marginTop: 14 }}><label htmlFor="r-q">Top searches</label>
              <textarea id="r-q" rows={5} value={qText} onChange={e => setQText(e.target.value)} placeholder="family law attorney near me | 41 | 2310 | 4.8 | 5.1" />
              <span className="muted sm">One per line: search | clicks | impressions | position | last month’s position</span></div>
            <div className="field"><label htmlFor="r-s">Where visitors came from</label>
              <textarea id="r-s" rows={4} value={sText} onChange={e => setSText(e.target.value)} placeholder="Google search | 46" />
              <span className="muted sm">One per line: source | percent</span></div>
          </section>
          <section className="card">
            <h2>Plain-English summary</h2>
            <div className="field"><label htmlFor="r-sum">What the client reads first. Edit anything.</label>
              <textarea id="r-sum" rows={8} style={{ resize: 'vertical', lineHeight: 1.5 }} value={r.summary} onChange={e => setR({ ...r, summary: e.target.value })} />
              <span className="muted sm">{words} words. Aim for under 90. <button className="linkbtn" style={{ color: 'var(--gold)' }} onClick={() => setR({ ...r, summary: autoSummary(full, prev) })}>Write a draft from the numbers</button></span></div>
            <div className="field"><label htmlFor="r-n">What we’re doing next</label>
              <textarea id="r-n" rows={3} value={nText} onChange={e => setNText(e.target.value)} placeholder="One step per line" /></div>
            <div className="row">
              <button className="btn pri" onClick={() => save(true)}>{r.status === 'sent' ? 'Update what the client sees' : 'Approve and send to client'}</button>
              <button className="btn" onClick={() => save(false)}>Save draft</button>
            </div>
            <h3 style={{ margin: '22px 0 10px' }}>How the client’s page will look</h3>
            <SearchFigures now={full} prev={prev} />
          </section>
        </div>
      )}
    </>
  )
}
