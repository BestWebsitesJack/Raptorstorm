import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { dollars, ratePercent, type BillingSettings, type Plan, type Subscription } from '../../lib/billing'
import { byClient, byMonth, inRange, monthOf, monthsLeft, mrr, period, recentMonthlyProfit, salesTaxByMonth, toCsv, totals, type LedgerRow } from '../../lib/finance'
import { DEFAULT_TAX, estimateDueDates, estimateTax, projectYear, type TaxSettings } from '../../lib/tax'
import { parseDollars } from '../../lib/orderMath'
import { PAID_VIA } from '../../lib/orders'
import { ErrorBox, Loading } from '../../components/Shell'

interface Payment { id: string; client_id: string | null; paid_on: string; kind: 'plan' | 'other'; method: string; amount_cents: number; tax_cents: number; fee_cents: number; description: string; stripe_invoice_id: string | null }
interface Expense { id: string; spent_on: string; category: string; description: string; amount_cents: number; client_id: string | null }
interface TaxPayment { id: string; kind: 'sales' | 'federal' | 'ohio' | 'city'; period: string; paid_on: string; amount_cents: number; notes: string }
interface Unpaid { id: string; client_id: string; total_cents: number | null; tax_cents: number | null; subtotal_cents: number | null }

/** Whole dollars for dashboards; cents only where filing needs them. */
const whole = (c: number) => dollars(Math.round(c / 100) * 100)
const exact = (c: number) => `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const CATEGORIES = ['Software and hosting', 'Contractors', 'Supplies and printing', 'Advertising', 'Payment fees', 'Phone and internet', 'Vehicle and travel', 'Office', 'Education', 'Insurance', 'Professional fees', 'Other']
const TAX_KIND = { sales: 'Sales tax to Ohio', federal: 'Federal estimate (includes self-employment)', ohio: 'Ohio estimate', city: 'Cincinnati estimate' }
const TABS = [['overview', 'Overview'], ['clients', 'By client'], ['sales', 'Sales tax'], ['income', 'Income tax'], ['entries', 'Expenses and payments']] as const
type Tab = typeof TABS[number][0]

async function load(year: number) {
  const from = `${year - 1}-09-01`, to = `${year}-12-31`
  const [ledger, clients, subs, plans, settings, tax, taxPaid, pays, exps, unpaid] = await Promise.all([
    supabase.from('finance_ledger').select('*').gte('day', from).lte('day', to).order('day'),
    supabase.from('clients').select('id,name').order('name'),
    supabase.from('subscriptions').select('*'),
    supabase.from('plans').select('*').order('sort'),
    supabase.from('billing_settings').select('*').eq('id', 1).single(),
    supabase.from('tax_settings').select('*').eq('id', 1).maybeSingle(),
    supabase.from('tax_payments').select('*').gte('paid_on', `${year}-01-01`).order('paid_on', { ascending: false }),
    supabase.from('payments').select('*').gte('paid_on', `${year}-01-01`).lte('paid_on', to).order('paid_on', { ascending: false }),
    supabase.from('expenses').select('*').gte('spent_on', `${year}-01-01`).lte('spent_on', to).order('spent_on', { ascending: false }),
    supabase.from('orders').select('id,client_id,total_cents,tax_cents,subtotal_cents').neq('invoice_status', 'paid').not('status', 'in', '(canceled,quote_requested,quoted)'),
  ])
  const t = must(tax) as (TaxSettings & { qbi_pct: number | string; ohio_biz_rate: number | string; city_rate: number | string }) | null
  return {
    ledger: (must(ledger) as LedgerRow[]).map(r => ({ ...r, day: String(r.day).slice(0, 10) })),
    clients: must(clients) as { id: string; name: string }[], subs: must(subs) as Subscription[], plans: must(plans) as Plan[],
    settings: must(settings) as BillingSettings,
    tax: t ? { ...t, qbi_pct: Number(t.qbi_pct), ohio_biz_rate: Number(t.ohio_biz_rate), city_rate: Number(t.city_rate) } : DEFAULT_TAX,
    taxPaid: must(taxPaid) as TaxPayment[], pays: must(pays) as Payment[], exps: must(exps) as Expense[], unpaid: must(unpaid) as Unpaid[],
  }
}
type Data = Awaited<ReturnType<typeof load>>

export default function Finance() {
  const today = useMemo(() => new Date(), [])
  const [year, setYear] = useState(today.getFullYear())
  const [tab, setTab] = useState<Tab>('overview')
  const { data, error, reload } = useData(() => load(year), [year])
  if (error) return <ErrorBox msg={error.includes('finance_ledger') ? 'The finance tables aren’t set up yet. Run the latest file in supabase/migrations in the Supabase SQL Editor, then refresh.' : error} />
  if (!data) return <Loading />
  const name = (id: string | null) => data.clients.find(c => c.id === id)?.name ?? (id ? 'Former client' : 'Business')
  const yearRows = inRange(data.ledger, `${year}-01-01`, `${year}-12-31`)

  function exportCsv() {
    const blob = new Blob([toCsv(yearRows, name)], { type: 'text/csv' })
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `best-websites-ledger-${year}.csv` })
    a.click(); URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <div className="head">
        <div><h1>Finance</h1><p>Money in, money out, sales tax and what to set aside for income tax. Counted when paid. Only you see this.</p></div>
        <div className="row">
          <select aria-label="Year" className="yearsel" value={year} onChange={e => setYear(Number(e.target.value))}>
            {[today.getFullYear(), today.getFullYear() - 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <button className="btn" onClick={exportCsv}>Download {year} as CSV</button>
        </div>
      </div>
      <div className="chips" role="tablist" aria-label="Section">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`chip${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'overview' && <Overview d={data} year={year} today={today} rows={yearRows} />}
      {tab === 'clients' && <ByClient d={data} rows={yearRows} name={name} year={year} />}
      {tab === 'sales' && <SalesTax d={data} year={year} today={today} onDone={reload} />}
      {tab === 'income' && <IncomeTax d={data} year={year} today={today} onDone={reload} />}
      {tab === 'entries' && <Entries d={data} year={year} name={name} onDone={reload} />}
    </>
  )
}

