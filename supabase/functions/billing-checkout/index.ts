// Starts a plan: sends the owner (or staff on their behalf) to Stripe's hosted checkout.
// Bank account (ACH) is offered first, card second. Sales tax is added on top.
import { HttpError, admin, caller, handle, json, mayManage, productId, returnUrl, stripe, taxRateId } from '../_shared/billing.ts'
import { annualCents, monthlyCents, newClientCents } from '../_shared/pricing.ts'

Deno.serve(req => handle(req, async () => {
  const db = admin()
  const me = await caller(req, db)
  const { client_id, plan_id, interval } = await req.json() as { client_id?: string; plan_id?: string; interval?: string }
  if (!client_id) throw new HttpError(400, 'Missing client.')
  mayManage(me, client_id)
  const every = interval === 'year' ? 'year' : 'month'

  const [{ data: client }, { data: sub }, { data: set }] = await Promise.all([
    db.from('clients').select('id,name').eq('id', client_id).single(),
    db.from('subscriptions').select('*').eq('client_id', client_id).maybeSingle(),
    db.from('billing_settings').select('annual_free_months').eq('id', 1).single(),
  ])
  if (!client) throw new HttpError(404, 'Client not found.')
  if (sub?.stripe_subscription_id && ['active', 'past_due'].includes(sub.status)) {
    throw new HttpError(409, 'This plan is already running. Use Manage billing to change the payment method.')
  }
  // Owners can only start the plan staff set up for them, or pick one if none is set.
  const planId = sub?.plan_id ?? plan_id
  if (!planId) throw new HttpError(400, 'Pick a plan first.')
  if (me.role !== 'staff' && sub && plan_id && plan_id !== sub.plan_id) throw new HttpError(403, 'Ask your team to change your plan.')
  const { data: plan } = await db.from('plans').select('*').eq('id', planId).eq('active', true).single()
  if (!plan) throw new HttpError(404, 'That plan is not available.')

  // Staff-assigned clients pay the plan price (or their own price); self sign-ups pay the new-client price.
  const monthly = sub ? monthlyCents(plan, sub.price_override_cents) : newClientCents(plan)
  const amount = every === 'year' ? annualCents(monthly, set?.annual_free_months ?? 1) : monthly
  if (amount <= 0) throw new HttpError(400, 'This plan has no price set.')

  const s = stripe()
  let customer = sub?.stripe_customer_id as string | undefined
  if (!customer) {
    const c = await s.customers.create({ name: client.name, email: me.role === 'client' ? me.email : undefined, metadata: { client_id } })
    customer = c.id
  }
  await db.from('subscriptions').upsert({
    client_id, plan_id: planId, billing_interval: every, stripe_customer_id: customer,
    status: sub?.status === 'canceled' ? 'not_started' : (sub?.status ?? 'not_started'),
    // Lock in today's price, so later changes to the plan's list price don't change what this client pays.
    price_override_cents: monthly,
  })

  const session = await s.checkout.sessions.create({
    mode: 'subscription',
    customer,
    payment_method_types: ['us_bank_account', 'card'],
    line_items: [{
      quantity: 1,
      price_data: { currency: 'usd', product: await productId(s, db, plan), unit_amount: amount, recurring: { interval: every } },
      tax_rates: [await taxRateId(s, db)],
    }],
    subscription_data: { metadata: { client_id, plan_id: planId } },
    metadata: { client_id, plan_id: planId },
    success_url: returnUrl(req, me.role === 'staff' ? `/clients/${client_id}?billing=started` : '/plan?billing=started'),
    cancel_url: returnUrl(req, me.role === 'staff' ? `/clients/${client_id}` : '/plan'),
  })
  return json({ url: session.url })
}))
