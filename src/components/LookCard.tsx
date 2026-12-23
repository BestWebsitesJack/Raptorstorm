import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { must, useData } from '../lib/useData'
import { useToast } from '../lib/toast'
import { hx } from '../lib/brand'
import { suggest } from '../lib/color'
import { logoPng, readLogo, shotColors, shrinkShot, type LogoArt } from '../lib/image'
import type { SiteFacts } from '../lib/siteParse'
import type { BrandKit, Client } from '../lib/types'
import { Logo } from './Logo'

type Shot = 'desktop' | 'mobile'
type Edits = { primary_color: string; accent_color: string; phone: string; tagline: string; address: string }
const START = { primary: '#1A2744', accent: '#B8860B' }
const HEX = /^#[0-9a-f]{6}$/i
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

class PullError extends Error { constructor(public code: string, message: string) { super(message) } }

async function ask(clientId: string, want: 'brand' | Shot): Promise<Response> {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/site-look', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: JSON.stringify({ client_id: clientId, want }),
  })
  if (res.ok && !res.headers.get('content-type')?.startsWith('text/html')) return res
  const e = await res.json().catch(() => null) as { code?: string; message?: string } | null
  throw new PullError(e?.code ?? 'offline', e?.message ?? 'The website reader isn’t running here. It works on the live site.')
}

/** Cloudflare's free plan allows one picture every 10 seconds, so wait and retry when it says it's busy. */
async function takeShot(clientId: string, kind: Shot): Promise<Blob> {
  for (let i = 0; ; i++) {
    try { return await (await ask(clientId, kind)).blob() }
    catch (e) { if (i >= 3 || !(e instanceof PullError) || e.code !== 'busy') throw e; await wait(11_000) }
  }
}

