import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { must, useData } from '../lib/useData'
import { useToast } from '../lib/toast'
import { dollars } from '../lib/billing'
import { parseDollars, priceLabel } from '../lib/orderMath'
import type { CatalogItem, ClientPrice } from '../lib/orders'

/** Staff card on a client page: this client's own prices, which win over plan and list prices. */
export default function SpecialPrices({ clientId, name }: { clientId: string; name: string }) {
  const toast = useToast()
  const [err, setErr] = useState('')
  const { data, reload } = useData(async () => {
    const [p, i] = await Promise.all([
      supabase.from('client_prices').select('*').eq('client_id', clientId),
      supabase.from('catalog_items').select('*').eq('active', true).order('sort'),
    ])
    return { prices: must(p) as ClientPrice[], items: must(i) as CatalogItem[] }
  }, [clientId])
  if (!data) return <section className="card"><h2>Special prices</h2><p className="muted sm">Loading…</p></section>
  const item = (id: string) => data.items.find(i => i.id === id)
  const free = data.items.filter(i => !data.prices.some(p => p.item_id === i.id))

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const fd = new FormData(e.currentTarget)
    const v = { client_id: clientId, item_id: String(fd.get('item')), price_cents: parseDollars(fd.get('price')), monthly_cents: parseDollars(fd.get('monthly')), setup_cents: parseDollars(fd.get('setup')) }
    if ([v.price_cents, v.monthly_cents, v.setup_cents].some(x => Number.isNaN(x))) return setErr('Prices should be dollar amounts.')
    if (v.price_cents == null && v.monthly_cents == null && v.setup_cents == null) return setErr('Enter at least one price.')
    const { error } = await supabase.from('client_prices').upsert(v)
    if (error) return setErr(error.message)
    toast(`${name} now sees their own price for ${item(v.item_id)?.name}.`)
    e.currentTarget.reset(); reload()
  }
  async function remove(item_id: string) {
    const { error } = await supabase.from('client_prices').delete().eq('client_id', clientId).eq('item_id', item_id)
    if (error) return setErr(error.message)
    toast('Back to the regular price.'); reload()
  }

  return (
    <section className="card">
      <h2>Special prices</h2>
      <p className="muted sm" style={{ marginBottom: 10 }}>Give {name} their own price on anything in the <Link to="/catalog">catalog</Link>. They see it marked “Your price”. Orders already placed don’t change.</p>
      {data.prices.length > 0 && (
        <ul className="list sm" style={{ marginBottom: 12 }}>
          {data.prices.map(p => {
            const i = item(p.item_id)
            return (
              <li key={p.item_id} style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                <div><b>{i?.name ?? p.item_id}</b>
                  <div>{[p.price_cents != null && dollars(p.price_cents), p.monthly_cents != null && `${dollars(p.monthly_cents)} a month`, p.setup_cents != null && `${dollars(p.setup_cents)} setup`].filter(Boolean).join(', ')}
                    {i && <span className="muted"> (regular {priceLabel(i)})</span>}</div></div>
                <button className="linkbtn" style={{ color: 'var(--bad)' }} onClick={() => remove(p.item_id)}>Remove</button>
              </li>
            )
          })}
        </ul>
      )}
      <form className="inline" onSubmit={add}>
        <select name="item" aria-label="Item" style={{ maxWidth: '100%' }}>{free.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
        <label className="sm">Price ($) <input name="price" inputMode="decimal" size={6} /></label>
        <label className="sm">Monthly ($) <input name="monthly" inputMode="decimal" size={6} /></label>
        <label className="sm">Setup ($) <input name="setup" inputMode="decimal" size={6} /></label>
        <button className="btn">Add price</button>
      </form>
      {err && <p className="err" role="alert" style={{ marginTop: 8 }}>{err}</p>}
    </section>
  )
}
