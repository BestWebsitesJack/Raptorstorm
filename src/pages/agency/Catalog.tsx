import { Fragment, useState, type FormEvent, type MouseEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { dollars, type Plan } from '../../lib/billing'
import { KNOWN_VENDORS, parseDollars, priceFromCost, priceLabel, vendorMentions } from '../../lib/orderMath'
import type { CatalogCost, CatalogItem, PlanPrice } from '../../lib/orders'
import { ErrorBox, Loading } from '../../components/Shell'
import { CategoryIcon } from '../../components/CategoryIcon'

async function load() {
  const [items, costs, pp, plans] = await Promise.all([
    supabase.from('catalog_items').select('*').order('sort'),
    supabase.from('catalog_costs').select('*'),
    supabase.from('catalog_plan_prices').select('*'),
    supabase.from('plans').select('*').order('sort'),
  ])
  return { items: must(items) as CatalogItem[], costs: must(costs) as CatalogCost[], pp: must(pp) as PlanPrice[], plans: must(plans) as Plan[] }
}

const cents = (v: number | null) => (v == null ? '' : String(v / 100))
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)

export default function Catalog() {
  const { data, error, reload } = useData(load, [])
  const [open, setOpen] = useState('')
  const [adding, setAdding] = useState(false)
  if (error) return <ErrorBox msg={error} />
  if (!data) return <Loading />
  const costs = new Map(data.costs.map(c => [c.item_id, c]))
  const vendors = [...KNOWN_VENDORS, ...data.costs.map(c => c.vendor)]
  const cats = [...new Set(data.items.map(i => i.category))]

  return (
    <>
      <div className="head">
        <div><h1>Catalog</h1><p>What clients can order and what they pay. Your costs and suppliers stay private. Change a price here and every client sees it, unless they have a plan price or their own price.</p></div>
        <button className="btn gold" onClick={() => setAdding(a => !a)}>{adding ? 'Close' : 'Add an item'}</button>
      </div>
      {adding && <AddItem cats={cats} vendors={vendors} taken={new Set(data.items.map(i => i.id))} sort={Math.max(0, ...data.items.map(i => i.sort)) + 1} onDone={() => { setAdding(false); reload() }} />}
      {cats.map(cat => (
        <section key={cat} style={{ marginBottom: 20 }}>
          <h2 style={{ marginBottom: 8 }}>{cat}</h2>
          <div className="card tbl" style={{ padding: 0 }}>
            <table className="cattbl">
              <thead><tr><th>Item</th><th>Client price</th><th className="n">Your cost</th><th className="n">Margin</th><th className="n">Min</th><th>Shown</th></tr></thead>
              <tbody>
                {data.items.filter(i => i.category === cat).map(i => {
                  const c = costs.get(i.id)
                  const margin = c?.cost_cents != null && i.price_cents != null && i.price_max_cents == null ? i.price_cents - c.cost_cents : null
                  const plan = data.pp.filter(p => p.item_id === i.id)
                  const isOpen = open === i.id
                  return (
                    <Fragment key={i.id}>
                      <tr className="click" onClick={() => setOpen(isOpen ? '' : i.id)} aria-expanded={isOpen}>
                        <td><button className="linkbtn rowbtn">{i.name}</button>{i.featured_rank && <span className="pill ok note" style={{ marginLeft: 6 }}>Trending pick {i.featured_rank}</span>}{plan.length > 0 && <div className="sm muted">{plan.length} plan {plan.length === 1 ? 'price' : 'prices'}</div>}</td>
                        <td>{priceLabel(i)}{i.unit !== 'each' && i.price_cents != null && i.price_max_cents != null ? <span className="muted sm"> per {i.unit}</span> : null}</td>
                        <td className="n">{c?.cost_cents != null ? dollars(c.cost_cents) : <span className="muted">-</span>}</td>
                        <td className="n">{margin != null ? <>{dollars(margin)}<div className="sm muted">{Math.round((margin / (i.price_cents || 1)) * 100)}%</div></> : <span className="muted">-</span>}</td>
                        <td className="n">{i.min_qty}</td>
                        <td>{i.active ? <span className="pill ok">Yes</span> : <span className="pill fix">Hidden</span>}</td>
                      </tr>
                      {isOpen && <tr className="detail"><td colSpan={6}><ItemEditor i={i} cost={c ?? null} plans={data.plans} pp={plan} vendors={vendors} cats={cats} onDone={reload} /></td></tr>}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  )
}

function readItem(fd: FormData) {
  const n = (k: string) => parseDollars(fd.get(k))
  const v = {
    name: String(fd.get('name') ?? '').trim(), description: String(fd.get('description') ?? '').trim(), category: String(fd.get('category') ?? '').trim(),
    unit: String(fd.get('unit') ?? '').trim() || 'each', price_cents: n('price'), price_max_cents: n('max'), monthly_cents: n('monthly'), setup_cents: n('setup'),
    min_qty: Math.max(1, Math.floor(Number(fd.get('min')) || 1)), reorder_months: Number(fd.get('reorder')) || null,
    quote_only: fd.get('quote') === 'on', rush_allowed: fd.get('rush') === 'on', active: fd.get('active') === 'on',
    featured_rank: Number(fd.get('featured')) || null,
  }
  return v
}

function check(v: ReturnType<typeof readItem>, vendors: string[]) {
  if (!v.name) return 'Give the item a name.'
  if (!v.category) return 'Pick a category.'
  if ([v.price_cents, v.price_max_cents, v.monthly_cents, v.setup_cents].some(x => Number.isNaN(x))) return 'Prices should be dollar amounts, like 31 or 12.50.'
  if (v.price_max_cents != null && (v.price_cents == null || v.price_max_cents < v.price_cents)) return 'The “up to” price needs a lower “from” price.'
  const hits = vendorMentions(`${v.name} ${v.description} ${v.unit} ${v.category}`, vendors)
  if (hits.length) return `Clients can see the name and description. Take out “${hits.join('”, “')}” first.`
  return ''
}

function ItemFields({ i, cats, vendors }: { i?: CatalogItem; cats: string[]; vendors: string[] }) {
  const id = i?.id ?? 'new'
  const [text, setText] = useState(`${i?.name ?? ''} ${i?.description ?? ''}`)
  const hits = vendorMentions(text, vendors)
  return (
    <>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))', gap: '0 12px' }}>
        <div className="field"><label htmlFor={`in-${id}`}>Name clients see</label><input type="text" id={`in-${id}`} name="name" defaultValue={i?.name} required onInput={e => setText(`${e.currentTarget.value} ${(e.currentTarget.form?.elements.namedItem('description') as HTMLInputElement | null)?.value ?? ''}`)} /></div>
        <div className="field"><label htmlFor={`ic-${id}`}>Category</label><input type="text" id={`ic-${id}`} name="category" list="cats" defaultValue={i?.category} required /></div>
        <div className="field"><label htmlFor={`iu-${id}`}>Sold by the</label><input type="text" id={`iu-${id}`} name="unit" defaultValue={i?.unit ?? 'each'} placeholder="box of 500, hour, each" /></div>
      </div>
      <datalist id="cats">{cats.map(c => <option key={c} value={c} />)}</datalist>
      <div className="field"><label htmlFor={`id-${id}`}>Description clients see (optional)</label><input type="text" id={`id-${id}`} name="description" defaultValue={i?.description} onInput={e => setText(`${(e.currentTarget.form?.elements.namedItem('name') as HTMLInputElement | null)?.value ?? ''} ${e.currentTarget.value}`)} /></div>
      {hits.length > 0 && <p className="err" role="alert" style={{ marginTop: -8, marginBottom: 10 }}>Supplier name showing to clients: {hits.join(', ')}. Remove it before saving.</p>}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,120px),1fr))', gap: '0 12px' }}>
        <div className="field"><label htmlFor={`ip-${id}`}>Price ($)</label><input type="text" inputMode="decimal" id={`ip-${id}`} name="price" defaultValue={cents(i?.price_cents ?? null)} /></div>
        <div className="field"><label htmlFor={`ix-${id}`}>Up to ($)</label><input type="text" inputMode="decimal" id={`ix-${id}`} name="max" defaultValue={cents(i?.price_max_cents ?? null)} placeholder="For ranges" /></div>
        <div className="field"><label htmlFor={`im-${id}`}>Monthly ($)</label><input type="text" inputMode="decimal" id={`im-${id}`} name="monthly" defaultValue={cents(i?.monthly_cents ?? null)} /></div>
        <div className="field"><label htmlFor={`is-${id}`}>Setup ($)</label><input type="text" inputMode="decimal" id={`is-${id}`} name="setup" defaultValue={cents(i?.setup_cents ?? null)} /></div>
        <div className="field"><label htmlFor={`iq-${id}`}>Minimum</label><input type="number" min={1} id={`iq-${id}`} name="min" defaultValue={i?.min_qty ?? 1} /></div>
        <div className="field"><label htmlFor={`ir-${id}`}>Reorder every (months)</label><input type="number" min={1} max={36} id={`ir-${id}`} name="reorder" defaultValue={i?.reorder_months ?? ''} /></div>
      </div>
      <div className="row" style={{ gap: 18, marginBottom: 12 }}>
        <label className="sm row" style={{ gap: 6 }}><input type="checkbox" name="quote" defaultChecked={i?.quote_only} /> Always quote</label>
        <label className="sm row" style={{ gap: 6 }}><input type="checkbox" name="rush" defaultChecked={i?.rush_allowed} /> Offer rush (+50%)</label>
        <label className="sm row" style={{ gap: 6 }}><input type="checkbox" name="active" defaultChecked={i?.active ?? true} /> Show to clients</label>
      </div>
      <div className="field" style={{ maxWidth: 440 }}>
        <label htmlFor={`if-${id}`}>Feature in “What’s trending” on client home pages</label>
        <select id={`if-${id}`} name="featured" defaultValue={i?.featured_rank ?? ''}>
          <option value="">Not featured</option><option value="1">1st pick</option><option value="2">2nd pick</option><option value="3">3rd pick</option><option value="4">4th pick</option><option value="5">5th pick</option>
        </select>
        {i?.is_new != null && <label className="sm row" style={{ gap: 6, marginTop: 8 }}><input type="checkbox" name="isnew" defaultChecked={i.is_new} /> Label it “New idea” instead of “Popular”</label>}
      </div>
    </>
  )
}

function ItemEditor({ i, cost, plans, pp, vendors, cats, onDone }: { i: CatalogItem; cost: CatalogCost | null; plans: Plan[]; pp: PlanPrice[]; vendors: string[]; cats: string[]; onDone: () => void }) {
  const toast = useToast()
  const [err, setErr] = useState('')

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const fd = new FormData(e.currentTarget)
    const v = readItem(fd)
    const bad = check(v, [...vendors, String(fd.get('vendor') ?? '')])
    if (bad) return setErr(bad)
    const costC = parseDollars(fd.get('cost')), markup = Number(fd.get('markup'))
    if (Number.isNaN(costC) || !(markup >= 0)) return setErr('Cost should be a dollar amount and markup a percent.')
    const [a, b] = await Promise.all([
      supabase.from('catalog_items').update({ ...v, ...(i.is_new != null && { is_new: fd.get('isnew') === 'on' }) }).eq('id', i.id),
      supabase.from('catalog_costs').upsert({ item_id: i.id, cost_cents: costC, markup_pct: markup, vendor: String(fd.get('vendor')).trim(), vendor_sku: String(fd.get('sku')).trim(), notes: String(fd.get('cnotes')).trim() }),
    ])
    const er = a.error ?? b.error
    if (er) return setErr(er.message)
    toast(`${v.name} saved. Orders already placed keep their price.`)
    onDone()
  }

  function fromCost(e: MouseEvent<HTMLButtonElement>) {
    const f = e.currentTarget.form!
    const c = parseDollars(f.cost.value), m = Number(f.markup.value)
    if (c == null || Number.isNaN(c) || !(m >= 0)) return setErr('Enter your cost and markup first.')
    f.price.value = String(priceFromCost(c, m) / 100)
    setErr('')
  }

  return (
    <div className="iedit">
      <form onSubmit={save}>
        <ItemFields i={i} cats={cats} vendors={vendors} />
        <fieldset className="private">
          <legend>Only you see this</legend>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,130px),1fr))', gap: '0 12px' }}>
            <div className="field"><label htmlFor={`cc-${i.id}`}>Your cost ($)</label><input type="text" inputMode="decimal" id={`cc-${i.id}`} name="cost" defaultValue={cents(cost?.cost_cents ?? null)} /></div>
            <div className="field"><label htmlFor={`cm-${i.id}`}>Markup (%)</label><input type="number" min={0} step="any" id={`cm-${i.id}`} name="markup" defaultValue={cost?.markup_pct ?? 25} /></div>
            <div className="field"><label htmlFor={`cv-${i.id}`}>Supplier</label><input type="text" id={`cv-${i.id}`} name="vendor" defaultValue={cost?.vendor} /></div>
            <div className="field"><label htmlFor={`ck-${i.id}`}>Supplier SKU or link</label><input type="text" id={`ck-${i.id}`} name="sku" defaultValue={cost?.vendor_sku} /></div>
          </div>
          <div className="field"><label htmlFor={`cn-${i.id}`}>Notes</label><input type="text" id={`cn-${i.id}`} name="cnotes" defaultValue={cost?.notes} /></div>
          <button type="button" className="btn" onClick={fromCost}>Set price from cost + markup</button>
        </fieldset>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn pri" style={{ marginTop: 12 }}>Save {i.name}</button>
      </form>
      <Photo item={i} onDone={onDone} />
      <PlanPrices item={i} plans={plans} rows={pp} vendors={vendors} onDone={onDone} />
    </div>
  )
}

