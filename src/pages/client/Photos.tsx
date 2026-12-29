import { useEffect, useState, type FormEvent } from 'react'
import { useClientCtx } from './context'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { shortDate } from '../../lib/brand'
import { GOES_ON, PHOTO_TYPES, photoError, placeName, removePhoto, sendPhoto, together, withLinks, type ClientText, type GoesOn, type Photo, type ShownPhoto } from '../../lib/photos'

const MAX_AT_ONCE = 30
type Picked = { key: string; file: File; url: string; description: string; problem?: string }

export default function Photos() {
  const { data, asStaff } = useClientCtx()
  const c = data.client.id
  const toast = useToast()
  const sent = useData(async () => {
    const [p, t] = await Promise.all([
      supabase.from('client_photos').select('*').eq('client_id', c).order('created_at', { ascending: false }).limit(100),
      supabase.from('client_texts').select('*').eq('client_id', c).order('created_at', { ascending: false }).limit(50),
    ])
    return together(await withLinks(must(p) as Photo[]), must(t) as ClientText[])
  }, [c])
  const [picked, setPicked] = useState<Picked[]>([])
  const [goesOn, setGoesOn] = useState<GoesOn>('anywhere')
  const [note, setNote] = useState('')
  const [page, setPage] = useState('')
  const [words, setWords] = useState('')
  const [step, setStep] = useState('')
  const [err, setErr] = useState('')
  const [over, setOver] = useState(false)
  const busy = !!step

  // Warn before closing the page while photos are still going up.
  useEffect(() => {
    if (!busy) return
    const stop = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', stop)
    return () => window.removeEventListener('beforeunload', stop)
  }, [busy])

  function add(files: FileList | null) {
    if (!files?.length || busy) return
    const good = [...files].filter(f => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name))
    const room = MAX_AT_ONCE - picked.length
    setErr(good.length > room ? `You can send ${MAX_AT_ONCE} photos at a time. Send these, then add the rest.` : good.length < files.length ? 'Some files were skipped because they aren’t photos.' : '')
    setPicked(p => [...p, ...good.slice(0, room).map(file => ({ key: crypto.randomUUID(), file, url: URL.createObjectURL(file), description: '' }))])
  }
  function drop(p: Picked) { URL.revokeObjectURL(p.url); setPicked(all => all.filter(x => x.key !== p.key)) }

  async function send(e: FormEvent) {
    e.preventDefault()
    const body = words.trim()
    if ((!picked.length && !body) || busy) return
    setErr('')
    const batch = crypto.randomUUID(), left: Picked[] = []
    let n = 0
    for (const [i, p] of picked.entries()) {
      setStep(`Sending ${i + 1} of ${picked.length}…`)
      try { await sendPhoto(p.file, { clientId: c, batch, goesOn, note: note.trim(), description: p.description.trim() }); URL.revokeObjectURL(p.url); n++ }
      catch (x) { left.push({ ...p, problem: (x as Error).message }) }
    }
    let wordsSent = false, wordsErr = ''
    if (body) {
      setStep('Sending your wording…')
      const { error } = await supabase.from('client_texts').insert({ client_id: c, batch_id: batch, page: page.trim(), body })
      if (error) wordsErr = `Your wording wasn’t sent: ${photoError(error.message)}`
      else { wordsSent = true; setWords(''); setPage('') }
    }
    setStep(''); setPicked(left)
    if (left.length || wordsErr) setErr([wordsErr, left.length ? `${n ? `${n} sent, but ` : ''}${left.length === 1 ? `“${left[0].file.name}” wasn’t sent: ${left[0].problem}` : `${left.length} photos weren’t sent: ${left[0].problem}`}.`.replace(/\.\.$/, '.') : ''].filter(Boolean).join(' '))
    else setNote('')
    if (n || wordsSent) {
      const what = [n && (n === 1 ? 'Photo' : `${n} photos`), wordsSent && (n ? 'wording' : 'Wording')].filter(Boolean).join(' and ')
      toast(`${what} sent to your Best Websites team.`); sent.reload()
    }
  }

  async function takeBack(p: ShownPhoto) {
    if (!window.confirm('Remove this photo? Your team won’t be able to use it.')) return
    try { await removePhoto(p); toast('Photo removed.') } catch (x) { toast((x as Error).message) }
    sent.reload()
  }

  async function takeBackText(t: ClientText) {
    if (!window.confirm('Remove this wording? Your team won’t use it.')) return
    const { data: gone, error } = await supabase.from('client_texts').delete().eq('id', t.id).select('id')
    toast(error ? error.message : gone.length ? 'Wording removed.' : 'Your team has already started on that. Ask them to change it back.')
    sent.reload()
  }

  const sendLabel = [picked.length && `${picked.length} ${picked.length === 1 ? 'photo' : 'photos'}`, words.trim() && 'wording'].filter(Boolean).join(' and ')
  return (
    <>
      <div className="head"><div><h1>Photos and wording</h1><p>Send us photos, new wording for your website, or both. We’ll put them where they belong and tell you when it’s done.</p></div></div>
      {asStaff && <div className="banner"><span><b>This page works while you preview.</b> Anything you send here is saved to {data.client.name}, just as if they sent it.</span></div>}
      <form className="card" onSubmit={send}>
        <h2>Photos</h2>
        <label className={`dropzone${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) }}>
          <b>{picked.length ? 'Add more photos' : 'Choose photos'}</b>
          <span className="muted sm">From your phone or computer, up to {MAX_AT_ONCE} at a time</span>
          <input type="file" className="vh" multiple accept={PHOTO_TYPES} disabled={busy} onChange={e => { add(e.target.files); e.target.value = '' }} />
        </label>
        {picked.length > 0 && (
          <>
            <ul className="pgrid roomy" aria-label="Photos to send">{picked.map(p => (
              <li key={p.key} className={p.problem ? 'problem' : ''}>
                <Pic src={p.url} name={p.file.name} />
                {!busy && <button type="button" className="pdrop" aria-label={`Take out ${p.file.name}`} onClick={() => drop(p)}>×</button>}
                <textarea rows={2} maxLength={500} value={p.description} disabled={busy} aria-label={`What’s in ${p.file.name}`} placeholder="What’s in this photo? (optional)"
                  onChange={e => setPicked(all => all.map(x => (x.key === p.key ? { ...x, description: e.target.value } : x)))} />
              </li>
            ))}</ul>
            <div className="oform-grid" style={{ marginBottom: 4 }}>
              <div className="field"><label htmlFor="ph-for">Where should these go?</label>
                <select id="ph-for" value={goesOn} onChange={e => setGoesOn(e.target.value as GoesOn)}>{GOES_ON.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              <div className="field"><label htmlFor="ph-note">Anything else we should know? (optional)</label>
                <textarea id="ph-note" rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} placeholder="Please use the first one at the top of our home page" /></div>
            </div>
          </>
        )}
        <h2 style={{ marginTop: 24 }}>New wording for your website</h2>
        <div className="field"><label htmlFor="ph-page">Which page?</label><input type="text" id="ph-page" maxLength={200} value={page} disabled={busy} onChange={e => setPage(e.target.value)} placeholder="About us" /></div>
        <div className="field"><label htmlFor="ph-words">What should it say?</label><textarea id="ph-words" rows={4} maxLength={10000} value={words} disabled={busy} onChange={e => setWords(e.target.value)} placeholder="Paste the new wording, or tell us what to change" /></div>
        {err && <p className="err" role="alert" style={{ margin: '12px 0' }}>{err}</p>}
        <button className="btn gold" disabled={busy || !sendLabel}>{step || `Send ${sendLabel}`.trim()}</button>
        <p className="vh" role="status">{step}</p>
      </form>

      <h2 style={{ margin: '28px 0 12px' }}>What you’ve sent</h2>
      {sent.error ? <div className="card err" role="alert">{photoError(sent.error)}</div>
        : !sent.data ? <p className="muted">Loading…</p>
        : !sent.data.length ? <div className="card empty">Nothing yet. Photos and wording you send show up here, along with where we used them.</div>
        : <div className="grid">{sent.data.map(({ id, created_at, photos: b, texts }) => (
          <section className="card" key={id}>
            <p className="sm muted">Sent {shortDate(created_at)}{b.length > 0 && b[0].goes_on !== 'anywhere' && ` for ${GOES_ON.find(g => g[0] === b[0].goes_on)![1].replace(/^My/, 'your')}`}</p>
            {b[0]?.note && <p style={{ marginTop: 4 }}>{b[0].note}</p>}
            {b.length > 0 && <ul className="pgrid">{b.map(p => (
              <li key={p.id}>
                <a href={p.full} target="_blank" rel="noreferrer"><Pic src={p.thumb} name={p.description || 'Photo you sent'} /></a>
                <div className="pcap">
                  {p.status === 'used' ? <span className="pill ok">{p.used_on.map(placeName).join(', ')}</span>
                    : p.status === 'aside' ? <span className="pill fix">Saved for later</span>
                    : <><span className="pill fix">Received</span><button className="linkbtn" onClick={() => takeBack(p)}>Remove</button></>}
                </div>
                {p.description && <p className="sm muted">{p.description}</p>}
              </li>
            ))}</ul>}
            {texts.map(t => (
              <div className="words" key={t.id}>
                <b>New wording{t.page && ` for ${t.page}`}</b><p>{t.body}</p>
                <div className="pcap">
                  {t.status === 'used' ? <span className="pill ok">On your website</span> : t.status === 'aside' ? <span className="pill fix">Saved for later</span>
                    : <><span className="pill fix">Received</span><button className="linkbtn" onClick={() => takeBackText(t)}>Remove</button></>}
                </div>
              </div>
            ))}
          </section>
        ))}</div>}
    </>
  )
}

/** iPhone HEIC photos can't be shown by most browsers, so those get a plain tile. */
export function Pic({ src, name }: { src: string; name: string }) {
  const [bad, setBad] = useState(false)
  return src && !bad ? <img src={src} alt={name} loading="lazy" onError={() => setBad(true)} /> : <span className="nopic">No preview<small>iPhone photo (HEIC)</small></span>
}
