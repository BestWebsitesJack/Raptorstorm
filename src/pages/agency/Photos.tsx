import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { shortDate } from '../../lib/brand'
import { PLACES, photoError, placeName, savePhoto, saveZip, together, withLinks, type ClientText, type Photo, type Place, type Sent } from '../../lib/photos'
import type { BrandKit, Profile } from '../../lib/types'
import { Logo } from '../../components/Logo'
import { ErrorBox, Loading } from '../../components/Shell'
import { Pic } from '../client/Photos'

const TABS: [Photo['status'], string][] = [['new', 'New'], ['used', 'Used'], ['aside', 'Set aside']]
const WANTS = { anywhere: 'Anywhere you like', website: 'For their website', google: 'For their Google profile', social: 'For Facebook and Instagram' }
type KitLogo = Pick<BrandKit, 'client_id' | 'name' | 'logo_url' | 'primary_color' | 'accent_color' | 'head_font'>

export default function Photos({ clients, onChange }: { clients: { id: string; name: string }[]; onChange: () => void }) {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const client = params.get('client') ?? ''
  const [tab, setTab] = useState<Photo['status']>('new')
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState('')
  const { data, error, reload } = useData(async () => {
    let q = supabase.from('client_photos').select('*').eq('status', tab).order('created_at', { ascending: false }).limit(200)
    let w = supabase.from('client_texts').select('*').eq('status', tab).order('created_at', { ascending: false }).limit(200)
    if (client) { q = q.eq('client_id', client); w = w.eq('client_id', client) }
    const [rows, texts, kits, people] = await Promise.all([q, w, supabase.from('brand_kits').select('client_id,name,logo_url,primary_color,accent_color,head_font'), supabase.from('profiles').select('*')])
    return { tab, client, sets: together(await withLinks(must(rows) as Photo[]), must(texts) as ClientText[]), kits: must(kits) as KitLogo[], people: must(people) as Profile[] }
  }, [tab, client])
  if (error) return <ErrorBox msg={photoError(error)} />

  const cname = (id: string) => clients.find(c => c.id === id)?.name ?? 'Client'
  const show = (t: Photo['status'], c: string) => { setChosen(new Set()); setTab(t); setParams(c ? { client: c } : {}, { replace: true }) }
  const toggle = (ids: string[], on: boolean) => setChosen(s => { const n = new Set(s); ids.forEach(i => (on ? n.add(i) : n.delete(i))); return n })

  async function act(work: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(true)
    const { error } = await work()
    setBusy(false)
    if (error) return toast(photoError(error.message))
    toast(ok); setChosen(new Set()); reload(); onChange()
  }
  async function download(work: () => Promise<void>) {
    setBusy(true)
    try { await work() } catch (e) { toast(`That didn’t download: ${(e as Error).message}`) }
    setBusy(false); setStep('')
  }
  const zipUp = (sets: Sent<Photo>[]) => download(() => saveZip(sets, cname, setStep))
  async function describe(p: Photo, description: string) {
    if (description === p.description) return
    const { error } = await supabase.from('client_photos').update({ description }).eq('id', p.id)
    if (error) return toast(photoError(error.message))
    p.description = description
    toast('Description saved.')
  }
  async function copyWords(t: ClientText) {
    try { await navigator.clipboard.writeText(t.body); toast('Wording copied.') } catch { toast('Couldn’t copy. Your browser blocked it.') }
  }
  const askText = `Hi! Got new photos of your work, your team or your place, or want to change the wording on your website? Send it to us here and we'll take care of it:\n\n${window.location.origin}/photos\n\nSign in, choose your photos or type the new wording, then tap Send.`
  async function copyAsk() {
    try { await navigator.clipboard.writeText(askText); toast('Message copied. Paste it into a text or email to your client.') }
    catch { toast('Couldn’t copy. Your browser blocked it.') }
  }

  const loaded = data && data.tab === tab && data.client === client ? data : null
  return (
    <>
      <div className="head">
        <div><h1>Photos and wording</h1><p>What your clients sent, newest first. Download it, put it where it belongs, then mark it used so the client knows.</p></div>
        <button className="btn" onClick={copyAsk}>Copy a message to send clients</button>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="chips" style={{ marginBottom: 0 }}>{TABS.map(([k, l]) => <button key={k} className={`chip${tab === k ? ' on' : ''}`} aria-pressed={tab === k} onClick={() => show(k, client)}>{l}</button>)}</div>
        <div className="inline"><select aria-label="Client" value={client} onChange={e => show(tab, e.target.value)}>
          <option value="">All clients</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></div>
      </div>
      {loaded && loaded.sets.length > 1 && (
        <div className="row" style={{ marginBottom: 14 }}><button className="btn" disabled={busy} onClick={() => zipUp(loaded.sets)}>Download everything below as a zip</button>
          <span className="muted sm">{client ? 'Photos, descriptions and wording together' : 'One folder per client'}</span></div>
      )}
      <p className="sm" role="status" style={{ marginBottom: step ? 12 : 0 }}>{step}</p>
      {!loaded ? <Loading /> : !loaded.sets.length ? (
        <div className="card empty">{tab === 'new' ? `Nothing new${client ? ` from ${cname(client)}` : ''}. When a client sends some, they show up here with the client’s name.` : 'Nothing here yet.'}</div>
      ) : (
        <div className="grid">{loaded.sets.map(f => {
          const b = f.photos, ids = b.map(p => p.id), on = b.filter(p => chosen.has(p.id))
          const list = on.length ? on : b, first = b[0], many = list.length === 1 ? 'photo' : `${list.length} photos`
          const kit = loaded.kits.find(k => k.client_id === f.client_id), who = loaded.people.find(p => p.id === f.uploaded_by)
          return (
            <section className="card" key={f.id} aria-label={`From ${cname(f.client_id)}`}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <Link to={`/clients/${f.client_id}`} className="cname" style={{ textDecoration: 'none' }}>{kit && <Logo kit={kit} size={36} />}<span className="pname">{cname(f.client_id)}</span></Link>
                <span className="muted sm">{shortDate(f.created_at)} · {who?.role === 'staff' ? 'added by your team' : `sent by ${who?.full_name || who?.email || 'the owner'}`}</span>
              </div>
              {first && <p className="sm" style={{ marginTop: 8 }}><b>{WANTS[first.goes_on]}</b></p>}
              {first?.note && <p style={{ marginTop: 4 }}>“{first.note}”</p>}
              {b.length > 0 && <ul className="pgrid roomy">{b.map((p, i) => (
                <li key={p.id} className={chosen.has(p.id) ? 'chosen' : ''}>
                  <a href={p.full} target="_blank" rel="noreferrer"><Pic src={p.thumb} name={p.description || `Photo ${i + 1} from ${cname(p.client_id)}`} /></a>
                  <div className="pcap"><label><input type="checkbox" checked={chosen.has(p.id)} onChange={e => toggle([p.id], e.target.checked)} /> Select</label><button className="linkbtn" disabled={busy} aria-label={`Download photo ${i + 1}`} onClick={() => download(() => savePhoto(p, cname(p.client_id)))}>Download</button></div>
                  <textarea key={p.description} rows={2} maxLength={500} defaultValue={p.description} aria-label={`Description of photo ${i + 1}`} placeholder="Description or alt text" onBlur={e => describe(p, e.target.value.trim())} />
                  {p.used_on.length > 0 && <div className="pcap sm muted">{p.used_on.map(placeName).join(', ')}</div>}
                </li>
              ))}</ul>}
              {b.length > 0 && <div className="row">
                <button className="btn pri" disabled={busy} onClick={() => zipUp([{ ...f, photos: list }])}>Download {many} as a zip</button>
                <select className="yearsel" aria-label="Mark as used on" value="" disabled={busy} onChange={e => {
                  const place = e.target.value as Place
                  act(() => supabase.rpc('use_client_photos', { ids: list.map(p => p.id), place }), `Marked as used. ${cname(f.client_id)} sees it in their feed.`)
                }}>
                  <option value="" disabled>Mark {many} used on…</option>{PLACES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                {tab === 'new' && <button className="btn" disabled={busy} onClick={() => act(() => supabase.from('client_photos').update({ status: 'aside' }).in('id', list.map(p => p.id)), 'Set aside. The client sees “Saved for later”.')}>Set aside</button>}
                {tab === 'aside' && <button className="btn" disabled={busy} onClick={() => act(() => supabase.from('client_photos').update({ status: 'new' }).in('id', list.map(p => p.id)), 'Moved back to New.')}>Move back to New</button>}
                {b.length > 1 && on.length > 0 && <button className="linkbtn" style={{ color: 'var(--muted)' }} onClick={() => toggle(ids, false)}>Clear selection</button>}
              </div>}
              {f.texts.map(t => (
                <div className="words" key={t.id}>
                  <b>New wording for {t.page || 'their website'}</b><p>{t.body}</p>
                  <div className="row">
                    <button className="btn" onClick={() => copyWords(t)}>Copy wording</button>
                    {tab !== 'used' && <button className="btn" disabled={busy} onClick={() => act(() => supabase.rpc('finish_client_text', { t: t.id }), `Done. ${cname(f.client_id)} sees it in their feed.`)}>It’s live, tell the client</button>}
                    {tab !== 'used' && <button className="btn" disabled={busy} onClick={() => act(() => supabase.from('client_texts').update({ status: tab === 'new' ? 'aside' : 'new' }).eq('id', t.id), tab === 'new' ? 'Set aside. The client sees “Saved for later”.' : 'Moved back to New.')}>{tab === 'new' ? 'Set aside' : 'Move back to New'}</button>}
                  </div>
                </div>
              ))}
            </section>
          )
        })}</div>
      )}
    </>
  )
}
