import { supabase } from './supabase'
export * from '../../supabase/functions/_shared/pricing.ts'
export { isPaused } from '../../supabase/functions/_shared/status.ts'

export interface Plan {
  id: string; name: string; monthly_cents: number; new_client_cents: number | null; included_hours: number
  turnaround: string; summary: string; features: string[]; sort: number; active: boolean
}
export interface Subscription {
  client_id: string; plan_id: string; price_override_cents: number | null; billing_interval: 'month' | 'year'
  status: 'not_started' | 'active' | 'past_due' | 'canceled'; past_due_since: string | null; current_period_end: string | null
  stripe_customer_id: string | null; stripe_subscription_id: string | null
}
export interface BillingSettings { sales_tax_rate: number; sales_tax_label: string; grace_days: number; extra_hour_cents: number; annual_free_months: number }
/** What the owner may see, from the client_billing function. status adds 'none' and 'paused'. */
export interface ClientBilling {
  plan_id: string | null; monthly_cents: number | null; billing_interval: 'month' | 'year'
  status: 'none' | 'not_started' | 'active' | 'past_due' | 'paused' | 'canceled'
  pause_on: string | null; current_period_end: string | null; has_customer: boolean; hours_used: number; open_request: string | null
}
export interface PlanRequest { id: string; client_id: string; from_plan: string | null; to_plan: string; status: string; created_at: string }
export interface TimeEntry { id: string; client_id: string; worked_on: string; hours: number; description: string }

export const STATUS_LABEL: Record<string, { l: string; k: 'ok' | 'fix' | 'bad' }> = {
  none: { l: 'No plan', k: 'fix' }, not_started: { l: 'Not started', k: 'fix' }, active: { l: 'Active', k: 'ok' },
  past_due: { l: 'Payment failed', k: 'bad' }, paused: { l: 'Paused', k: 'bad' }, canceled: { l: 'Canceled', k: 'fix' },
}

export const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
export const firstOfThisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01` }

/** Calls one of the billing Edge Functions and returns its JSON, or throws a readable message. */
export async function billing<T = { url?: string }>(fn: 'billing-checkout' | 'billing-portal' | 'billing-change-plan', body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body })
  if (!error) return data as T
  const ctx = (error as { context?: Response }).context
  if (ctx && typeof ctx.json === 'function') {
    const j = await ctx.json().catch(() => null) as { error?: string } | null
    if (j?.error) throw new Error(j.error)
  }
  if (/Failed to send|FunctionsFetchError|404/i.test(error.message)) throw new Error('Online billing isn’t switched on yet. The billing functions need to be deployed (see the README).')
  throw new Error(error.message)
}
