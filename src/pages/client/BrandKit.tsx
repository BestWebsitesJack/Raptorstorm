import { useEffect, useState } from 'react'
import { useClientCtx } from './context'
import { FONTS, KIT_FIELDS, diff, hx } from '../../lib/brand'
import type { BrandKit as Kit } from '../../lib/types'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import { Logo } from '../../components/Logo'
import { PSig, PWeb } from '../../components/Previews'

const label = (k: string) => KIT_FIELDS.find(f => f[0] === k)?.[1] ?? k

export default function BrandKit() {
  const { data, reload, asStaff } = useClientCtx()
  const toast = useToast()
  const [b, setB] = useState<Kit>(data.kit)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => setB(data.kit), [data.kit])

  const changes = diff(b, data.kit)
  const unsent = changes.length > 0 && !asStaff

  // Warn before unsent edits are lost: closing the tab, or following a link in the app.
  useEffect(() => {
    if (!unsent) return
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault() }
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]')
      if (a && !window.confirm('You have brand kit changes you haven’t sent. Leave without sending them?')) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', onClick, true)
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', onClick, true) }
  }, [unsent])
  const set = (k: keyof Kit, v: string) => setB(prev => ({ ...prev, [k]: v }))

  async function upload(file: File | undefined) {
    if (!file) return
    setErr('')
    if (file.size > 1.5 * 1024 * 1024) return setErr('That file is over 1.5 MB.')
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setErr('Use a PNG, JPG or WebP file.')
    const path = `${data.client.id}/${Date.now()}-${file.name.replace(/[^\w.-]/g, '_')}`
    const { error } = await supabase.storage.from('logos').upload(path, file, { contentType: file.type })
    if (error) return setErr(error.message)
    set('logo_url', supabase.storage.from('logos').getPublicUrl(path).data.publicUrl)
  }

  async function send() {
    setBusy(true); setErr('')
    const payload = Object.fromEntries(changes.map(([k]) => [k, b[k]]))
    const { error } = await supabase.rpc('submit_brand_kit', { c: data.client.id, changes: payload })
    setBusy(false)
    if (error) return setErr(error.message)
    toast('Sent. Your Best Websites team will review and roll it out, usually the same day.')
    reload()
  }

  return (
    <>
      <div className="head"><div><h1>Brand kit</h1><p>Change it once here. Your Best Websites team reviews it, then it rolls out to your website, Google, social, email signatures and print.</p></div></div>
      {asStaff && <div className="banner"><span>You’re previewing the owner’s brand kit. You can try edits to see the preview, but sending is turned off here.</span></div>}
      {!data.pending.brand_pending && data.pending.brand_returned_note && (
        <div className="banner"><span><b>About your last request:</b> {data.pending.brand_returned_note} You can change it and send it again.</span></div>
      )}
      {data.pending.brand_pending && (
        <div className="banner"><span><b>Waiting for review:</b> {data.pending.brand_fields.map(label).join(', ').toLowerCase()} sent to your team. Sending again replaces that request.</span></div>
      )}
      <div className="grid g2">
        <section className="card">
          <div className="field">
            <b className="sm">Logo</b>
            <div className="upl">
              <Logo kit={b} size={56} />
              <div>
                <label className="btn" htmlFor="f-logo" style={{ minHeight: 40, marginBottom: 6 }}>Upload logo</label>
                <input type="file" id="f-logo" className="vh" accept="image/png,image/jpeg,image/webp" onChange={e => upload(e.target.files?.[0])} />
                <div className="muted sm">PNG, JPG or WebP, under 1.5 MB. {b.logo_url && <button className="linkbtn" style={{ color: 'var(--gold)' }} onClick={() => set('logo_url', '')}>Use the monogram instead</button>}</div>
              </div>
            </div>
          </div>
          <div className="field"><label htmlFor="f-name">Business name</label><input type="text" id="f-name" value={b.name} onChange={e => set('name', e.target.value)} /></div>
          <div className="field"><label htmlFor="f-tagline">Tagline</label><input type="text" id="f-tagline" value={b.tagline} onChange={e => set('tagline', e.target.value)} /></div>
          <div className="field">
            <label>Colors</label>
            <div className="colors">
              {([['primary_color', 'Primary'], ['accent_color', 'Accent'], ['bg_color', 'Background']] as const).map(([k, l]) => (
                <div key={k}>
                  <div className="muted sm" style={{ marginBottom: 4 }}>{l}</div>
                  <div className="sw">
                    <input type="color" value={hx(b[k], '#000000')} aria-label={`${l} color`} onChange={e => set(k, e.target.value.toUpperCase())} />
                    <input type="text" value={b[k]} aria-label={`${l} hex`} onChange={e => set(k, e.target.value)} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,180px),1fr))', gap: 12 }}>
            {([['head_font', 'Headline font'], ['body_font', 'Text font']] as const).map(([k, l]) => (
              <div className="field" key={k}><label htmlFor={`f-${k}`}>{l}</label>
                <select id={`f-${k}`} value={b[k]} onChange={e => set(k, e.target.value)}>{FONTS.map(f => <option key={f}>{f}</option>)}</select>
              </div>
            ))}
          </div>
          <div className="field"><label htmlFor="f-phone">Main phone</label><input type="text" id="f-phone" value={b.phone} onChange={e => set('phone', e.target.value)} /></div>
          {(b.voice_do.length > 0 || b.voice_avoid.length > 0) && (
            <div className="field"><label>Brand voice</label>
              <div className="voice">
                <div><b>We sound</b><ul>{b.voice_do.map(v => <li key={v}>{v}</li>)}</ul></div>
                <div><b>We avoid</b><ul>{b.voice_avoid.map(v => <li key={v}>{v}</li>)}</ul></div>
              </div>
            </div>
          )}
          {err && <p className="err" role="alert" style={{ marginBottom: 10 }}>{err}</p>}
          <div className="row" style={{ marginTop: 6 }}>
            <button className="btn gold" disabled={!changes.length || busy || asStaff} onClick={send}>{busy ? 'Sending…' : 'Send to my team'}</button>
            <button className="btn" disabled={!changes.length} onClick={() => setB(data.kit)}>Undo my edits</button>
            <span className="muted sm">{asStaff ? 'Sending is off while previewing' : changes.length ? `${changes.length} unsent ${changes.length > 1 ? 'changes' : 'change'}` : 'No unsent changes'}</span>
          </div>
        </section>
        <section className="sticky">
          <div className="mock-label"><h3>Live preview</h3><span className="muted sm">Updates as you type</span></div>
          <div className="grid" style={{ gap: 14 }}><PWeb b={b} client={data.client} /><PSig b={b} client={data.client} /></div>
        </section>
      </div>
    </>
  )
}
