export interface CatalogEntry {
  id: string; kind: 'addon' | 'product'; category: string; name: string; description: string; unit: string
  price_cents: number | null; price_max_cents: number | null; monthly_cents: number | null; setup_cents: number | null
  min_qty: number; reorder_months: number | null; quote_only: boolean; rush_allowed: boolean; sort: number
}
export interface ClientCatalogEntry extends CatalogEntry { price_note: string }
export interface CatalogItem extends CatalogEntry { active: boolean; featured_rank: number | null; image_url: string; is_new?: boolean }
export interface CatalogCost { item_id: string; cost_cents: number | null; markup_pct: number; vendor: string; vendor_sku: string; notes: string }
export interface PlanPrice { item_id: string; plan_id: string; price_cents: number | null; price_max_cents: number | null; monthly_cents: number | null; setup_cents: number | null; note: string }
export interface ClientPrice { client_id: string; item_id: string; price_cents: number | null; monthly_cents: number | null; setup_cents: number | null }
export interface Order {
  id: string; number: number; client_id: string; item_id: string | null; item_name: string; unit: string; qty: number; rush: boolean
  unit_cents: number | null; setup_cents: number; monthly_cents: number | null; estimate_low_cents: number | null; estimate_high_cents: number | null
  subtotal_cents: number | null; tax_rate: number; tax_cents: number | null; total_cents: number | null; client_notes: string
  status: string; invoice_status: 'not_invoiced' | 'invoiced' | 'paid'; paid_via: string; paid_on?: string | null; created_at: string; updated_at: string
}
export interface OrderCost { order_id: string; cost_cents: number | null; shipping_cents: number | null; vendor: string; vendor_ref: string; notes: string }

export const OPEN = ['quote_requested', 'quoted', 'requested', 'in_progress', 'ordered', 'shipped']
export const INVOICE_LABEL: Record<string, string> = { not_invoiced: 'Not invoiced', invoiced: 'Invoiced', paid: 'Paid' }
export const PAID_VIA: Record<string, string> = { '': 'Not paid yet', stripe: 'Card or bank (online)', venmo: 'Venmo', paypal: 'PayPal', check: 'Check', cash: 'Cash', other: 'Other' }
