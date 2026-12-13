import { Fragment, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { dollars } from '../../lib/billing'
import { shortDate } from '../../lib/brand'
import { ORDER_STATUS, parseDollars, profitCents } from '../../lib/orderMath'
import { INVOICE_LABEL, OPEN, PAID_VIA, type Order, type OrderCost } from '../../lib/orders'
import { ErrorBox, Loading } from '../../components/Shell'

type Row = Order & { clients: { name: string } | null; order_costs: OrderCost | OrderCost[] | null }
const costOf = (r: Row): OrderCost | null => (Array.isArray(r.order_costs) ? r.order_costs[0] ?? null : r.order_costs)

const FILTERS: [string, string, (o: Row) => boolean][] = [
  ['todo', 'Needs you', o => o.status === 'quote_requested' || o.status === 'requested'],
  ['open', 'Open', o => OPEN.includes(o.status)],
  ['unpaid', 'Not paid', o => o.status !== 'canceled' && o.invoice_status !== 'paid' && o.total_cents != null],
  ['done', 'Delivered', o => o.status === 'delivered'],
  ['all', 'All', () => true],
]

async function load() {
  return must(await supabase.from('orders').select('*, clients(name), order_costs(*)').order('created_at', { ascending: false }).limit(500)) as Row[]
}

export default function Orders({ onChange }: { onChange: () => void }) {
  const { data, error, reload } = useData(load, [])
  const [f, setF] = useState('todo')
  const [open, setOpen] = useState('')
  if (error) return <ErrorBox msg={error} />
  if (!data) return <Loading />

  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0)
  const live = data.filter(o => o.status !== 'canceled' && o.subtotal_cents != null && o.status !== 'quoted' && o.status !== 'quote_requested')
  const thisMonth = live.filter(o => new Date(o.created_at) >= month)
  const billed = thisMonth.reduce((s, o) => s + (o.subtotal_cents ?? 0), 0)
  const costed = thisMonth.filter(o => costOf(o)?.cost_cents != null)
  const profit = costed.reduce((s, o) => { const c = costOf(o)!; return s + (profitCents(o.subtotal_cents, c.cost_cents, c.shipping_cents) ?? 0) }, 0)
  const missingCost = thisMonth.length - costed.length
  const owed = live.filter(o => o.invoice_status !== 'paid').reduce((s, o) => s + (o.total_cents ?? 0), 0)
  const counts = Object.fromEntries(FILTERS.map(([k, , fn]) => [k, data.filter(fn).length]))
  const rows = data.filter(FILTERS.find(x => x[0] === f)![2])
  const done = () => { reload(); onChange() }

  return (
    <>
      <div className="head"><div><h1>Orders</h1><p>Everything clients order or ask a quote for. Your cost, supplier and profit stay here. Clients never see them.</p></div></div>
      <div className="stats">
        <div className="stat"><b>{counts.todo}</b><span>Need you (new orders and quotes)</span></div>
        <div className="stat"><b>{dollars(billed)}</b><span>Sold this month, before tax</span></div>
        <div className="stat"><b>{dollars(profit)}</b><span>Profit this month, before income tax{missingCost ? `. ${missingCost} ${missingCost === 1 ? 'order needs' : 'orders need'} a cost first` : ''}</span></div>
        <div className="stat"><b>{dollars(owed)}</b><span>Not paid yet, with tax</span></div>
      </div>
      <div className="chips" role="tablist" aria-label="Show">
        {FILTERS.map(([k, l]) => <button key={k} role="tab" aria-selected={f === k} className={`chip${f === k ? ' on' : ''}`} onClick={() => setF(k)}>{l} ({counts[k]})</button>)}
      </div>
      {rows.length === 0 ? <div className="card empty">{f === 'todo' ? 'You’re all caught up. New orders and quote requests show up here.' : 'No orders here.'}</div> : (
        <div className="card tbl" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Order</th><th>Client</th><th>Item</th><th>Status</th><th className="n">Billed</th><th className="n">Cost</th><th className="n">Profit</th><th>Payment</th></tr></thead>
            <tbody>
              {rows.map(o => {
                const c = costOf(o), s = ORDER_STATUS[o.status]
                const p = profitCents(o.subtotal_cents, c?.cost_cents ?? null, c?.shipping_cents ?? null)
                const isOpen = open === o.id
                return (
                  <Fragment key={o.id}>
                    <tr className="click" onClick={() => setOpen(isOpen ? '' : o.id)} aria-expanded={isOpen}>
                      <td><button className="linkbtn rowbtn" aria-label={`Order ${o.number}, ${isOpen ? 'close' : 'open'}`}>#{o.number}</button><div className="sm muted">{shortDate(o.created_at)}</div></td>
                      <td>{o.clients?.name ?? 'Client'}</td>
                      <td>{o.item_name}{o.qty > 1 ? ` × ${o.qty}` : ''}{o.rush && <span className="pill bad" style={{ marginLeft: 6 }}>Rush</span>}{o.monthly_cents ? <div className="sm muted">+ {dollars(o.monthly_cents * o.qty)} a month</div> : null}</td>
                      <td><span className={`pill ${s.k}`}>{o.status === 'requested' ? 'New order' : s.l}</span></td>
                      <td className="n">{o.subtotal_cents != null ? dollars(o.subtotal_cents) : <span className="muted">Quote</span>}</td>
                      <td className="n">{c?.cost_cents != null ? dollars(c.cost_cents + (c.shipping_cents ?? 0)) : <span className="muted">-</span>}</td>
                      <td className="n">{c?.cost_cents != null && p != null ? <b style={{ color: p < 0 ? 'var(--bad)' : undefined }}>{dollars(p)}</b> : <span className="muted">-</span>}</td>
                      <td>{INVOICE_LABEL[o.invoice_status]}{o.paid_via ? <div className="sm muted">{PAID_VIA[o.paid_via]}</div> : null}</td>
                    </tr>
                    {isOpen && <tr className="detail"><td colSpan={8}><Editor o={o} cost={c} onDone={done} /></td></tr>}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="sm muted" style={{ marginTop: 10 }}>Billed is before sales tax. Profit is billed less your cost and shipping, before income tax.</p>
    </>
  )
}

function Editor({ o, cost, onDone }: { o: Row; cost: OrderCost | null; onDone: () => void }) {
  const toast = useToast()
  const [err, setErr] = useState('')
  const quoting = o.status === 'quote_requested' || o.status === 'quoted'

  async function sendQuote(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const fd = new FormData(e.currentTarget)
    const unit = parseDollars(fd.get('unit')), setup = parseDollars(fd.get('setup')) ?? 0
    if (unit == null || Number.isNaN(unit) || Number.isNaN(setup)) return setErr('Enter the price for each, and setup if any.')
    const { error } = await supabase.rpc('set_quote', { o: o.id, unit_price: unit, setup })
    if (error) return setErr(error.message)
    toast(`Quote sent to ${o.clients?.name ?? 'the client'}. They accept it in their Order page.`)
    onDone()
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const fd = new FormData(e.currentTarget)
    const c = parseDollars(fd.get('cost')), ship = parseDollars(fd.get('ship'))
    if (Number.isNaN(c) || Number.isNaN(ship)) return setErr('Cost and shipping should be dollar amounts.')
    const paid_via = String(fd.get('via'))
    let invoice_status = String(fd.get('inv'))
    if (paid_via && invoice_status !== 'paid') invoice_status = 'paid'
    const [a, b] = await Promise.all([
      supabase.from('orders').update({ status: String(fd.get('status')), invoice_status, paid_via: invoice_status === 'paid' ? paid_via || 'other' : '', paid_on: invoice_status === 'paid' ? String(fd.get('paid_on') || '') || null : null }).eq('id', o.id),
      supabase.from('order_costs').upsert({ order_id: o.id, cost_cents: c, shipping_cents: ship, vendor: String(fd.get('vendor')).trim(), vendor_ref: String(fd.get('ref')).trim(), notes: String(fd.get('notes')).trim() }),
    ])
    const er = a.error ?? b.error
    if (er) return setErr(er.message)
    toast(`Order ${o.number} saved.`)
    onDone()
  }

  return (
    <div className="oedit">
      <div>
        <dl className="kv">
          <dt>Client</dt><dd><Link to={`/clients/${o.client_id}`}>{o.clients?.name}</Link></dd>
          <dt>Ordered</dt><dd>{o.item_name}, {o.qty} × {o.unit || 'each'}{o.rush ? ', rush' : ''}</dd>
          {o.unit_cents != null && <><dt>Price</dt><dd>{dollars(o.unit_cents)} each{o.setup_cents ? ` + ${dollars(o.setup_cents)} setup` : ''} = {dollars(o.subtotal_cents ?? 0)} + {dollars(o.tax_cents ?? 0)} tax = <b>{dollars(o.total_cents ?? 0)}</b></dd></>}
          {o.estimate_low_cents != null && <><dt>Their estimate</dt><dd>{dollars(o.estimate_low_cents)}{o.estimate_high_cents ? ` to ${dollars(o.estimate_high_cents)}` : ''}</dd></>}
          <dt>Their note</dt><dd>{o.client_notes || <span className="muted">None</span>}</dd>
        </dl>
        {quoting && (
          <form className="qform" onSubmit={sendQuote}>
            <h3>{o.status === 'quoted' ? 'Change the quote' : 'Send a quote'}</h3>
            <div className="inline">
              <label className="sm">Price each ($) <input name="unit" inputMode="decimal" required defaultValue={o.unit_cents != null ? o.unit_cents / 100 : o.estimate_low_cents != null ? o.estimate_low_cents / o.qty / 100 : ''} /></label>
              <label className="sm">Setup ($) <input name="setup" inputMode="decimal" defaultValue={o.setup_cents ? o.setup_cents / 100 : ''} placeholder="0" /></label>
              <button className="btn gold">{o.status === 'quoted' ? 'Update quote' : 'Send quote'}</button>
            </div>
            <p className="sm muted">Tax is added for you. {o.rush ? 'They asked for rush, so include it in the price. ' : ''}The client sees it on their Order page and can accept or decline.</p>
          </form>
        )}
      </div>
      <form onSubmit={save}>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,170px),1fr))', gap: '0 12px' }}>
          <div className="field"><label htmlFor={`st-${o.id}`}>Status</label>
            <select id={`st-${o.id}`} name="status" defaultValue={o.status}>
              {Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k} disabled={(k === 'quoted' && o.unit_cents == null)}>{k === 'requested' ? 'New order' : v.l}</option>)}
            </select></div>
          <div className="field"><label htmlFor={`in-${o.id}`}>Invoice</label>
            <select id={`in-${o.id}`} name="inv" defaultValue={o.invoice_status}>{Object.entries(INVOICE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="field"><label htmlFor={`pv-${o.id}`}>Paid with</label>
            <select id={`pv-${o.id}`} name="via" defaultValue={o.paid_via}>{Object.entries(PAID_VIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="field"><label htmlFor={`po-${o.id}`}>Paid on</label><input type="date" id={`po-${o.id}`} name="paid_on" defaultValue={o.paid_on?.slice(0, 10) ?? ''} /></div>
        </div>
        <p className="sm muted" style={{ margin: '-4px 0 8px' }}>Only you see the rest.</p>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '0 12px' }}>
          <div className="field"><label htmlFor={`co-${o.id}`}>Your cost ($)</label><input type="text" inputMode="decimal" id={`co-${o.id}`} name="cost" defaultValue={cost?.cost_cents != null ? cost.cost_cents / 100 : ''} /></div>
          <div className="field"><label htmlFor={`sh-${o.id}`}>Shipping ($)</label><input type="text" inputMode="decimal" id={`sh-${o.id}`} name="ship" defaultValue={cost?.shipping_cents != null ? cost.shipping_cents / 100 : ''} /></div>
          <div className="field"><label htmlFor={`ve-${o.id}`}>Supplier</label><input type="text" id={`ve-${o.id}`} name="vendor" defaultValue={cost?.vendor ?? ''} /></div>
          <div className="field"><label htmlFor={`rf-${o.id}`}>Supplier order #</label><input type="text" id={`rf-${o.id}`} name="ref" defaultValue={cost?.vendor_ref ?? ''} /></div>
        </div>
        <div className="field"><label htmlFor={`no-${o.id}`}>Private notes</label><input type="text" id={`no-${o.id}`} name="notes" defaultValue={cost?.notes ?? ''} /></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn pri">Save order {o.number}</button>
      </form>
    </div>
  )
}
