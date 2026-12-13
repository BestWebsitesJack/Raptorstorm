// Opens Stripe's hosted billing page, where owners update their bank account or card and see invoices.
import { HttpError, admin, caller, handle, json, mayManage, returnUrl, stripe } from '../_shared/billing.ts'

Deno.serve(req => handle(req, async () => {
  const db = admin()
  const me = await caller(req, db)
  const { client_id } = await req.json() as { client_id?: string }
  if (!client_id) throw new HttpError(400, 'Missing client.')
  mayManage(me, client_id)
  const { data: sub } = await db.from('subscriptions').select('stripe_customer_id').eq('client_id', client_id).maybeSingle()
  if (!sub?.stripe_customer_id) throw new HttpError(404, 'No billing account yet. Start a plan first.')
  const session = await stripe().billingPortal.sessions.create({
    customer: sub.stripe_customer_id,
    return_url: returnUrl(req, me.role === 'staff' ? `/clients/${client_id}` : '/plan'),
  })
  return json({ url: session.url })
}))
