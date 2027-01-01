import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { must, useData } from '../lib/useData'
import { dollars } from '../lib/billing'
import { needsQuote } from '../lib/orderMath'
import type { ClientCatalogEntry } from '../lib/orders'
import { ItemArt, type ArtKit } from './ItemArt'

interface Pick { id: string; reason: 'reorder' | 'picked' | 'new' | 'popular'; qty: number | null; image_url: string }
const TAG = { reorder: 'Time to reorder', picked: 'Popular', new: 'New idea', popular: 'Popular this month' }

/** "From $X" in the client's own price: a range's low end, a monthly price, or a quote. */
export function fromPrice(i: ClientCatalogEntry) {
  if (i.quote_only || (i.price_cents == null && i.monthly_cents == null)) return 'Priced by quote'
  if (i.price_cents != null) return `${needsQuote(i) ? 'From ' : ''}${dollars(i.price_cents)}${i.unit !== 'each' && !needsQuote(i) ? ` per ${i.unit}` : ''}`
  return `${dollars(i.monthly_cents!)} a month`
}

/** Up to five items for this client, each one tap from their Order page. Shows nothing when there's nothing to show. */
export default function Trending({ clientId, base, kit }: { clientId: string; base: string; kit: ArtKit }) {
  const { data } = useData(async () => {
    const [t, cat] = await Promise.all([supabase.rpc('trending', { c: clientId }), supabase.rpc('client_catalog', { c: clientId })])
    const items = new Map((must(cat) as ClientCatalogEntry[]).map(i => [i.id, i]))
    return (must(t) as Pick[]).flatMap(p => { const i = items.get(p.id); return i ? [{ ...p, item: i }] : [] })
  }, [clientId])
  if (!data?.length) return null
  return (
    <section className="trending" aria-labelledby="trend-h">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <div><h2 id="trend-h">What’s trending</h2><p className="sm muted">What other local businesses are ordering, plus new ideas to try.</p></div>
        <Link className="sm" to={`${base}/order`} style={{ color: 'var(--gold)', fontWeight: 600 }}>See everything</Link>
      </div>
      <ul className="ttiles">
        {data.map(p => (
          <li key={p.id} className={`ttile ${p.reason}`}>
            <div className="tpic">{p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <ItemArt id={p.id} category={p.item.category} kit={kit} />}</div>
            <div className="tbody">
              <span className={`pill ${p.reason === 'reorder' || p.reason === 'new' ? 'fix' : 'ok'} note`}>{TAG[p.reason]}</span>
              <b>{p.item.name}</b>
              {p.reason !== 'reorder' && p.item.description && <span className="sm muted">{p.item.description}</span>}
              {p.reason === 'reorder' && p.qty ? <span className="sm muted">Last time: {p.qty} {p.qty === 1 ? '' : '× '}{p.item.unit === 'each' ? '' : p.item.unit}</span> : null}
              <span className="sm">{fromPrice(p.item)}{p.item.price_note ? <span className="muted"> · {p.item.price_note}</span> : null}</span>
              <Link className={`btn ${p.reason === 'reorder' ? 'gold' : 'pri'}`} to={`${base}/order?item=${encodeURIComponent(p.id)}${p.qty ? `&qty=${p.qty}` : ''}`}>
                {p.reason === 'reorder' ? 'Order again' : needsQuote(p.item) ? 'Get a quote' : 'Order'}
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