function Photo({ item, onDone }: { item: CatalogItem; onDone: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function upload(f: File | undefined) {
    if (!f) return
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return toast('Use a PNG, JPG or WebP photo.')
    if (f.size > 2 * 1024 * 1024) return toast('That photo is over 2 MB. Try a smaller one.')
    setBusy(true)
    const path = `${item.id}-${Date.now()}.${f.type.split('/')[1].replace('jpeg', 'jpg')}`
    const up = await supabase.storage.from('catalog').upload(path, f, { contentType: f.type })
    if (up.error) { setBusy(false); return toast(up.error.message) }
    const url = supabase.storage.from('catalog').getPublicUrl(path).data.publicUrl
    const { error } = await supabase.from('catalog_items').update({ image_url: url }).eq('id', item.id)
    setBusy(false)
    if (error) return toast(error.message)
    toast('Photo added. Clients see it on their Order page and in What’s trending.'); onDone()
  }
  async function remove() {
    const { error } = await supabase.from('catalog_items').update({ image_url: '' }).eq('id', item.id)
    if (error) return toast(error.message)
    toast('Photo removed.'); onDone()
  }
  return (
    <div className="pprices">
      <h3>Photo</h3>
      <div className="upl" style={{ maxWidth: 520 }}>
        {item.image_url ? <img src={item.image_url} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 10 }} /> : <div className="ipic icon" style={{ margin: 0 }}><CategoryIcon category={item.category} /></div>}
        <div className="sm">
          <label className="btn" style={{ cursor: busy ? 'wait' : 'pointer' }}>{busy ? 'Uploading…' : item.image_url ? 'Replace photo' : 'Add a photo'}<input type="file" accept="image/png,image/jpeg,image/webp" className="vh" disabled={busy} onChange={e => upload(e.target.files?.[0])} /></label>
          {item.image_url && <button type="button" className="linkbtn" style={{ color: 'var(--bad)', marginLeft: 12 }} onClick={remove}>Remove</button>}
          <p className="muted" style={{ marginTop: 6 }}>A square photo works best. PNG, JPG or WebP, up to 2 MB. Use your own photo, not a supplier’s.</p>
        </div>
      </div>
    </div>
  )
}

