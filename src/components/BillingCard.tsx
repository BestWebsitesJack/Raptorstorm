import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { must, useData } from '../lib/useData'
import { useToast } from '../lib/toast'
import { STATUS_LABEL, billing, dollars, firstOfThisMonth, isPaused, longDate, monthlyCents, overage, withTax,
  type BillingSettings, type Plan, type PlanRequest, type Subscription, type TimeEntry } from '../lib/billing'
import { shortDate } from '../lib/brand'

async function load(id: string) {
  const [plans, sub, settings, time, req] = await Promise.all([
    supabase.from('plans').select('*').order('sort'),
    supabase.from('subscriptions').select('*').eq('client_id', id).maybeSingle(),
    supabase.from('billing_settings').select('*').eq('id', 1).single(),
    supabase.from('time_entries').select('*').eq('client_id', id).gte('worked_on', firstOfThisMonth()).order('worked_on', { ascending: false }),
    supabase.from('plan_requests').select('*').eq('client_id', id).eq('status', 'new').maybeSingle(),
  ])
  return {
    plans: must(plans) as Plan[], sub: must(sub) as Subscription | null, settings: must(settings) as BillingSettings,
    time: must(time) as TimeEntry[], req: must(req) as PlanRequest | null,
  }
}

/** Staff card on a client page: plan, price, billing status, payment links and the time log. */
export default function BillingCard({ clientId, onChange }: { clientId: string; onChange: () => void }) {
  const toast = useToast()
  const { data, error, reload } = useData(() => load(clientId), [clientId])
  const [busy, setBusy] = useState('')
  const [link, setLink] = useState('')
  const [planId, setPlanId] = useState('')
  if (error) return <section className="card err">Billing: {error}</section>
  if (!data) return <section className="card muted">Loading billing…</section>
  const { plans, sub, settings, time, req } = data
  const rate = Number(settings.sales_tax_rate)
  const plan = plans.find(p => p.id === sub?.plan_id)
  const running = !!sub?.stripe_subscription_id && (sub.status === 'active' || sub.status === 'past_due')
  const paused = !!sub && isPaused(sub.status, sub.past_due_since, settings.grace_days, new Date())
  const shown = !sub ? 'none' : paused ? 'paused' : sub.status
  const used = time.reduce((a, t) => a + Number(t.hours), 0)
  const over = overage(used, Number(plan?.included_hours ?? 0), settings.extra_hour_cents)
  const chosen = plans.find(p => p.id === (planId || sub?.plan_id || req?.to_plan)) ?? plans[0]
  const refresh = () => { reload(); onChange() }

  async function savePlan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const pid = String(f.get('plan'))
    const raw = String(f.get('price')).replace(/[$,\s]/g, '')
    const override = raw === '' ? null : Math.round(Number(raw) * 100)
    if (override !== null && !(override >= 0)) return toast('The price needs to be a number, like 500.')
    const interval = String(f.get('interval'))
    setBusy('plan')
    try {
      if (running) {
        const r = await billing<{ stripeUpdated: boolean }>('billing-change-plan', { client_id: clientId, plan_id: pid, price_override_cents: override, interval })
        toast(r.stripeUpdated ? 'Plan changed. Stripe adds a prorated charge or credit to the next invoice.' : 'Plan saved.')
      } else {
        const { error } = await supabase.from('subscriptions').upsert({ client_id: clientId, plan_id: pid, price_override_cents: override, billing_interval: interval })
        if (error) throw error
        await supabase.from('plan_requests').update({ status: 'done', decided_at: new Date().toISOString() }).eq('client_id', clientId).eq('status', 'new').eq('to_plan', pid)
        toast('Plan saved. Send the owner a payment link, or they can set up autopay from My plan.')
      }
      setPlanId(''); refresh()
    } catch (e) { toast((e as Error).message) }
    setBusy('')
  }

  async function payLink() {
    setBusy('link'); setLink('')
    try {
      const r = await billing('billing-checkout', { client_id: clientId, interval: sub?.billing_interval ?? 'month' })
      if (r.url) { setLink(r.url); await navigator.clipboard?.writeText(r.url).catch(() => {}); toast('Payment link copied. It works for 24 hours.') }
    } catch (e) { toast((e as Error).message) }
    setBusy('')
  }

  async function portal() {
    setBusy('portal')
    try { const r = await billing('billing-portal', { client_id: clientId }); if (r.url) window.open(r.url, '_blank', 'noopener') }
    catch (e) { toast((e as Error).message) }
    setBusy('')
  }

  async function decline() {
    if (!req) return
    const { error } = await supabase.from('plan_requests').update({ status: 'declined', decided_at: new Date().toISOString() }).eq('id', req.id)
    if (error) return toast(error.message)
    toast('Request closed. Let the owner know why.'); refresh()
  }

  async function logTime(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget, f = new FormData(form)
    const hours = Number(f.get('hours'))
    if (!(hours > 0 && hours <= 24)) return toast('Hours should be between 0.25 and 24.')
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('time_entries').insert({ client_id: clientId, hours, worked_on: String(f.get('date')), description: String(f.get('desc')).trim(), created_by: u.user?.id })
    if (error) return toast(error.message)
    form.reset(); toast('Time logged. The owner sees it under My plan.'); refresh()
  }

  async function removeTime(t: TimeEntry) {
    const { error } = await supabase.from('time_entries').delete().eq('id', t.id)
    if (error) return toast(error.message)
    refresh()
  }

  const reqPlan = plans.find(p => p.id === req?.to_plan)
  const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

  return (
    <>
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>Plan and billing</h2><span className={`pill ${STATUS_LABEL[shown].k}`}>{STATUS_LABEL[shown].l}</span></div>
        {req && reqPlan && (
          <div className="banner" style={{ marginTop: 12 }}>
            <span><b>The owner asked to move to {reqPlan.name}.</b> Pick it below and save to apply it.</span>
            <div className="row"><button className="btn" onClick={() => setPlanId(reqPlan.id)}>Use {reqPlan.name}</button><button className="linkbtn" style={{ color: 'var(--ink)' }} onClick={decline}>Decline</button></div>
          </div>
        )}
        {sub?.status === 'past_due' && (
          <p className="err" style={{ marginTop: 10 }}>{paused ? 'Work is paused: the payment failed more than ' + settings.grace_days + ' days ago.' : `Payment failed${sub.past_due_since ? ` on ${longDate(sub.past_due_since)}` : ''}. Work pauses ${sub.past_due_since ? `on ${longDate(new Date(new Date(sub.past_due_since).getTime() + settings.grace_days * 864e5).toISOString())}` : `after ${settings.grace_days} days`} unless it’s paid.`}</p>
        )}
        {plan && sub && (
          <dl className="kv">
            <dt>Plan</dt><dd>{plan.name}</dd>
            <dt>Price</dt><dd>{dollars(monthlyCents(plan, sub.price_override_cents))} a month{sub.price_override_cents != null && sub.price_override_cents !== plan.monthly_cents ? ' (this client’s price)' : ''}, {dollars(withTax(monthlyCents(plan, sub.price_override_cents), rate).total)} with tax</dd>
            <dt>Billing</dt><dd>{sub.billing_interval === 'year' ? 'Yearly' : 'Monthly'}{sub.current_period_end ? `, next payment ${longDate(sub.current_period_end)}` : ''}</dd>
            <dt>Autopay</dt><dd>{running ? 'Set up in Stripe' : sub.stripe_customer_id ? 'Started, not finished' : 'Not set up yet'}</dd>
          </dl>
        )}
        <form onSubmit={savePlan} key={`${sub?.plan_id}-${sub?.price_override_cents}-${planId}`}>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,140px),1fr))', gap: '0 12px', marginTop: 10 }}>
            <div className="field"><label htmlFor="b-plan">Plan</label>
              <select id="b-plan" name="plan" defaultValue={chosen?.id} onChange={e => setPlanId(e.target.value)}>{plans.map(p => <option key={p.id} value={p.id}>{p.name} · {dollars(p.monthly_cents)}</option>)}</select></div>
            <div className="field"><label htmlFor="b-price">This client’s price ($)</label>
              <input type="text" inputMode="decimal" id="b-price" name="price" placeholder={chosen ? String(chosen.monthly_cents / 100) : ''}
                defaultValue={sub && sub.plan_id === chosen?.id && sub.price_override_cents != null ? sub.price_override_cents / 100 : ''} /></div>
            <div className="field"><label htmlFor="b-int">Billing</label>
              <select id="b-int" name="interval" defaultValue={sub?.billing_interval ?? 'month'}><option value="month">Monthly</option><option value="year">Yearly ({settings.annual_free_months} month free)</option></select></div>
          </div>
          {chosen?.new_client_cents != null && <p className="sm muted" style={{ marginTop: -6, marginBottom: 10 }}>{chosen.name} is {dollars(chosen.new_client_cents)} for new clients. Leave the price blank to use {dollars(chosen.monthly_cents)}.</p>}
          <div className="row">
            <button className="btn pri" disabled={!!busy}>{busy === 'plan' ? 'Saving…' : sub ? 'Save plan' : 'Assign plan'}</button>
            {sub && !running && <button type="button" className="btn" disabled={!!busy} onClick={payLink}>{busy === 'link' ? 'Creating…' : 'Copy payment link'}</button>}
            {sub?.stripe_customer_id && <button type="button" className="btn" disabled={!!busy} onClick={portal}>Billing portal</button>}
          </div>
        </form>
        {link && <div className="linkout">{link}</div>}
      </section>

      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>Time this month</h2>
          <span className="sm"><b>{Math.round(used * 100) / 100}</b> of {Number(plan?.included_hours ?? 0)} h</span></div>
        {over.extra > 0 && <p className="sm" style={{ color: 'var(--warn)', marginTop: 6 }}>{over.extra} h over the plan: {dollars(over.cents)} plus tax to bill.</p>}
        <form className="timeform" onSubmit={logTime}>
          <input type="text" name="desc" placeholder="What you did (the owner sees this)" aria-label="What you did" />
          <div className="inline">
            <input type="date" name="date" defaultValue={iso} aria-label="Date" required />
            <input type="number" name="hours" step="0.25" min="0.25" max="24" placeholder="Hours" aria-label="Hours" required style={{ width: 96 }} />
            <button className="btn">Log time</button>
          </div>
        </form>
        {time.length > 0 && <ul className="list sm" style={{ marginTop: 12 }}>{time.map(t => (
          <li key={t.id}><time>{shortDate(t.worked_on + 'T12:00:00')}</time>
            <div className="row" style={{ justifyContent: 'space-between' }}><span>{t.description || 'Website work'} · {Number(t.hours)} h</span>
              <button className="linkbtn" style={{ color: 'var(--muted)' }} aria-label={`Delete ${t.hours} hours on ${t.worked_on}`} onClick={() => removeTime(t)}>Delete</button></div></li>
        ))}</ul>}
      </section>
    </>
  )
}
