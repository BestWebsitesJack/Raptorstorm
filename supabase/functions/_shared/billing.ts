// Helpers shared by the billing functions. Runs on Supabase Edge Functions (Deno).
import Stripe from 'npm:stripe@17.7.0'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.49.4'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

export class HttpError extends Error { constructor(public status: number, message: string) { super(message) } }

export function env(name: string): string {
  const v = Deno.env.get(name)
  if (!v) throw new HttpError(500, `Billing isn't set up yet: the ${name} secret is missing in Supabase.`)
  return v
}

export const stripe = () => new Stripe(env('STRIPE_SECRET_KEY'), { httpClient: Stripe.createFetchHttpClient() })

/** Service-role client: bypasses row level security, so only use it after checking the caller. */
export const admin = (): SupabaseClient =>
  createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

export interface Caller { id: string; email: string; role: 'staff' | 'client'; client_id: string | null }

/** Who is calling, from their sign-in token. */
export async function caller(req: Request, db: SupabaseClient): Promise<Caller> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) throw new HttpError(401, 'Please sign in again.')
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Please sign in again.')
  const { data: p } = await db.from('profiles').select('id,email,role,client_id').eq('id', data.user.id).single()
  if (!p) throw new HttpError(403, 'No profile for this account.')
  return p as Caller
}

export function mayManage(c: Caller, clientId: string) {
  if (c.role === 'staff' || c.client_id === clientId) return
  throw new HttpError(403, 'Not allowed.')
}

export function returnUrl(req: Request, path: string) {
  const origin = req.headers.get('origin') ?? Deno.env.get('APP_URL') ?? ''
  if (!/^https?:\/\//.test(origin)) throw new HttpError(400, 'Missing app address. Set the APP_URL secret in Supabase.')
  return origin.replace(/\/$/, '') + path
}

/** A Stripe tax rate matching the current setting. Tax rates can't change in Stripe, so make a new one when the rate changes. */
export async function taxRateId(s: Stripe, db: SupabaseClient): Promise<string> {
  const { data: set } = await db.from('billing_settings').select('*').eq('id', 1).single()
  if (!set) throw new HttpError(500, 'Billing settings are missing. Run the latest database migration.')
  const pct = Math.round(Number(set.sales_tax_rate) * 1e6) / 1e4
  if (set.stripe_tax_rate_id) {
    const tr = await s.taxRates.retrieve(set.stripe_tax_rate_id)
    if (tr.active && tr.percentage === pct && tr.display_name === 'Sales tax') return tr.id
  }
  const tr = await s.taxRates.create({ display_name: 'Sales tax', description: set.sales_tax_label, jurisdiction: 'OH', percentage: pct, inclusive: false })
  await db.from('billing_settings').update({ stripe_tax_rate_id: tr.id }).eq('id', 1)
  return tr.id
}

/** One Stripe product per plan. Only the plan's own name is sent, never any vendor name. */
export async function productId(s: Stripe, db: SupabaseClient, plan: { id: string; name: string; stripe_product_id: string | null }) {
  const name = `${plan.name} plan`
  if (plan.stripe_product_id) {
    const p = await s.products.update(plan.stripe_product_id, { name })
    if (p.active) return p.id
  }
  const p = await s.products.create({ name, metadata: { plan_id: plan.id } })
  await db.from('plans').update({ stripe_product_id: p.id }).eq('id', plan.id)
  return p.id
}

export async function handle(req: Request, fn: () => Promise<Response>) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try { return await fn() }
  catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status)
    console.error(e)
    const msg = e instanceof Error ? e.message : String(e)
    return json({ error: `Billing error: ${msg}` }, 500)
  }
}
