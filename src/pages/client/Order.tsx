import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ItemArt, type ArtKit } from '../../components/ItemArt'
import { useClientCtx } from './context'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { dollars, longDate, ratePercent } from '../../lib/billing'
import { shortDate } from '../../lib/brand'
import { ORDER_STATUS, needsQuote, orderTotals, priceLabel } from '../../lib/orderMath'
import { OPEN, type ClientCatalogEntry, type Order as OrderRow } from '../../lib/orders'
import { ErrorBox, Loading } from '../../components/Shell'

const ADDONS = 'Website and content add-ons'

export default function Order() {
  const { data, asStaff } = useClientCtx()
  const toast = useToast()
  const c = data.client.id
  const rate = Number(data.settings.sales_tax_rate)
  const cat = useData(async () => must(await supabase.rpc('client_catalog', { c })) as ClientCatalogEntry[], [c])
  const orders = useData(async () => must(await supabase.from('orders').select('*').eq('client_id', c).order('created_at', { ascending: false }).limit(100)) as OrderRow[], [c])
  const [tab, setTab] = useState(ADDONS)
  const [open, setOpen] = useState<{ id: string; qty?: number } | null>(null)
  const [busy, setBusy] = useState('')
  const [params, setParams] = useSearchParams()
  const photos = useData(async () => new Map(((await supabase.rpc('catalog_photos')).data as { id: string; image_url: string }[] | null ?? []).map(p => [p.id, p.image_url])), [])

  const groups = useMemo(() => {
    const m = new Map<string, ClientCatalogEntry[]>()
    for (const i of cat.data ?? []) m.set(i.category, [...(m.get(i.category) ?? []), i])
    return [...m.entries()]
  }, [cat.data])

  // Arriving from "What's trending" on Home: open that item straight away.
  useEffect(() => {
    const id = params.get('item')
    if (!id || !cat.data) return
    const it = cat.data.find(i => i.id === id)
    if (it) {
      const q = Number(params.get('qty')) || undefined
      setOpen({ id, qty: q }); setTab(it.category)
      requestAnimationFrame(() => document.getElementById(`item-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    }
    setParams({}, { replace: true })
  }, [cat.data, params, setParams])

  if (cat.error) return <ErrorBox msg={cat.error} />
  if (!cat.data) return <Loading />
  const byId = new Map(cat.data.map(i => [i.id, i]))
  const shown = tab === 'All' ? groups : groups.filter(([g]) => g === tab)
  const active = (orders.data ?? []).filter(o => OPEN.includes(o.status))
  const past = (orders.data ?? []).filter(o => !OPEN.includes(o.status)).slice(0, 12)
  // Reorder reminders: the latest delivered order of an item that is due again within two weeks, with nothing open for it.
  const due = new Map<string, OrderRow>()
  for (const o of orders.data ?? []) {
    const it = o.item_id ? byId.get(o.item_id) : undefined
    if (!it?.reorder_months || due.has(it.id) || (orders.data ?? []).some(x => x.item_id === it.id && OPEN.includes(x.status))) continue
    if (o.status !== 'delivered') continue
    const next = new Date(o.created_at); next.setMonth(next.getMonth() + it.reorder_months)
    if (next.getTime() - Date.now() < 14 * 864e5) due.set(it.id, o)
    else due.set(it.id, null as unknown as OrderRow)
  }
  const reorders = [...due.values()].filter(Boolean)

  function pick(id: string, qty?: number) {
    setOpen({ id, qty })
    setTab(byId.get(id)?.category ?? 'All')
    requestAnimationFrame(() => document.getElementById(`item-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  async function act(o: OrderRow, action: 'accept' | 'cancel') {
    if (asStaff) return toast('This is a read-only preview.')
    setBusy(o.id)
    const { error } = await supabase.rpc('client_order_action', { o: o.id, action })
    setBusy('')
    if (error) return toast(error.message)
    toast(action === 'accept' ? 'Thanks. We’ll get started and keep you posted here.' : 'Canceled. Nothing will be charged for it.')
    orders.reload()
  }

  return (
    <>
      <div className="head"><div><h1>Order</h1><p>Add-ons for your website, and printed items with your brand on them. Your designs are already on file, so most orders take one step.</p></div></div>

      {reorders.map(o => (
        <div key={o.id} className="banner" style={{ marginBottom: 12 }}>
          <span><b>Time to reorder {o.item_name.toLowerCase()}?</b> You last ordered {o.qty > 1 ? `${o.qty} ` : ''}on {longDate(o.created_at)}. Same design, one step.</span>
          <button className="btn gold" onClick={() => pick(o.item_id!, o.qty)}>Order again</button>
        </div>
      ))}
      {(active.length > 0 || past.length > 0) && (
        <section className="card" style={{ marginBottom: 18 }}>
          <h2>Your orders</h2>
          {active.length === 0 && <p className="muted sm">Nothing in progress right now.</p>}
          <ul className="olist">
            {active.map(o => <OrderLine key={o.id} o={o} busy={busy === o.id} onAct={act} />)}
          </ul>
          {past.length > 0 && (
            <details className="past">
              <summary>Past orders ({past.length})</summary>
              <ul className="olist">
                {past.map(o => <OrderLine key={o.id} o={o} busy={false} onAct={act}
                  again={o.status === 'delivered' && o.item_id && byId.has(o.item_id) ? () => pick(o.item_id!, o.qty) : undefined} />)}
              </ul>
            </details>
          )}
        </section>
      )}

      <div className="chips" role="tablist" aria-label="Categories">
        {[...groups.map(([g]) => g), 'All'].map(g => (
          <button key={g} role="tab" aria-selected={tab === g} className={`chip${tab === g ? ' on' : ''}`} onClick={() => setTab(g)}>{g === ADDONS ? 'Website and content' : g === 'All' ? 'See everything' : g}</button>
        ))}
      </div>

      {shown.map(([g, items]) => (
        <section key={g} style={{ marginBottom: 26 }}>
          <h2 style={{ marginBottom: 4 }}>{g}</h2>
          <p className="sm muted" style={{ marginBottom: 12 }}>{g === ADDONS ? 'Done by your Best Websites team. Ranges are confirmed with a quote before any work starts.' : 'Printed with your brand kit and shipped to you. You see a proof before anything is printed.'}</p>
          <div className="items">
            {items.map(i => open?.id === i.id
              ? <OrderForm key={i.id} i={i} rate={rate} qty0={open.qty} onClose={() => setOpen(null)} onDone={() => { setOpen(null); orders.reload() }} />
              : <ItemCard key={i.id} i={i} kit={data.kit} photo={photos.data?.get(i.id)} onPick={() => pick(i.id)} />)}
          </div>
        </section>
      ))}
      <p className="sm muted">Prices don’t include {ratePercent(rate)} sales tax. Rush, where offered, is 50% more and roughly halves the wait.</p>
    </>
  )
}

function ItemCard({ i, kit, photo, onPick }: { i: ClientCatalogEntry; kit: ArtKit; photo?: string; onPick: () => void }) {
  const q = needsQuote(i)
  return (
    <article className="card item" id={`item-${i.id}`}>
      {photo ? <img className="ipic" src={photo} alt="" loading="lazy" /> : <div className="ipic"><ItemArt id={i.id} category={i.category} kit={kit} /></div>}
      <h3>{i.name}</h3>
      {i.description && <p className="sm muted">{i.description}</p>}
      <div className="iprice">{priceLabel(i)}</div>
      {i.price_note && <span className="pill ok note">{i.price_note}</span>}
      <p className="sm muted meta">
        {i.min_qty > 1 && <span>Minimum {i.min_qty}</span>}
        {i.reorder_months && <span>Most reorder every {i.reorder_months === 12 ? 'year' : `${i.reorder_months} months`}</span>}
      </p>
      <button className={`btn${q ? '' : ' pri'}`} onClick={onPick}>{q ? 'Request a quote' : 'Order'}</button>
    </article>
  )
}

function OrderForm({ i, rate, qty0, onClose, onDone }: { i: ClientCatalogEntry; rate: number; qty0?: number; onClose: () => void; onDone: () => void }) {
  const { data, asStaff } = useClientCtx()
  const toast = useToast()
  const [qty, setQty] = useState(String(Math.max(qty0 ?? i.min_qty, i.min_qty)))
  const [rush, setRush] = useState(false)
  const [notes, setNotes] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const n = Number(qty)
  const valid = Number.isInteger(n) && n >= i.min_qty && n <= 10000
  const t = orderTotals(i, valid ? n : i.min_qty, rush, rate)

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('')
    if (!valid) return setErr(n > 10000 ? 'For orders that large, ask your team for a quote.' : `The minimum is ${i.min_qty}.`)
    if (asStaff) return toast('This is a read-only preview, so the order wasn’t placed.')
    setBusy(true)
    const { error } = await supabase.rpc('place_order', { c: data.client.id, item: i.id, quantity: n, want_rush: rush, notes: notes.trim() })
    setBusy(false)
    if (error) return setErr(error.message)
    toast(t.quote ? 'Quote requested. Your team will send a price, usually within a day.' : 'Order placed. We’ll send a proof or start the work, and update you here.')
    onDone()
  }

  const per = i.unit === 'each' ? '' : i.unit
  return (
    <form className="card item wide oform" id={`item-${i.id}`} onSubmit={submit}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3>{i.name}</h3>
        <button type="button" className="linkbtn" style={{ color: 'var(--muted)' }} onClick={onClose}>Close</button>
      </div>
      <div className="iprice">{priceLabel(i)}{i.price_note && <span className="pill ok note" style={{ marginLeft: 8 }}>{i.price_note}</span>}</div>
      {i.description && <p className="sm muted">{i.description}</p>}
      <div className="oform-grid">
        <div>
          <div className="field">
            <label htmlFor={`q-${i.id}`}>How many{per ? ` (${per === 'hour' ? 'hours' : `each is a ${per}`})` : ''}</label>
            <input type="number" id={`q-${i.id}`} min={i.min_qty} max={10000} step={1} value={qty} onChange={e => setQty(e.target.value)} aria-describedby={`qh-${i.id}`} />
            {i.min_qty > 1 && <small id={`qh-${i.id}`} className="muted sm">Minimum {i.min_qty}</small>}
          </div>
          {i.rush_allowed && <label className="sm row" style={{ gap: 6, marginBottom: 12 }}><input type="checkbox" checked={rush} onChange={e => setRush(e.target.checked)} /> Rush it (50% more, about half the wait)</label>}
          <div className="field">
            <label htmlFor={`n-${i.id}`}>{t.quote ? 'What do you have in mind?' : 'Anything we should know? (optional)'}</label>
            <textarea id={`n-${i.id}`} rows={3} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)}
              placeholder={i.kind === 'product' ? 'Names, wording, sizes, colors, or a date you need it by' : 'What you need and when'} />
          </div>
        </div>
        <div className="osum" aria-live="polite">
          {t.quote ? (
            <>
              <b>Priced by quote</b>
              {t.low != null && <p className="sm">Usually {dollars(t.low)}{t.high != null ? ` to ${dollars(t.high)}` : ''}{rush ? ' before rush' : ''}, plus tax.</p>}
              <p className="sm muted">Your team sends a firm price. Nothing is charged until you accept it.</p>
            </>
          ) : (
            <dl className="kv">
              {t.unit > 0 && <><dt>{n || i.min_qty} × {dollars(t.unit)}{rush ? ' (rush)' : ''}</dt><dd className="n">{dollars(t.unit * (valid ? n : i.min_qty))}</dd></>}
              {!!i.setup_cents && <><dt>Setup, one time</dt><dd className="n">{dollars(i.setup_cents)}</dd></>}
              {t.subtotal > 0 && <><dt>Sales tax {ratePercent(rate)}</dt><dd className="n">{dollars(t.tax)}</dd>
                <dt><b>Due now</b></dt><dd className="n"><b>{dollars(t.total)}</b></dd></>}
              {t.monthly != null && <><dt>Then each month</dt><dd className="n">{dollars(t.monthly)} plus {dollars(t.monthlyTax ?? 0)} tax</dd></>}
            </dl>
          )}
          {!t.quote && <p className="sm muted">We send an invoice once it’s ready. {t.monthly != null ? 'The monthly amount is added to your plan billing.' : ''}</p>}
        </div>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="row">
        <button className="btn gold" disabled={busy}>{busy ? 'Sending…' : t.quote ? 'Request a quote' : 'Place order'}</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
    </form>
  )
}

function OrderLine({ o, busy, onAct, again }: { o: OrderRow; busy: boolean; onAct: (o: OrderRow, a: 'accept' | 'cancel') => void; again?: () => void }) {
  const s = ORDER_STATUS[o.status] ?? { l: o.status, k: 'fix' as const }
  const money = o.total_cents != null
    ? `${dollars(o.total_cents)} with tax`
    : o.estimate_low_cents != null ? `About ${dollars(o.estimate_low_cents)}${o.estimate_high_cents ? ` to ${dollars(o.estimate_high_cents)}` : ''}` : 'Price to come'
  return (
    <li>
      <time>{shortDate(o.created_at)}</time>
      <div>
        <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
          <b>{o.item_name}{o.qty > 1 ? ` × ${o.qty}` : ''}{o.rush ? ' (rush)' : ''}</b>
          <span className={`pill ${s.k}`}>{s.l}</span>
        </div>
        <div className="sm muted">
          Order {o.number} · {money}{o.monthly_cents ? `, then ${dollars(o.monthly_cents * o.qty)} a month` : ''}
          {o.invoice_status === 'paid' ? ' · Paid' : o.invoice_status === 'invoiced' ? ' · Invoice sent' : ''}
        </div>
        {o.status === 'quoted' && (
          <div className="quote">
            <span>Your quote: <b>{dollars(o.subtotal_cents ?? 0)}</b> plus {dollars(o.tax_cents ?? 0)} tax, <b>{dollars(o.total_cents ?? 0)}</b> in total.</span>
            <div className="row">
              <button className="btn gold" disabled={busy} onClick={() => onAct(o, 'accept')}>Accept and start</button>
              <button className="btn" disabled={busy} onClick={() => onAct(o, 'cancel')}>No thanks</button>
            </div>
          </div>
        )}
        {(o.status === 'quote_requested' || o.status === 'requested') && <button className="linkbtn" style={{ color: 'var(--muted)' }} disabled={busy} onClick={() => onAct(o, 'cancel')}>Cancel this {o.status === 'requested' ? 'order' : 'request'}</button>}
        {again && <button className="linkbtn" style={{ color: 'var(--gold)', fontWeight: 600 }} onClick={again}>Order again</button>}
      </div>
    </li>
  )
}