function PlanPrices({ item, plans, rows, vendors, onDone }: { item: CatalogItem; plans: Plan[]; rows: PlanPrice[]; vendors: string[]; onDone: () => void }) {
  const toast = useToast()
  const [err, setErr] = useState('')
  const free = plans.filter(p => !rows.some(r => r.plan_id === p.id))
  const name = (id: string) => plans.find(p => p.id === id)?.name ?? id

  async function save(e: FormEvent<HTMLFormElement>, plan_id: string) {
    e.preventDefault(); setErr('')
    const fd = new FormData(e.currentTarget)
    const v = { item_id: item.id, plan_id, price_cents: parseDollars(fd.get('price')), price_max_cents: parseDollars(fd.get('max')), monthly_cents: parseDollars(fd.get('monthly')), setup_cents: parseDollars(fd.get('setup')), note: String(fd.get('note')).trim() }
    if ([v.price_cents, v.price_max_cents, v.monthly_cents, v.setup_cents].some(x => Number.isNaN(x))) return setErr('Prices should be dollar amounts.')
    if (vendorMentions(v.note, vendors).length) return setErr('Clients see the note. Take the supplier name out.')
    const { error } = await supabase.from('catalog_plan_prices').upsert(v)
    if (error) return setErr(error.message)
    toast(`${name(plan_id)} price saved.`); onDone()
  }
  async function remove(plan_id: string) {
    const { error } = await supabase.from('catalog_plan_prices').delete().eq('item_id', item.id).eq('plan_id', plan_id)
    if (error) return setErr(error.message)
    toast(`${name(plan_id)} now pays the regular price.`); onDone()
  }

  return (
    <div className="pprices">
      <h3>Plan prices</h3>
      <p className="sm muted">A lower price for clients on a plan. Leave a box empty to use the regular price. The note shows to the client.</p>
      {rows.map(r => (
        <form key={r.plan_id} className="inline pprow" onSubmit={e => save(e, r.plan_id)}>
          <b>{name(r.plan_id)}</b>
          <label className="sm">Price <input name="price" inputMode="decimal" defaultValue={cents(r.price_cents)} size={6} /></label>
          <label className="sm">Up to <input name="max" inputMode="decimal" defaultValue={cents(r.price_max_cents)} size={6} /></label>
          <label className="sm">Monthly <input name="monthly" inputMode="decimal" defaultValue={cents(r.monthly_cents)} size={6} /></label>
          <label className="sm">Setup <input name="setup" inputMode="decimal" defaultValue={cents(r.setup_cents)} size={6} /></label>
          <label className="sm">Note <input name="note" defaultValue={r.note} /></label>
          <button className="btn">Save</button>
          <button type="button" className="linkbtn" style={{ color: 'var(--bad)' }} onClick={() => remove(r.plan_id)}>Remove</button>
        </form>
      ))}
      {free.length > 0 && (
        <form className="inline pprow" onSubmit={e => { const p = (e.currentTarget.elements.namedItem('plan') as HTMLSelectElement).value; save(e, p) }}>
          <select name="plan" aria-label="Plan">{free.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <label className="sm">Price <input name="price" inputMode="decimal" size={6} /></label>
          <label className="sm">Up to <input name="max" inputMode="decimal" size={6} /></label>
          <label className="sm">Monthly <input name="monthly" inputMode="decimal" size={6} /></label>
          <label className="sm">Setup <input name="setup" inputMode="decimal" size={6} /></label>
          <label className="sm">Note <input name="note" placeholder="10% off on Pro" /></label>
          <button className="btn">Add plan price</button>
        </form>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  )
}

function AddItem({ cats, vendors, taken, sort, onDone }: { cats: string[]; vendors: string[]; taken: Set<string>; sort: number; onDone: () => void }) {
  const toast = useToast()
  const [err, setErr] = useState('')
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const fd = new FormData(e.currentTarget)
    const v = readItem(fd)
    const bad = check(v, vendors)
    if (bad) return setErr(bad)
    let id = slug(v.name) || 'item', k = 2
    while (taken.has(id)) id = `${slug(v.name)}-${k++}`
    const kind = v.category === 'Website and content add-ons' ? 'addon' : 'product'
    const { error } = await supabase.from('catalog_items').insert({ ...v, id, kind, sort })
    if (error) return setErr(error.message)
    await supabase.from('catalog_costs').insert({ item_id: id })
    toast(`${v.name} added. Open it to set your cost and supplier.`)
    onDone()
  }
  return (
    <form className="card" style={{ marginBottom: 20 }} onSubmit={add}>
      <h2>Add an item</h2>
      <ItemFields cats={cats} vendors={vendors} />
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn gold">Add item</button>
    </form>
  )
}
