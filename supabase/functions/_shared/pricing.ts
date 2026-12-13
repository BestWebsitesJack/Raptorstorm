// Plan pricing and sales tax math, shared by the app and the billing functions.
// Pure TypeScript with no imports, so both Vite and Deno can load it.

export interface PlanPrice { monthly_cents: number; new_client_cents?: number | null }

/** The monthly price this client pays: their own price if set, else the plan's. */
export function monthlyCents(plan: PlanPrice, overrideCents?: number | null): number {
  return overrideCents ?? plan.monthly_cents
}

/** The monthly price shown to a client who hasn't started a plan yet. */
export function newClientCents(plan: PlanPrice): number {
  return plan.new_client_cents ?? plan.monthly_cents
}

/** Annual prepay: twelve months less the free months. */
export function annualCents(monthly: number, freeMonths: number): number {
  return monthly * Math.max(0, 12 - freeMonths)
}

/** Sales tax in cents, rounded half up to the cent. rate is a fraction such as 0.078. */
export function taxCents(amountCents: number, rate: number): number {
  return Math.round(amountCents * rate + 1e-9)
}

export function withTax(amountCents: number, rate: number) {
  const tax = taxCents(amountCents, rate)
  return { subtotal: amountCents, tax, total: amountCents + tax }
}

/** Extra hours beyond what the plan includes this month, and what they cost. */
export function overage(hoursUsed: number, included: number, hourCents: number) {
  const extra = Math.max(0, Math.round((hoursUsed - included) * 100) / 100)
  return { extra, cents: Math.round(extra * hourCents) }
}

export const dollars = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 ? 2 : 0 })

/** Ohio sales tax rates are written as percentages with up to 4 decimals, e.g. 7.8. */
export const ratePercent = (rate: number) => `${Math.round(rate * 1e6) / 1e4}%`
