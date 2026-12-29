import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { shortDate } from '../../lib/brand'
import { PLACES, batches, photoError, placeName, savePhoto, withLinks, type Photo, type Place } from '../../lib/photos'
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
  const { data, error, reload } = useData(async () => {
    let q = supabase.from('client_photos').select('*').eq('status', tab).order('created_at', { ascending: false }).limit(200)
    if (client) q = q.eq('client_id', client)
    const [rows, kits, people] = await Promise.all([q, supabase.from('brand_kits').select('client_id,name,logo_url,primary_color,accent_color,head_font'), supabase.from('profiles').select('*')])
    return { tab, client, photos: await withLinks(must(rows) as Photo[]), kits: must(kits) as KitLogo[], people: must(people) as Profile[] }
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
  async function download(list: Photo[]) {
    setBusy(true)
    try { for (const [i, p] of list.entries()) await savePhoto(p, `${cname(p.client_id).replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')}-${shortDate(p.created_at).replace(' ', '-')}-${i + 1}`) }
    catch (e) { toast(`A photo didn’t download: ${(e as Error).message}`) }
    setBusy(false)
  }
  const askText = `Hi! Got any recent photos of your work, your team or your place? Send them to us here and we'll put them on your website and Google profile:\n\n${window.location.origin}/photos\n\nSign in, tap Choose photos, pick as many as you like, then tap Send.`
  async function copyAsk() {
    try { await navigator.clipboard.writeText(askText); toast('Message copied. Paste it into a text or email to your client.') }
    catch { toast('Couldn’t copy. Your browser blocked it.') }
  }

  const loaded = data && data.tab === tab && data.client === client ? data : null
  return (
    <>
      <div className="head">
        <div><h1>Photos</h1><p>Photos your clients sent, newest first. Download them, put them where they belong, then mark them used so the client knows.</p></div>
        <button className="btn" onClick={copyAsk}>Copy a message asking for photos</button>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="chips" style={{ marginBottom: 0 }}>{TABS.map(([k, l]) => <button key={k} className={`chip${tab === k ? ' on' : ''}`} aria-pressed={tab === k} onClick={() => show(k, client)}>{l}</button>)}</div>
        <div className="inline"><select aria-label="Client" value={client} onChange={e => show(tab, e.target.value)}>
          <option value="">All clients</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></div>
      </div>
      {!loaded ? <Loading /> : !loaded.photos.length ? (
        <div className="card empty">{tab === 'new' ? `No new photos${client ? ` from ${cname(client)}` : ''}. When a client sends some, they show up here with the client’s name.` : 'Nothing here yet.'}</div>
      ) : (
        <div className="grid">{batches(loaded.photos).map(b => {
          const f = b[0], ids = b.map(p => p.id), on = b.filter(p => chosen.has(p.id))
          const list = on.length ? on : b, many = list.length === 1 ? 'photo' : `${list.length} photos`
          const kit = loaded.kits.find(k => k.client_id === f.client_id), who = loaded.people.find(p => p.id === f.uploaded_by)
          return (
            <section className="card" key={f.batch_id} aria-label={`Photos from ${cname(f.client_id)}`}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <Link to={`/clients/${f.client_id}`} className="cname" style={{ textDecoration: 'none' }}>{kit && <Logo kit={kit} size={36} />}<span className="pname">{cname(f.client_id)}</span></Link>
                <span className="muted sm">{shortDate(f.created_at)} · {who?.role === 'staff' ? 'added by your team' : `sent by ${who?.full_name || who?.email || 'the owner'}`}</span>
              </div>
              <p className="sm" style={{ marginTop: 8 }}><b>{WANTS[f.goes_on]}</b></p>
              {f.note && <p style={{ marginTop: 4 }}>“{f.note}”</p>}
              <ul className="pgrid">{b.map((p, i) => (
                <li key={p.id} className={chosen.has(p.id) ? 'chosen' : ''}>
                  <a href={p.full} target="_blank" rel="noreferrer"><Pic src={p.thumb} name={`Photo ${i + 1} from ${cname(p.client_id)}`} /></a>
                  <div className="pcap"><label><input type="checkbox" checked={chosen.has(p.id)} onChange={e => toggle([p.id], e.target.checked)} /> Select</label></div>
                  {p.used_on.length > 0 && <div className="pcap sm muted">{p.used_on.map(placeName).join(', ')}</div>}
                </li>
              ))}</ul>
              <div className="row">
                <button className="btn pri" disabled={busy} onClick={() => download(list)}>Download {many}</button>
                <select className="yearsel" aria-label="Mark as used on" value="" disabled={busy} onChange={e => {
                  const place = e.target.value as Place
                  act(() => supabase.rpc('use_client_photos', { ids: list.map(p => p.id), place }), `Marked as used. ${cname(f.client_id)} sees it in their feed.`)
                }}>
                  <option value="" disabled>Mark {many} used on…</option>{PLACES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                {tab === 'new' && <button className="btn" disabled={busy} onClick={() => act(() => supabase.from('client_photos').update({ status: 'aside' }).in('id', list.map(p => p.id)), 'Set aside. The client sees “Saved for later”.')}>Set aside</button>}
                {tab === 'aside' && <button className="btn" disabled={busy} onClick={() => act(() => supabase.from('client_photos').update({ status: 'new' }).in('id', list.map(p => p.id)), 'Moved back to New.')}>Move back to New</button>}
                {b.length > 1 && on.length > 0 && <button className="linkbtn" style={{ color: 'var(--muted)' }} onClick={() => toggle(ids, false)}>Clear selection</button>}
              </div>
            </section>
          )
        })}</div>
      )}
    </>
  )
}