/** Staff card on a client's page: their real logo, colors and website pictures. */
export default function LookCard({ client, onSaved }: { client: Client; onSaved: () => void }) {
  const toast = useToast()
  const { data: kit, error, reload } = useData(async () => must(await supabase.from('brand_kits').select('*').eq('client_id', client.id).single()) as BrandKit, [client.id])
  const [edits, setEdits] = useState<Edits | null>(null)
  const [logos, setLogos] = useState<LogoArt[]>([])
  const [pick, setPick] = useState<LogoArt | null>(null)
  const [shots, setShots] = useState<Partial<Record<Shot, Blob>>>({})
  const [swatches, setSwatches] = useState<string[]>([])
  const [step, setStep] = useState('')
  const [errs, setErrs] = useState<string[]>([])
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  if (error) return <section className="card"><h2>Their look</h2><p className="err" role="alert">{error}</p></section>
  if (!kit) return <section className="card"><h2>Their look</h2><p className="muted">Loading…</p></section>

  const saved: Edits = { primary_color: kit.primary_color, accent_color: kit.accent_color, phone: kit.phone, tagline: kit.tagline, address: client.address }
  const v = edits ?? saved
  const set = (k: keyof Edits, x: string) => setEdits(e => ({ ...(e ?? saved), [k]: x }))
  const dirty = !!pick || !!shots.desktop || !!shots.mobile || (Object.keys(saved) as (keyof Edits)[]).some(k => v[k].trim() !== saved[k])
  const untouched = kit.primary_color.toUpperCase() === START.primary && kit.accent_color.toUpperCase() === START.accent

  function useLogo(art: LogoArt, extra: string[] = []) {
    setPick(art)
    const colors = [...new Set([...art.look.colors, ...extra])]
    if (colors.length) offerColors(colors)
  }
  function offerColors(colors: string[]) {
    setSwatches(colors)
    const s = suggest(colors)
    // Only fill colors in for a kit nobody has set up yet. Otherwise they're offered as swatches.
    if (s && untouched) setEdits(e => ({ ...(e ?? saved), primary_color: s.primary, accent_color: s.accent }))
  }

  async function pull() {
    setErrs([]); setStep('Reading their website…')
    const problems: string[] = []
    let colored = false
    try {
      const facts = await (await ask(client.id, 'brand')).json() as SiteFacts
      const arts = (await Promise.all(facts.logos.map(l => readLogo(l).catch(() => null)))).filter((a): a is LogoArt => !!a)
      if (!live.current) return
      setLogos(arts)
      // Never replace something that's already filled in.
      setEdits(e => { const b = e ?? saved; return { ...b, phone: b.phone || facts.phone, tagline: b.tagline || facts.tagline, address: b.address || facts.address } })
      if (arts[0]) { useLogo(arts[0], facts.themeColor ? [facts.themeColor] : []); colored = arts[0].look.colors.length > 0 || !!facts.themeColor }
      else problems.push('No logo found on their home page. Upload it below.')
    } catch (e) { problems.push((e as Error).message) }
    for (const kind of ['desktop', 'mobile'] as const) {
      if (!live.current) return
      setStep(kind === 'desktop' ? 'Taking a picture of their website…' : 'Taking the phone version, about 15 seconds…')
      try {
        const b = await takeShot(client.id, kind)
        if (!live.current) return
        setShots(s => ({ ...s, [kind]: b }))
        // A white or missing logo says nothing about color, so read the website itself.
        if (kind === 'desktop' && !colored) offerColors(await shotColors(b).catch(() => []))
      }
      catch (e) {
        problems.push((e as Error).message)
        if (e instanceof PullError && ['shots_setup', 'offline', 'auth', 'website', 'setup'].includes(e.code)) break
      }
    }
    if (live.current) { setErrs([...new Set(problems)]); setStep('') }
  }

  async function uploadLogo(f?: File) {
    if (!f) return
    setErrs([])
    if (f.size > 5 * 1024 * 1024) return setErrs(['That logo is over 5 MB.'])
    try {
      const src = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(f) })
      const art = await readLogo(src)
      setLogos(l => [art, ...l]); useLogo(art)
    } catch { setErrs(['That logo couldn’t be opened. Try a PNG, JPG or SVG.']) }
  }
  async function uploadShot(kind: Shot, f?: File) {
    if (!f) return
    setErrs([])
    try { const b = await shrinkShot(f, kind); setShots(s => ({ ...s, [kind]: b })) } catch { setErrs(['That picture couldn’t be opened. Try a PNG or JPG.']) }
  }

  const put = async (bucket: string, name: string, blob: Blob) => {
    const path = `${client.id}/${name}-${Date.now()}.${blob.type.split('/')[1].replace('jpeg', 'jpg')}`
    const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: blob.type })
    if (error) throw new Error(/bucket not found/i.test(error.message) ? 'The database isn’t ready for website pictures. Run 20261223000000_site_look.sql in the Supabase SQL Editor.' : error.message)
    return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
  }
  const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message) }

  async function save() {
    if (!HEX.test(v.primary_color) || !HEX.test(v.accent_color)) return setErrs(['Colors must look like #1A2744.'])
    setErrs([]); setStep('Saving…')
    try {
      const row: Partial<Client> = {}
      if (shots.desktop) row.site_shot_url = await put('sites', 'desktop', shots.desktop)
      if (shots.mobile) row.site_shot_mobile_url = await put('sites', 'phone', shots.mobile)
      if (shots.desktop || shots.mobile) row.site_shot_at = new Date().toISOString()
      if (v.address.trim() !== client.address) row.address = v.address.trim()
      const k: Partial<BrandKit> = { primary_color: v.primary_color.toUpperCase(), accent_color: v.accent_color.toUpperCase(), phone: v.phone.trim(), tagline: v.tagline.trim() }
      if (pick) k.logo_url = await put('logos', 'logo', await logoPng(pick, v.primary_color))
      check(await supabase.from('brand_kits').update(k).eq('client_id', client.id))
      if (Object.keys(row).length) check(await supabase.from('clients').update(row).eq('id', client.id))
      // Clear out the pictures these replaced.
      const old = ([['desktop', client.site_shot_url], ['mobile', client.site_shot_mobile_url]] as const).filter(([s]) => shots[s]).map(([, u]) => u?.split('/sites/')[1]).filter((p): p is string => !!p)
      if (old.length) await supabase.storage.from('sites').remove(old)
      setEdits(null); setPick(null); setLogos([]); setShots({}); setSwatches([])
      toast(`Saved. ${client.name}’s app now has their own look.`)
      reload(); onSaved()
    } catch (e) { setErrs([(e as Error).message]) }
    setStep('')
  }
  function discard() { setEdits(null); setPick(null); setLogos([]); setShots({}); setSwatches([]); setErrs([]) }

  const busy = !!step
  return (
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <div><h2 style={{ marginBottom: 2 }}>Their look</h2><p className="muted sm">Their own logo, colors and website pictures, used all through their app.</p></div>
        <button className="btn gold" disabled={busy || !client.website} onClick={pull}>{busy && step !== 'Saving…' ? 'Working…' : client.site_shot_url ? 'Refresh from their website' : 'Pull from their website'}</button>
      </div>
      {!client.website && <p className="muted sm" style={{ marginBottom: 12 }}>Add their website under Details first, and this can fill most of it in for you.</p>}
      <p className="sm" role="status" style={{ marginBottom: step ? 12 : 0 }}>{step}</p>
      {errs.map(e => <p key={e} className="err" role="alert" style={{ marginBottom: 10 }}>{e}</p>)}
      <div className="look">
        <div>
          <div className="field"><b className="sm">Logo</b>
            {logos.length > 0 ? (
              <div className="logopicks" role="group" aria-label="Choose a logo">
                {logos.map((l, i) => <button type="button" key={i} aria-pressed={pick === l} aria-label={`Logo option ${i + 1}`} onClick={() => useLogo(l)} style={l.look.light ? { background: hx(v.primary_color, '#333333') } : undefined}><Art art={l} /></button>)}
              </div>
            ) : <div><Logo kit={kit} size={56} /></div>}
            {pick?.look.light && <span className="muted sm">This logo is white, so it’s saved on their primary color.</span>}
            <label className="linkbtn file">Upload a logo<input type="file" className="vh" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={busy} onChange={e => { uploadLogo(e.target.files?.[0]); e.target.value = '' }} /></label>
          </div>
          {([['primary_color', 'Primary color'], ['accent_color', 'Accent color']] as const).map(([k, l]) => (
            <div className="field" key={k}><label htmlFor={`l-${k}`}>{l}</label>
              <div className="row" style={{ gap: 8 }}>
                <div className="sw" style={{ width: 150 }}><input type="color" aria-label={`Pick ${l.toLowerCase()}`} value={hx(v[k], '#000000')} onChange={e => set(k, e.target.value.toUpperCase())} /><input type="text" id={`l-${k}`} value={v[k]} onChange={e => set(k, e.target.value)} /></div>
                {swatches.map(c => <button type="button" key={c} className="swatch" style={{ background: c }} title={c} aria-label={`Use ${c} as ${l.toLowerCase()}`} onClick={() => set(k, c)} />)}
              </div>
            </div>
          ))}
          {([['phone', 'Main phone'], ['tagline', 'Tagline'], ['address', 'Address']] as const).map(([k, l]) => (
            <div className="field" key={k}><label htmlFor={`l-${k}`}>{l}</label><input type="text" id={`l-${k}`} value={v[k]} onChange={e => set(k, e.target.value)} /></div>
          ))}
        </div>
        <div>
          <b className="sm">Website pictures</b>
          <div className="shotpair">
            <ShotBox kind="desktop" label="Computer" blob={shots.desktop} url={client.site_shot_url} busy={busy} onFile={uploadShot} />
            <ShotBox kind="mobile" label="Phone" blob={shots.mobile} url={client.site_shot_mobile_url} busy={busy} onFile={uploadShot} />
          </div>
          {client.site_shot_at && <p className="muted sm">Last updated {new Date(client.site_shot_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>}
        </div>
      </div>
      <div className="row"><button className="btn pri" disabled={!dirty || busy} onClick={save}>{step === 'Saving…' ? step : 'Save their look'}</button>
        {dirty && <button className="btn" disabled={busy} onClick={discard}>Discard</button>}
        <span className="muted sm">{dirty ? 'Nothing changes for the client until you save.' : ''}</span></div>
    </section>
  )
}

function Art({ art }: { art: LogoArt }) {
  const [src] = useState(() => art.canvas.toDataURL())
  return <img src={src} alt="" />
}

function ShotBox({ kind, label, blob, url, busy, onFile }: { kind: Shot; label: string; blob?: Blob; url?: string; busy: boolean; onFile: (k: Shot, f?: File) => void }) {
  const [local, setLocal] = useState('')
  useEffect(() => {
    if (!blob) return setLocal('')
    const u = URL.createObjectURL(blob); setLocal(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  const src = local || url
  return (
    <div className={`shotbox ${kind}`}>
      <div className="pic">{src ? <img src={src} alt={`Their website, ${label.toLowerCase()} version`} /> : <span className="muted sm">None yet</span>}</div>
      <label className="linkbtn file">{label}: {src ? 'replace' : 'upload'}<input type="file" className="vh" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => { onFile(kind, e.target.files?.[0]); e.target.value = '' }} /></label>
    </div>
  )
}
