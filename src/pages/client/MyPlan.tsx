import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useClientCtx } from './context'
import { supabase } from '../../lib/supabase'
import { must, useData } from '../../lib/useData'
import { useToast } from '../../lib/toast'
import { STATUS_LABEL, annualCents, billing, dollars, firstOfThisMonth, longDate, newClientCents, overage, ratePercent, withTax, type Plan, type TimeEntry } from '../../lib/billing'
import { shortDate } from '../../lib/brand'

export default function MyPlan() {
  const { data, reload, asStaff } = useClientCtx()
  const toast = useToast()
  const [params] = useSearchParams()
  const [busy, setBusy] = useState('')
  const [yearly, setYearly] = useState(false)
  const b = data.billing, set = data.settings, rate = Number(set.sales_tax_rate)
  const plans = data.plans
  const current = plans.find(p => p.id === b.plan_id) ?? null
  const time = useData(async () => must(await supabase.from('time_entries').select('*').eq('client_id', data.client.id)
    .gte('worked_on', firstOfThisMonth()).order('worked_on', { ascending: false })) as TimeEntry[], [data.client.id])

  const running = b.status === 'active' || b.status === 'past_due' || b.status === 'paused'
  const used = Number(b.hours_used) || 0
  const included = Number(current?.included_hours ?? 0)
  const over = overage(used, included, set.extra_hour_cents)
  const monthly = b.monthly_cents ?? 0
  const charge = b.billing_interval === 'year' ? annualCents(monthly, set.annual_free_months) : monthly

  async function go(fn: 'billing-checkout' | 'billing-portal', body: object, key: string) {
    if (asStaff) return toast('This is a read-only preview. Use the billing card on the client page instead.')
    setBusy(key)
    try {
      const r = await billing(fn, { client_id: data.client.id, ...body })
      if (r.url) window.location.assign(r.url)
    } catch (e) { toast((e as Error).message) }
    setBusy('')
  }

  async function request(p: Plan) {
    if (asStaff) return toast('This is a read-only preview.')
    setBusy(p.id)
    const { error } = await supabase.rpc('request_plan_change', { c: data.client.id, plan: p.id })
    setBusy('')
    if (error) return toast(error.message)
    toast(`Request sent. Your Best Websites team will confirm the move to ${p.name}, usually within a day.`)
    reload()
  }

  const priceFor = (p: Plan) => (b.status === 'none' ? newClientCents(p) : p.id === b.plan_id ? monthly : p.monthly_cents)
  const requested = plans.find(p => p.id === b.open_request)

  return (
    <>
      <div className="head"><div><h1>My plan</h1><p>What your monthly plan includes, the hours used this month, and your billing.</p></div></div>
      {params.get('billing') === 'started' && <div className="banner okb"><span><b>Thanks, you’re all set.</b> It can take a minute for your plan to show as active. Bank payments can take a few days to clear.</span></div>}

      {current ? (
        <div className="grid g2">
          <section className="card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0 }}>{current.name} plan</h2>
              <span className={`pill ${STATUS_LABEL[b.status].k}`}>{STATUS_LABEL[b.status].l}</span>
            </div>
            <p className="muted" style={{ margin: '6px 0 14px' }}>{current.summary}</p>
            <div className="price"><b>{dollars(charge)}</b> a {b.billing_interval === 'year' ? 'year' : 'month'}
              <span className="muted sm"> plus {ratePercent(rate)} sales tax ({dollars(withTax(charge, rate).tax)}), {dollars(withTax(charge, rate).total)} in total</span></div>
            {b.current_period_end && running && <p className="sm muted" style={{ marginTop: 4 }}>Next payment {longDate(b.current_period_end)}</p>}
            <ul className="ticks">{current.features.map(f => <li key={f}>{f}</li>)}</ul>
            <p className="sm muted">Turnaround: {current.turnaround}.</p>
            <div className="row" style={{ marginTop: 14 }}>
              {running
                ? <button className="btn pri" disabled={!!busy} onClick={() => go('billing-portal', {}, 'portal')}>{busy === 'portal' ? 'Opening…' : b.status === 'active' ? 'Manage billing' : 'Update payment method'}</button>
                : <>
                    <button className="btn gold" disabled={!!busy} onClick={() => go('billing-checkout', { interval: yearly ? 'year' : 'month' }, 'start')}>{busy === 'start' ? 'Opening…' : 'Set up autopay'}</button>
                    <label className="sm row" style={{ gap: 6 }}><input type="checkbox" checked={yearly} onChange={e => setYearly(e.target.checked)} /> Pay yearly and get {set.annual_free_months} month free ({dollars(annualCents(monthly, set.annual_free_months))} a year)</label>
                  </>}
            </div>
            {!running && <p className="sm muted" style={{ marginTop: 8 }}>You can pay from your bank account or by card. You’ll be taken to a secure payment page.</p>}
          </section>

          <section className="card">
            <h2>Hours this month</h2>
            <div className="meter" role="img" aria-label={`${used} of ${included} hours used`}><i style={{ background: over.extra > 0 ? 'var(--warn)' : undefined, width: `${Math.min(100, included ? (used / included) * 100 : used ? 100 : 0)}%` }} /></div>
            <p style={{ marginTop: 8 }}><b>{used} of {included} {included === 1 ? 'hour' : 'hours'}</b> used. Unused hours don’t carry over.</p>
            {over.extra > 0 && <p className="sm" style={{ color: 'var(--warn)', marginTop: 4 }}>{over.extra} extra {over.extra === 1 ? 'hour' : 'hours'} at {dollars(set.extra_hour_cents)} an hour ({dollars(over.cents)} plus tax), billed separately.</p>}
            {time.data?.length ? (
              <ul className="list sm" style={{ marginTop: 12 }}>{time.data.map(t => <li key={t.id}><time>{shortDate(t.worked_on + 'T12:00:00')}</time><div>{t.description || 'Website work'} <span className="muted">· {Number(t.hours)} h</span></div></li>)}</ul>
            ) : <p className="muted sm" style={{ marginTop: 12 }}>No hours logged yet this month.</p>}
          </section>
        </div>
      ) : (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2 style={{ marginBottom: 6 }}>Pick a plan to get started</h2>
          <p className="muted">Every plan is billed monthly, with sales tax added. Pay yearly to get {set.annual_free_months} month free. Not sure which fits? Ask your Best Websites team.</p>
        </div>
      )}

      <h2 style={{ margin: '28px 0 6px' }}>{current ? 'Compare plans' : 'Plans'}</h2>
      {requested && <p className="sm" style={{ marginBottom: 10 }}><span className="pill fix">Requested</span> You asked to move to {requested.name}. Your team will confirm the change and the new price.</p>}
      <div className="plans">
        {plans.map(p => {
          const isCurrent = p.id === b.plan_id
          return (
            <section key={p.id} className={`card plan${isCurrent ? ' on' : ''}`}>
              <h3>{p.name}</h3>
              <div className="price"><b>{dollars(priceFor(p))}</b> a month</div>
              <p className="sm muted">{p.summary}</p>
              <ul className="ticks sm">{p.features.map(f => <li key={f}>{f}</li>)}</ul>
              <div style={{ marginTop: 'auto' }}>
                {isCurrent ? <span className="pill ok">Your plan</span>
                  : b.status === 'none' ? <button className="btn gold" disabled={!!busy} onClick={() => go('billing-checkout', { plan_id: p.id, interval: 'month' }, p.id)}>{busy === p.id ? 'Opening…' : `Choose ${p.name}`}</button>
                  : b.open_request === p.id ? <span className="pill fix">Requested</span>
                  : <button className="btn" disabled={!!busy} onClick={() => request(p)}>{(current && p.monthly_cents > current.monthly_cents) ? `Upgrade to ${p.name}` : `Switch to ${p.name}`}</button>}
              </div>
            </section>
          )
        })}
      </div>
      <p className="sm muted" style={{ marginTop: 12 }}>Extra hours are {dollars(set.extra_hour_cents)} an hour. Prices don’t include {ratePercent(rate)} sales tax.</p>
    </>
  )
}
