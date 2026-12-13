import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { annualCents, dollars, ratePercent, withTax, type BillingSettings, type Plan } from '../../lib/billing'
import { ErrorBox, Loading } from '../../components/Shell'

async function load() {
  const [plans, settings] = await Promise.all([
    supabase.from('plans').select('*').order('sort'),
    supabase.from('billing_settings').select('*').eq('id', 1).single(),
  ])
  return { plans: must(plans) as Plan[], settings: must(settings) as BillingSettings }
}

const toCents = (v: FormDataEntryValue | null) => {
  const s = String(v ?? '').replace(/[$,\s]/g, '')
  if (!s) return null
  const n = Math.round(Number(s) * 100)
  return Number.isFinite(n) && n >= 0 ? n : NaN
}

export default function Plans() {
  const toast = useToast()
  const { data, error, reload } = useData(load, [])
  const [err, setErr] = useState('')
  if (error) return <ErrorBox msg={error} />
  if (!data) return <Loading />
  const rate = Number(data.settings.sales_tax_rate)

  async function savePlan(e: FormEvent<HTMLFormElement>, p: Plan) {
    e.preventDefault(); setErr('')
    const f = new FormData(e.currentTarget)
    const monthly = toCents(f.get('monthly')), fresh = toCents(f.get('new'))
    if (monthly === null || Number.isNaN(monthly)) return setErr(`${p.name}: enter a monthly price.`)
    if (Number.isNaN(fresh)) return setErr(`${p.name}: the new-client price isn’t a number.`)
    const hours = Number(f.get('hours'))
    if (!(hours >= 0)) return setErr(`${p.name}: included hours must be 0 or more.`)
    const { error } = await supabase.from('plans').update({
      name: String(f.get('name')).trim() || p.name, monthly_cents: monthly, new_client_cents: fresh,
      included_hours: hours, turnaround: String(f.get('turnaround')).trim(), summary: String(f.get('summary')).trim(),
      features: String(f.get('features')).split('\n').map(s => s.trim()).filter(Boolean), active: f.get('active') === 'on',
    }).eq('id', p.id)
    if (error) return setErr(error.message)
    toast(`${p.name} saved. New sign-ups see the new price. Clients already paying keep the price they signed up at. Change it on their page if needed.`)
    reload()
  }

  async function saveSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const f = new FormData(e.currentTarget)
    const pct = Number(String(f.get('rate')).replace('%', ''))
    const hour = toCents(f.get('hour'))
    if (!(pct >= 0 && pct < 20)) return setErr('Sales tax should be a percent, like 7.8.')
    if (hour === null || Number.isNaN(hour)) return setErr('Enter the extra hour rate.')
    const { error } = await supabase.from('billing_settings').update({
      sales_tax_rate: Math.round(pct * 100) / 10000, sales_tax_label: String(f.get('label')).trim(),
      grace_days: Number(f.get('grace')) || 0, extra_hour_cents: hour, annual_free_months: Number(f.get('free')) || 0,
    }).eq('id', 1)
    if (error) return setErr(error.message)
    toast('Billing settings saved. New invoices use them.')
    reload()
  }

  return (
    <>
      <div className="head"><div><h1>Plans and pricing</h1><p>Change prices and what each plan includes at any time. To give one client a different price, set it on that client’s page.</p></div></div>
      {err && <p className="err" role="alert" style={{ marginBottom: 12 }}>{err}</p>}
      <div className="plans">
        {data.plans.map(p => (
          <form key={p.id} className="card plan" onSubmit={e => savePlan(e, p)}>
            <div className="field"><label htmlFor={`pn-${p.id}`}>Plan name</label><input type="text" id={`pn-${p.id}`} name="name" defaultValue={p.name} /></div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '0 10px' }}>
              <div className="field"><label htmlFor={`pm-${p.id}`}>Monthly ($)</label><input type="text" inputMode="decimal" id={`pm-${p.id}`} name="monthly" defaultValue={p.monthly_cents / 100} /></div>
              <div className="field"><label htmlFor={`pf-${p.id}`}>New clients ($)</label><input type="text" inputMode="decimal" id={`pf-${p.id}`} name="new" defaultValue={p.new_client_cents == null ? '' : p.new_client_cents / 100} placeholder="Same" /></div>
              <div className="field"><label htmlFor={`ph-${p.id}`}>Hours included</label><input type="number" step="0.25" min={0} id={`ph-${p.id}`} name="hours" defaultValue={Number(p.included_hours)} /></div>
              <div className="field"><label htmlFor={`pt-${p.id}`}>Turnaround</label><input type="text" id={`pt-${p.id}`} name="turnaround" defaultValue={p.turnaround} /></div>
            </div>
            <p className="sm muted" style={{ marginTop: -6, marginBottom: 10 }}>
              Client pays {dollars(withTax(p.monthly_cents, rate).total)} a month with tax, or {dollars(annualCents(p.monthly_cents, data.settings.annual_free_months))} a year plus tax.
            </p>
            <div className="field"><label htmlFor={`ps-${p.id}`}>One-line summary</label><input type="text" id={`ps-${p.id}`} name="summary" defaultValue={p.summary} /></div>
            <div className="field"><label htmlFor={`px-${p.id}`}>What’s included (one per line)</label><textarea id={`px-${p.id}`} name="features" rows={6} defaultValue={p.features.join('\n')} /></div>
            <label className="sm row" style={{ gap: 6, marginBottom: 12 }}><input type="checkbox" name="active" defaultChecked={p.active} /> Show to clients</label>
            <button className="btn pri" style={{ marginTop: 'auto' }}>Save {p.name}</button>
          </form>
        ))}
      </div>

      <form className="card" style={{ marginTop: 16, maxWidth: 720 }} onSubmit={saveSettings}>
        <h2>Billing settings</h2>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,200px),1fr))', gap: '0 14px' }}>
          <div className="field"><label htmlFor="s-rate">Sales tax (%)</label><input type="text" inputMode="decimal" id="s-rate" name="rate" defaultValue={Math.round(rate * 1e6) / 1e4} /></div>
          <div className="field"><label htmlFor="s-label">Tax name on invoices</label><input type="text" id="s-label" name="label" defaultValue={data.settings.sales_tax_label} /></div>
          <div className="field"><label htmlFor="s-hour">Extra hour ($)</label><input type="text" inputMode="decimal" id="s-hour" name="hour" defaultValue={data.settings.extra_hour_cents / 100} /></div>
          <div className="field"><label htmlFor="s-grace">Pause work after a failed payment (days)</label><input type="number" min={0} max={60} id="s-grace" name="grace" defaultValue={data.settings.grace_days} /></div>
          <div className="field"><label htmlFor="s-free">Free months when paying yearly</label><input type="number" min={0} max={6} id="s-free" name="free" defaultValue={data.settings.annual_free_months} /></div>
        </div>
        <p className="sm muted" style={{ marginBottom: 12 }}>Currently {ratePercent(rate)}. Check your county’s rate with the Ohio Department of Taxation when it changes.</p>
        <button className="btn pri">Save settings</button>
      </form>
    </>
  )
}
