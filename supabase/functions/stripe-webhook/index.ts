// Stripe tells us when a plan starts, renews, fails to charge or ends.
// Deploy with --no-verify-jwt: Stripe signs the request instead of a Supabase token.
import Stripe from 'npm:stripe@17.7.0'
import { admin, env, json } from '../_shared/billing.ts'
import { mapStatus, pastDueSince } from '../_shared/status.ts'

const crypto = Stripe.createSubtleCryptoProvider()

Deno.serve(async req => {
  const s = new Stripe(env('STRIPE_SECRET_KEY'), { httpClient: Stripe.createFetchHttpClient() })
  let event: Stripe.Event
  try {
    event = await s.webhooks.constructEventAsync(await req.text(), req.headers.get('Stripe-Signature') ?? '', env('STRIPE_WEBHOOK_SECRET'), undefined, crypto)
  } catch (e) {
    return json({ error: `Bad signature: ${e instanceof Error ? e.message : e}` }, 400)
  }
  const db = admin()

  async function findRow(subId: string | null, customer: string | null, clientId?: string) {
    let q = db.from('subscriptions').select('*')
    if (clientId) q = q.eq('client_id', clientId)
    else if (subId) q = q.eq('stripe_subscription_id', subId)
    else if (customer) q = q.eq('stripe_customer_id', customer)
    else return null
    const { data } = await q.maybeSingle()
    if (!data && subId && customer) {
      const { data: byCustomer } = await db.from('subscriptions').select('*').eq('stripe_customer_id', customer).maybeSingle()
      return byCustomer
    }
    return data
  }

  async function syncSubscription(sub: Stripe.Subscription) {
    const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer.id
    const row = await findRow(sub.id, customer, sub.metadata?.client_id)
    if (!row) return
    // A replaced subscription must not overwrite the client's current one.
    if (row.stripe_subscription_id && row.stripe_subscription_id !== sub.id && sub.status === 'canceled') return
    const item = sub.items.data[0] as Stripe.SubscriptionItem & { current_period_end?: number }
    const end = (sub as Stripe.Subscription & { current_period_end?: number }).current_period_end ?? item?.current_period_end
    const status = mapStatus(sub.status)
    await db.from('subscriptions').update({
      stripe_subscription_id: sub.id,
      stripe_customer_id: customer,
      status,
      past_due_since: pastDueSince(status, row.past_due_since, new Date()),
      current_period_end: end ? new Date(end * 1000).toISOString() : row.current_period_end,
      billing_interval: item?.price?.recurring?.interval === 'year' ? 'year' : 'month',
    }).eq('client_id', row.client_id)
  }

  switch (event.type) {
    case 'checkout.session.completed': {
      const cs = event.data.object as Stripe.Checkout.Session
      if (cs.mode === 'subscription' && cs.subscription) {
        await syncSubscription(await s.subscriptions.retrieve(typeof cs.subscription === 'string' ? cs.subscription : cs.subscription.id))
      }
      break
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await syncSubscription(event.data.object as Stripe.Subscription)
      break
    case 'invoice.payment_failed':
    case 'invoice.paid': {
      const inv = event.data.object as Stripe.Invoice & { subscription?: string | { id: string } | null; parent?: { subscription_details?: { subscription?: string } } }
      const subId = typeof inv.subscription === 'string' ? inv.subscription : inv.subscription?.id ?? inv.parent?.subscription_details?.subscription
      if (subId) await syncSubscription(await s.subscriptions.retrieve(subId))
      break
    }
  }
  return json({ received: true })
})