function useMrr(d: Data) {
  const price = (id: string) => d.plans.find(p => p.id === id)?.monthly_cents ?? 0
  return mrr(d.subs, price, d.settings.annual_free_months)
}

function projection(d: Data, today: Date, year: number) {
  const ytd = totals(inRange(d.ledger, `${year}-01-01`, `${year}-12-31`)).profit
  if (year !== today.getFullYear()) return { ytd, pace: 0, left: 0, projected: ytd }
  const pace = recentMonthlyProfit(d.ledger, today), left = monthsLeft(today)
  return { ytd, pace, left, projected: Math.round(projectYear(ytd, pace, left)) }
}

function Overview({ d, year, today, rows }: { d: Data; year: number; today: Date; rows: LedgerRow[] }) {
  const [p, setP] = useState<'month' | 'quarter' | 'year'>('year')
  const range = period(p, today, year)
  const t = totals(inRange(rows, range.from, range.to))
  const months = byMonth(rows, year)
  const yearT = totals(rows)
  const MRR = useMrr(d)
  const proj = projection(d, today, year)
  const est = estimateTax(proj.projected, d.tax)
  const setAside = Math.round(Math.max(0, t.profit) * est.effective)
  const unpaid = d.unpaid.reduce((a, o) => a + (o.total_cents ?? 0), 0)
  const curMonth = monthOf(today.toISOString())
  return (
    <>
      <div className="chips" aria-label="Period">
        {year === today.getFullYear() && ([['month', 'This month'], ['quarter', 'This quarter'], ['year', 'Year to date']] as const).map(([k, l]) =>
          <button key={k} className={`chip sm${p === k ? ' on' : ''}`} aria-pressed={p === k} onClick={() => setP(k)}>{l}</button>)}
      </div>
      <div className="stats">
        <div className="stat"><b>{whole(t.income)}</b><span>Collected, before sales tax</span></div>
        <div className="stat"><b>{whole(t.costs)}</b><span>Costs and expenses</span></div>
        <div className="stat"><b style={{ color: t.profit < 0 ? 'var(--bad)' : undefined }}>{whole(t.profit)}</b><span>Profit before income tax</span></div>
        <div className="stat"><b>{whole(setAside)}</b><span>Set aside for income tax ({Math.round(est.effective * 100)}%)</span></div>
        <div className="stat"><b>{whole(MRR)}</b><span>Monthly plan revenue (MRR). {whole(MRR * 12)} a year</span></div>
      </div>
      {unpaid > 0 && <div className="banner" style={{ marginBottom: 16 }}><span><b>{whole(unpaid)} not paid yet</b> on {d.unpaid.length} {d.unpaid.length === 1 ? 'order' : 'orders'}. It counts here once you mark it paid.</span><Link className="btn" to="/orders">See orders</Link></div>}
      <section className="card tbl" style={{ padding: 0 }}>
        <h2 style={{ padding: '18px 20px 0' }}>Profit and loss, {year}</h2>
        <table className="pl">
          <thead><tr><th>Month</th><th className="n">Plans</th><th className="n">Orders</th><th className="n">Other</th><th className="n">Costs</th><th className="n">Profit</th><th className="n">Sales tax collected</th></tr></thead>
          <tbody>
            {months.map(m => (
              <tr key={m.key} className={m.key === curMonth ? 'now' : m.key > curMonth ? 'future' : ''}>
                <td>{m.label}</td><td className="n">{whole(m.plans)}</td><td className="n">{whole(m.orders)}</td><td className="n">{whole(m.other)}</td>
                <td className="n">{m.costs ? `−${whole(m.costs)}` : whole(0)}</td><td className="n"><b style={{ color: m.profit < 0 ? 'var(--bad)' : undefined }}>{whole(m.profit)}</b></td><td className="n">{whole(m.salesTax)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th>{year}</th><th className="n">{whole(yearT.plans)}</th><th className="n">{whole(yearT.orders)}</th><th className="n">{whole(yearT.other)}</th><th className="n">−{whole(yearT.costs)}</th><th className="n">{whole(yearT.profit)}</th><th className="n">{whole(yearT.salesTax)}</th></tr></tfoot>
        </table>
      </section>
      {year === today.getFullYear() && (
        <p className="sm muted" style={{ marginTop: 10 }}>
          On pace for about <b>{whole(proj.projected)}</b> profit this year: {whole(proj.ytd)} so far plus {whole(proj.pace)} a month (the last three months’ average) for the rest of the year.
          See <b>Income tax</b> for what that means after taxes.
        </p>
      )}
    </>
  )
}

function ByClient({ d, rows, name, year }: { d: Data; rows: LedgerRow[]; name: (id: string | null) => string; year: number }) {
  const list = byClient(rows)
  const price = (id: string) => d.plans.find(p => p.id === id)?.monthly_cents ?? 0
  const ids = [...new Set([...d.clients.map(c => c.id), ...list.map(l => l.client_id)])]
  const data = ids.map(id => {
    const t = list.find(l => l.client_id === id) ?? { plans: 0, orders: 0, other: 0, income: 0, costs: 0, profit: 0, salesTax: 0 }
    const sub = d.subs.find(s => s.client_id === id)
    const m = sub ? mrr([sub], price, d.settings.annual_free_months) : 0
    const owed = d.unpaid.filter(o => o.client_id === id).reduce((a, o) => a + (o.total_cents ?? 0), 0)
    return { id, t, plan: sub ? d.plans.find(p => p.id === sub.plan_id)?.name ?? sub.plan_id : '', status: sub?.status ?? '', m, owed }
  }).filter(r => r.t.income || r.t.costs || r.m || r.owed || r.plan).sort((a, b) => b.t.profit - a.t.profit)
  return (
    <section className="card tbl" style={{ padding: 0 }}>
      <h2 style={{ padding: '18px 20px 0' }}>By client, {year}</h2>
      <table>
        <thead><tr><th>Client</th><th>Plan</th><th className="n">MRR</th><th className="n">Plan payments</th><th className="n">Orders and other</th><th className="n">Costs</th><th className="n">Profit</th><th className="n">Not paid yet</th></tr></thead>
        <tbody>
          {data.map(r => (
            <tr key={r.id || 'biz'}>
              <td>{r.id ? <Link to={`/clients/${r.id}`}>{name(r.id)}</Link> : <span className="muted">General business costs</span>}</td>
              <td>{r.plan}{r.status === 'past_due' && <span className="pill bad" style={{ marginLeft: 6 }}>Payment failed</span>}{r.status === 'not_started' && <div className="sm muted">Not started</div>}</td>
              <td className="n">{r.m ? whole(r.m) : '-'}</td><td className="n">{whole(r.t.plans)}</td><td className="n">{whole(r.t.orders + r.t.other)}</td>
              <td className="n">{r.t.costs ? `−${whole(r.t.costs)}` : '-'}</td><td className="n"><b style={{ color: r.t.profit < 0 ? 'var(--bad)' : undefined }}>{whole(r.t.profit)}</b></td>
              <td className="n">{r.owed ? whole(r.owed) : '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function SalesTax({ d, year, today, onDone }: { d: Data; year: number; today: Date; onDone: () => void }) {
  const toast = useToast()
  const [err, setErr] = useState('')
  const rows = salesTaxByMonth(inRange(d.ledger, `${year}-01-01`, `${year}-12-31`), d.taxPaid.filter(p => p.kind === 'sales'), year)
  const cur = monthOf(today.toISOString())
  const owed = rows.filter(r => r.key < cur).reduce((a, r) => a + r.owed, 0)
  const thisMonth = rows.find(r => r.key === cur)
  async function record(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const fd = new FormData(e.currentTarget)
    const amount = parseDollars(fd.get('amount'))
    if (amount == null || Number.isNaN(amount)) return setErr('Enter the amount you sent.')
    const { error } = await supabase.from('tax_payments').insert({ kind: 'sales', period: String(fd.get('period')), paid_on: String(fd.get('paid_on')), amount_cents: amount, notes: String(fd.get('notes')).trim() })
    if (error) return setErr(error.message)
    toast('Sales tax payment recorded.'); onDone()
  }
  const firstOwed = rows.find(r => r.key < cur && r.owed > 0)
  return (
    <div className="grid g2" style={{ alignItems: 'start' }}>
      <section className="card tbl" style={{ padding: 0 }}>
        <h2 style={{ padding: '18px 20px 0' }}>Sales tax, {year}</h2>
        <p className="sm muted" style={{ padding: '0 20px' }}>{ratePercent(Number(d.settings.sales_tax_rate))} collected on plans and orders, counted when the client pays.</p>
        <table>
          <thead><tr><th>Month</th><th className="n">Collected</th><th className="n">Sent to Ohio</th><th className="n">Still to send</th></tr></thead>
          <tbody>{rows.filter(r => r.key <= cur || r.collected).map(r => (
            <tr key={r.key} className={r.key === cur ? 'now' : ''}><td>{r.label}{r.key === cur && <span className="muted sm"> (so far)</span>}</td><td className="n">{exact(r.collected)}</td><td className="n">{r.sent ? exact(r.sent) : '-'}</td><td className="n">{r.owed ? <b>{exact(r.owed)}</b> : r.collected ? <span className="pill ok">Sent</span> : <span className="muted">-</span>}</td></tr>
          ))}</tbody>
        </table>
      </section>
      <div className="grid" style={{ alignContent: 'start' }}>
        <section className="card">
          <div className="stat" style={{ border: 0, padding: 0 }}><b>{exact(owed)}</b><span>To send to Ohio for past months{thisMonth?.collected ? `, plus ${exact(thisMonth.collected)} so far this month` : ''}</span></div>
          <p className="sm muted" style={{ marginTop: 10 }}>File and pay through the Ohio Business Gateway. Ohio sets you up to file monthly or twice a year based on how much you collect, so you can record one payment per month or a lump sum against the latest month.</p>
        </section>
        <form className="card" onSubmit={record}>
          <h2>Record a payment to Ohio</h2>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '0 12px' }}>
            <div className="field"><label htmlFor="st-period">For the month</label><select id="st-period" name="period" defaultValue={firstOwed?.key ?? cur}>{rows.map(r => <option key={r.key} value={r.key}>{r.label} {year}</option>)}</select></div>
            <div className="field"><label htmlFor="st-amt">Amount ($)</label><input type="text" inputMode="decimal" id="st-amt" name="amount" defaultValue={firstOwed ? (firstOwed.owed / 100).toFixed(2) : ''} /></div>
            <div className="field"><label htmlFor="st-on">Paid on</label><input type="date" id="st-on" name="paid_on" defaultValue={today.toISOString().slice(0, 10)} /></div>
            <div className="field"><label htmlFor="st-notes">Confirmation # (optional)</label><input type="text" id="st-notes" name="notes" /></div>
          </div>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn pri">Record payment</button>
        </form>
      </div>
    </div>
  )
}

function IncomeTax({ d, year, today, onDone }: { d: Data; year: number; today: Date; onDone: () => void }) {
  const toast = useToast()
  const proj = projection(d, today, year)
  const [whatIf, setWhatIf] = useState('')
  const [err, setErr] = useState('')
  const wi = parseDollars(whatIf)
  const profit = wi != null && !Number.isNaN(wi) ? wi : proj.projected
  const est = estimateTax(profit, d.tax)
  const paid = d.taxPaid.filter(p => p.kind !== 'sales')
  const paidTotal = paid.reduce((a, p) => a + p.amount_cents, 0)
  const due = estimateDueDates(year)
  const quarter = Math.round(est.total / 4)
  const todayIso = today.toISOString().slice(0, 10)

  async function saveSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const fd = new FormData(e.currentTarget)
    const other = parseDollars(fd.get('other'))
    if (Number.isNaN(other)) return setErr('Other income should be a dollar amount.')
    const { error } = await supabase.from('tax_settings').update({ filing_status: String(fd.get('filing')), other_income_cents: other ?? 0 }).eq('id', 1)
    if (error) return setErr(error.message)
    toast('Saved. The estimate now uses it.'); onDone()
  }
  async function recordPaid(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const fd = new FormData(e.currentTarget)
    const amount = parseDollars(fd.get('amount'))
    if (amount == null || Number.isNaN(amount)) return setErr('Enter the amount you paid.')
    const { error } = await supabase.from('tax_payments').insert({ kind: String(fd.get('kind')), period: String(fd.get('period')), paid_on: String(fd.get('paid_on')), amount_cents: amount })
    if (error) return setErr(error.message)
    toast('Estimated payment recorded.'); onDone()
  }

  const line = (label: string, v: number, note: string) => <tr><td>{label}<div className="sm muted">{note}</div></td><td className="n">{whole(v)}</td></tr>
  return (
    <>
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <section className="card">
          <h2>Estimated income tax for {year}</h2>
          <div className="field" style={{ maxWidth: 360 }}>
            <label htmlFor="wi">Profit for the year ($)</label>
            <input type="text" inputMode="decimal" id="wi" value={whatIf} placeholder={String(Math.round(proj.projected / 100))} onChange={e => setWhatIf(e.target.value)} />
            <small className="sm muted">{wi != null && !Number.isNaN(wi) ? <>What if. <button className="linkbtn" style={{ color: 'var(--gold)' }} onClick={() => setWhatIf('')}>Back to the projection</button></> : year === today.getFullYear() ? `Projected: ${whole(proj.ytd)} so far plus ${whole(proj.pace)} a month for the rest of the year. Type a number to try another.` : 'The year’s actual profit.'}</small>
          </div>
          <table className="taxtbl">
            <tbody>
              {line('Self-employment tax', est.se, '15.3% Social Security and Medicare on 92.35% of profit')}
              {line('Federal income tax', est.federal, `After half the self-employment tax, the ${d.tax.filing_status === 'joint' ? 'joint' : 'single'} standard deduction and the 20% business income deduction`)}
              {line('Ohio income tax', est.ohio, est.ohio ? 'Business income over $250,000 at 3%' : 'Ohio deducts the first $250,000 of business income, so none is due')}
              {line('Cincinnati earnings tax', est.city, `${ratePercent(d.tax.city_rate)} of net profit`)}
            </tbody>
            <tfoot>
              <tr><th>Total, about {Math.round(est.effective * 100)}% of profit</th><th className="n">{whole(est.total)}</th></tr>
              <tr><td>You keep</td><td className="n"><b>{whole(est.keep)}</b></td></tr>
            </tfoot>
          </table>
          <p className="sm muted" style={{ marginTop: 12 }}>An estimate to plan with, using 2026 rates. It leaves out retirement contributions, health insurance and credits. Check it with your accountant before you file.</p>
        </section>
        <div className="grid" style={{ alignContent: 'start' }}>
          <section className="card">
            <h2>Quarterly estimates</h2>
            <p className="sm muted" style={{ marginBottom: 10 }}>About {whole(quarter)} each quarter in total. Federal, Ohio and Cincinnati each take their own payment.</p>
            <ul className="list sm">
              {due.map((dd, i) => {
                const got = paid.filter(p => p.period === `${year} Q${i + 1}`).reduce((a, p) => a + p.amount_cents, 0)
                const past = dd < todayIso
                return (
                  <li key={dd} style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                    <div><b>Q{i + 1}</b> due {new Date(dd + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}{got > 0 && <div className="muted">Paid {whole(got)}</div>}</div>
                    {got >= quarter ? <span className="pill ok">Paid</span> : past ? <span className="pill bad">{got ? `${whole(quarter - got)} short` : 'Not paid'}</span> : <span className="pill fix">{whole(quarter - got)}</span>}
                  </li>
                )
              })}
            </ul>
            <p className="sm" style={{ marginTop: 10 }}>Paid so far: <b>{whole(paidTotal)}</b> of {whole(est.total)}. {paidTotal < est.total ? `${whole(est.total - paidTotal)} to go.` : 'Covered.'}</p>
          </section>
          <form className="card" onSubmit={recordPaid}>
            <h2>Record an estimated payment</h2>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '0 12px' }}>
              <div className="field"><label htmlFor="ip-kind">To</label><select id="ip-kind" name="kind"><option value="federal">Federal (IRS)</option><option value="ohio">Ohio</option><option value="city">Cincinnati</option></select></div>
              <div className="field"><label htmlFor="ip-q">Quarter</label><select id="ip-q" name="period">{[1, 2, 3, 4].map(q => <option key={q} value={`${year} Q${q}`}>Q{q}</option>)}</select></div>
              <div className="field"><label htmlFor="ip-amt">Amount ($)</label><input type="text" inputMode="decimal" id="ip-amt" name="amount" /></div>
              <div className="field"><label htmlFor="ip-on">Paid on</label><input type="date" id="ip-on" name="paid_on" defaultValue={todayIso} /></div>
            </div>
            <button className="btn pri">Record payment</button>
          </form>
          <form className="card" onSubmit={saveSettings}>
            <h2>Your household</h2>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '0 12px' }}>
              <div className="field"><label htmlFor="tx-f">Filing as</label><select id="tx-f" name="filing" defaultValue={d.tax.filing_status}><option value="single">Single</option><option value="joint">Married, filing jointly</option></select></div>
              <div className="field"><label htmlFor="tx-o">Other income a year ($)</label><input type="text" inputMode="decimal" id="tx-o" name="other" defaultValue={d.tax.other_income_cents / 100 || ''} placeholder="0" /></div>
            </div>
            <p className="sm muted" style={{ margin: '-4px 0 10px' }}>Such as a spouse’s wages. It moves the business profit into a higher bracket.</p>
            <button className="btn">Save</button>
          </form>
          {err && <p className="err" role="alert">{err}</p>}
        </div>
      </div>
      {paid.length > 0 && (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>Estimated payments made in {year}</h2>
          <ul className="list sm">{paid.map(p => <li key={p.id} style={{ gridTemplateColumns: 'auto minmax(0,1fr) auto' }}><time>{p.paid_on.slice(5)}</time><div>{TAX_KIND[p.kind]} · {p.period}</div><b>{whole(p.amount_cents)}</b></li>)}</ul>
        </section>
      )}
    </>
  )
}

function Entries({ d, year, name, onDone }: { d: Data; year: number; name: (id: string | null) => string; onDone: () => void }) {
  const toast = useToast()
  const [err, setErr] = useState('')
  const [withTax, setWithTax] = useState(true)
  const rate = Number(d.settings.sales_tax_rate)
  const today = new Date().toISOString().slice(0, 10)

  async function addExpense(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const form = e.currentTarget, fd = new FormData(form)
    const amount = parseDollars(fd.get('amount'))
    if (amount == null || Number.isNaN(amount)) return setErr('Enter the expense amount.')
    const { error } = await supabase.from('expenses').insert({ spent_on: String(fd.get('on')), category: String(fd.get('cat')), description: String(fd.get('desc')).trim(), amount_cents: amount, client_id: String(fd.get('client')) || null })
    if (error) return setErr(error.message)
    toast('Expense added.'); form.reset(); onDone()
  }
  async function addPayment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const form = e.currentTarget, fd = new FormData(form)
    const amount = parseDollars(fd.get('amount'))
    if (amount == null || Number.isNaN(amount)) return setErr('Enter the amount before sales tax.')
    const { error } = await supabase.from('payments').insert({ paid_on: String(fd.get('on')), client_id: String(fd.get('client')) || null, kind: String(fd.get('kind')), method: String(fd.get('method')), amount_cents: amount, tax_cents: withTax ? Math.round(amount * rate) : 0, description: String(fd.get('desc')).trim() })
    if (error) return setErr(error.message)
    toast('Payment recorded.'); form.reset(); onDone()
  }
  async function remove(table: 'expenses' | 'payments', id: string) {
    const { error } = await supabase.from(table).delete().eq('id', id)
    if (error) return setErr(error.message)
    toast('Removed.'); onDone()
  }
  const clientSelect = (id: string, label: string) => (
    <div className="field"><label htmlFor={id}>{label}</label><select id={id} name="client" defaultValue=""><option value="">{label.includes('optional') ? 'None' : 'Pick a client'}</option>{d.clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
  )

  return (
    <>
      {err && <p className="err" role="alert" style={{ marginBottom: 12 }}>{err}</p>}
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <section className="card">
          <h2>Expenses</h2>
          <form onSubmit={addExpense}>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '0 12px' }}>
              <div className="field"><label htmlFor="ex-on">Date</label><input type="date" id="ex-on" name="on" defaultValue={today} /></div>
              <div className="field"><label htmlFor="ex-amt">Amount ($)</label><input type="text" inputMode="decimal" id="ex-amt" name="amount" /></div>
              <div className="field"><label htmlFor="ex-cat">Category</label><select id="ex-cat" name="cat">{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></div>
              {clientSelect('ex-client', 'For a client (optional)')}
            </div>
            <div className="field"><label htmlFor="ex-desc">What it was</label><input type="text" id="ex-desc" name="desc" placeholder="Hosting renewal, freelancer for the Kessler site" /></div>
            <button className="btn pri">Add expense</button>
          </form>
          <p className="sm muted" style={{ marginTop: 10 }}>Supplier costs for catalog orders go on the order itself, in Orders.</p>
          {d.exps.length > 0 && <ul className="list sm" style={{ marginTop: 14 }}>{d.exps.map(x => (
            <li key={x.id} style={{ gridTemplateColumns: 'auto minmax(0,1fr) auto' }}><time>{x.spent_on.slice(5)}</time>
              <div>{x.category}{x.description && `: ${x.description}`}{x.client_id && <span className="muted"> · {name(x.client_id)}</span>}</div>
              <div className="row" style={{ gap: 8 }}><b>{dollars(x.amount_cents)}</b><button className="linkbtn" style={{ color: 'var(--bad)' }} onClick={() => remove('expenses', x.id)} aria-label={`Remove ${x.category} expense`}>Remove</button></div></li>
          ))}</ul>}
        </section>
        <section className="card">
          <h2>Payments</h2>
          <p className="sm muted" style={{ marginBottom: 10 }}>Card and bank plan payments land here by themselves. Record a plan paid by Venmo, PayPal or check, or income outside the catalog. Mark catalog orders paid in Orders.</p>
          <form onSubmit={addPayment}>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '0 12px' }}>
              {clientSelect('pa-client', 'Client')}
              <div className="field"><label htmlFor="pa-on">Paid on</label><input type="date" id="pa-on" name="on" defaultValue={today} /></div>
              <div className="field"><label htmlFor="pa-kind">For</label><select id="pa-kind" name="kind"><option value="plan">Monthly plan</option><option value="other">Other work</option></select></div>
              <div className="field"><label htmlFor="pa-m">Paid with</label><select id="pa-m" name="method" defaultValue="venmo">{Object.entries(PAID_VIA).filter(([k]) => k).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div className="field"><label htmlFor="pa-amt">Amount before tax ($)</label><input type="text" inputMode="decimal" id="pa-amt" name="amount" /></div>
              <div className="field"><label htmlFor="pa-desc">Note (optional)</label><input type="text" id="pa-desc" name="desc" placeholder="December plan" /></div>
            </div>
            <label className="sm row" style={{ gap: 6, marginBottom: 12 }}><input type="checkbox" checked={withTax} onChange={e => setWithTax(e.target.checked)} /> They also paid {ratePercent(rate)} sales tax</label>
            <button className="btn pri">Record payment</button>
          </form>
          {d.pays.length > 0 && <ul className="list sm" style={{ marginTop: 14 }}>{d.pays.map(p => (
            <li key={p.id} style={{ gridTemplateColumns: 'auto minmax(0,1fr) auto' }}><time>{p.paid_on.slice(5)}</time>
              <div>{name(p.client_id)} · {p.description || (p.kind === 'plan' ? 'Plan' : 'Other')} <span className="muted">· {PAID_VIA[p.method] ?? p.method}{p.tax_cents ? ` · ${dollars(p.tax_cents)} tax` : ''}</span></div>
              <div className="row" style={{ gap: 8 }}><b>{dollars(p.amount_cents)}</b>{!p.stripe_invoice_id && <button className="linkbtn" style={{ color: 'var(--bad)' }} onClick={() => remove('payments', p.id)} aria-label="Remove payment">Remove</button>}</div></li>
          ))}</ul>}
          {d.pays.length === 0 && <p className="muted sm" style={{ marginTop: 12 }}>No payments recorded in {year} yet.</p>}
        </section>
      </div>
    </>
  )
}
