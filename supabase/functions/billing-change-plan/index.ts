// Staff only: change a client's plan, price or billing interval. If the plan is already
// running in Stripe, the subscription is updated with a prorated charge or credit.
import { HttpError, admin, caller, handle, json, productId, stripe, taxRateId } from '../_shared/billing.ts'
import { annualCents, monthlyCents } from '../_shared/pricing.ts'

Deno.serve(req => handle(req, async () => {
  const db = admin()
  const me = await caller(req, db)
  if (me.role !== 'staff') throw new HttpError(403, 'Staff only.')
  const body = await req.json() as { client_id?: string; plan_id?: string; price_override_cents?: number | null; interval?: string }
  const { client_id, plan_id } = body
  if (!client_id || !plan_id) throw new HttpError(400, 'Missing client or plan.')
  const override = body.price_override_cents ?? null
  if (override !== null && (!Number.isInteger(override) || override < 0)) throw new HttpError(400, 'Price must be a whole number of cents, 0 or more.')

  const [{ data: plan }, { data: sub }, { data: set }] = await Promise.all([
    db.from('plans').select('*').eq('id', plan_id).single(),
    db.from('subscriptions').select('*').eq('client_id', client_id).maybeSingle(),
    db.from('billing_settings').select('annual_free_months').eq('id', 1).single(),
  ])
  if (!plan) throw new HttpError(404, 'Plan not found.')
  const every = body.interval === 'year' || body.interval === 'month' ? body.interval : (sub?.billing_interval ?? 'month')

  let stripeUpdated = false
  if (sub?.stripe_subscription_id && ['active', 'past_due'].includes(sub.status)) {
    const s = stripe()
    const live = await s.subscriptions.retrieve(sub.stripe_subscription_id)
    const item = live.items.data[0]
    const monthly = monthlyCents(plan, override)
    const amount = every === 'year' ? annualCents(monthly, set?.annual_free_months ?? 1) : monthly
    await s.subscriptions.update(live.id, {
      items: [{ id: item.id, price_data: { currency: 'usd', product: await productId(s, db, plan), unit_amount: amount, recurring: { interval: every } }, tax_rates: [await taxRateId(s, db)] }],
      proration_behavior: 'create_prorations',
      metadata: { client_id, plan_id },
    })
    stripeUpdated = true
  }

  // A running plan keeps a locked-in price; a plan that hasn't started follows the list price unless one is set.
  const price = stripeUpdated ? monthlyCents(plan, override) : override
  const { error } = await db.from('subscriptions').upsert({ client_id, plan_id, price_override_cents: price, billing_interval: every })
  if (error) throw new HttpError(500, error.message)
  await db.from('plan_requests').update({ status: 'done', decided_at: new Date().toISOString() })
    .eq('client_id', client_id).eq('status', 'new').eq('to_plan', plan_id)
  return json({ ok: true, stripeUpdated })
}))
