// Pure helpers for catalog prices and order totals. No imports beyond pricing, so Node can test them.
import { dollars, withTax } from '../../supabase/functions/_shared/pricing.ts'

export interface PriceFields {
  price_cents: number | null; price_max_cents: number | null; monthly_cents: number | null; setup_cents: number | null
  quote_only: boolean; unit: string
}

const per = (unit: string) => (/^(each|hour|month)$/.test(unit) ? (unit === 'each' ? '' : ` an ${unit === 'hour' ? 'hour' : 'month'}`) : ` per ${unit}`)

/** How a price reads to an owner: "$31 per box of 500", "$225 to $450", "$15 a month plus $50 setup", "Quote". */
export function priceLabel(i: PriceFields): string {
  if (i.quote_only || (i.price_cents == null && i.monthly_cents == null)) return 'Priced by quote'
  const parts: string[] = []
  if (i.price_cents != null) {
    parts.push(i.price_max_cents != null ? `${dollars(i.price_cents)} to ${dollars(i.price_max_cents)}` : `${dollars(i.price_cents)}${per(i.unit)}`)
  }
  if (i.monthly_cents != null) parts.push(`${dollars(i.monthly_cents)} a month`)
  let s = parts.join(' plus ')
  if (i.setup_cents) s += ` plus ${dollars(i.setup_cents)} setup`
  return s
}

export const needsQuote = (i: PriceFields) => i.quote_only || i.price_max_cents != null || (i.price_cents == null && i.monthly_cents == null)

/** The same totals place_order() works out in the database, for the live preview before ordering. */
export function orderTotals(i: PriceFields, qty: number, rush: boolean, rate: number) {
  if (needsQuote(i)) {
    return { quote: true as const, low: i.price_cents != null ? i.price_cents * qty : null, high: i.price_max_cents != null ? i.price_max_cents * qty : null }
  }
  const unit = i.price_cents == null ? 0 : rush ? Math.round(i.price_cents * 1.5) : i.price_cents
  const t = withTax(unit * qty + (i.setup_cents ?? 0), rate)
  const monthly = i.monthly_cents != null ? i.monthly_cents * qty : null
  return { quote: false as const, unit, ...t, monthly, monthlyTax: monthly != null ? withTax(monthly, rate).tax : null }
}

/** Order profit before income tax: what we billed (without sales tax) less what it cost us. */
export const profitCents = (subtotal: number | null, cost: number | null, shipping: number | null) =>
  subtotal == null ? null : subtotal - (cost ?? 0) - (shipping ?? 0)

/** Price from cost plus markup, rounded to the whole dollar. */
export const priceFromCost = (cost: number, markupPct: number) => Math.round((cost * (1 + markupPct / 100)) / 100) * 100

/** Vendor names that appear in text a client will see. Case-insensitive, whole words. */
export function vendorMentions(text: string, vendors: string[]): string[] {
  const names = [...new Set(vendors.map(v => v.trim()).filter(v => v.length > 1))]
  return names.filter(v => new RegExp(`(^|[^a-z0-9])${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`, 'i').test(text))
}

export const ORDER_STATUS: Record<string, { l: string; k: 'ok' | 'fix' | 'bad' }> = {
  quote_requested: { l: 'Quote requested', k: 'fix' }, quoted: { l: 'Quote ready', k: 'fix' }, requested: { l: 'Ordered', k: 'fix' },
  in_progress: { l: 'In progress', k: 'fix' }, ordered: { l: 'In production', k: 'fix' }, shipped: { l: 'On its way', k: 'fix' },
  delivered: { l: 'Delivered', k: 'ok' }, canceled: { l: 'Canceled', k: 'bad' },
}

/** "$1,250.50" or "31" to cents. Empty is null; anything else unreadable is NaN. */
export function parseDollars(v: unknown): number | null {
  const s = String(v ?? '').replace(/[$,\s]/g, '')
  if (!s) return null
  const n = Math.round(Number(s) * 100)
  return Number.isFinite(n) && n >= 0 ? n : NaN
}

/** Vendors we never show to clients, on top of any supplier names typed into the catalog. */
export const KNOWN_VENDORS = ['Vistaprint', 'Elfsight', 'Runway']
