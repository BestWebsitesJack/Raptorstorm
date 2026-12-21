// Pure helpers that turn ledger rows into the finance dashboard's numbers. Cents throughout.

export interface LedgerRow { day: string; kind: 'plan' | 'other' | 'order' | 'order_cost' | 'expense' | 'fee'; client_id: string | null; label: string; amount_cents: number; tax_cents: number; method: string; ref: string }
export interface Totals { plans: number; orders: number; other: number; income: number; costs: number; profit: number; salesTax: number }

export const monthOf = (day: string) => day.slice(0, 7)
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function totals(rows: LedgerRow[]): Totals {
  const t: Totals = { plans: 0, orders: 0, other: 0, income: 0, costs: 0, profit: 0, salesTax: 0 }
  for (const r of rows) {
    if (r.kind === 'plan') t.plans += r.amount_cents
    else if (r.kind === 'order') t.orders += r.amount_cents
    else if (r.kind === 'other') t.other += r.amount_cents
    else t.costs += -r.amount_cents
    t.salesTax += r.tax_cents
  }
  t.income = t.plans + t.orders + t.other
  t.profit = t.income - t.costs
  return t
}

export const inRange = (rows: LedgerRow[], from: string, to: string) => rows.filter(r => r.day >= from && r.day <= to)

/** Twelve months of totals for one year. */
export function byMonth(rows: LedgerRow[], year: number) {
  return MONTHS.map((m, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`
    return { key, label: m, ...totals(rows.filter(r => monthOf(r.day) === key)) }
  })
}

export function byClient(rows: LedgerRow[]) {
  const m = new Map<string, LedgerRow[]>()
  for (const r of rows) { const k = r.client_id ?? ''; m.set(k, [...(m.get(k) ?? []), r]) }
  return [...m.entries()].map(([client_id, rs]) => ({ client_id, ...totals(rs) }))
}

/** Start and end (inclusive) of this month, this quarter, or the year so far, for a given today. */
export function period(kind: 'month' | 'quarter' | 'year', today: Date, year = today.getFullYear()) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const end = (y: number, m: number) => `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}`
  if (year !== today.getFullYear()) return { from: `${year}-01-01`, to: `${year}-12-31` }
  const m = today.getMonth() + 1
  if (kind === 'month') return { from: `${year}-${pad(m)}-01`, to: end(year, m) }
  if (kind === 'quarter') { const q = Math.floor((m - 1) / 3) * 3 + 1; return { from: `${year}-${pad(q)}-01`, to: end(year, q + 2) } }
  return { from: `${year}-01-01`, to: `${year}-12-31` }
}

/** Average monthly profit over the last three full months before today's month. */
export function recentMonthlyProfit(rows: LedgerRow[], today: Date) {
  const keys = [1, 2, 3].map(k => { const d = new Date(today.getFullYear(), today.getMonth() - k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })
  const p = keys.map(k => totals(rows.filter(r => monthOf(r.day) === k)).profit)
  return Math.round(p.reduce((a, b) => a + b, 0) / keys.length)
}

/** Months left in the year after today, counting the rest of this month as a fraction. */
export function monthsLeft(today: Date) {
  const dim = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
  return 11 - today.getMonth() + (dim - today.getDate()) / dim
}

export interface SubLike { status: string; plan_id: string; price_override_cents: number | null; billing_interval: 'month' | 'year' }
/** Monthly recurring revenue from plans that are paying (active or catching up on a failed payment). */
export function mrr(subs: SubLike[], planPrice: (id: string) => number, annualFreeMonths: number) {
  let total = 0
  for (const s of subs) {
    if (s.status !== 'active' && s.status !== 'past_due') continue
    const monthly = s.price_override_cents ?? planPrice(s.plan_id)
    total += s.billing_interval === 'year' ? Math.round((monthly * (12 - annualFreeMonths)) / 12) : monthly
  }
  return total
}

/** Sales tax collected each month and what's still to send, after payments to Ohio. */
export function salesTaxByMonth(rows: LedgerRow[], paid: { period: string; amount_cents: number }[], year: number) {
  return byMonth(rows, year).map(m => {
    const sent = paid.filter(p => p.period === m.key).reduce((a, p) => a + p.amount_cents, 0)
    return { key: m.key, label: m.label, collected: m.salesTax, sent, owed: Math.max(0, m.salesTax - sent) }
  })
}

const csvCell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
export function toCsv(rows: LedgerRow[], clientName: (id: string | null) => string) {
  const head = ['Date', 'Type', 'Client', 'Description', 'Amount', 'Sales tax', 'Paid with']
  const body = rows.map(r => [r.day, r.kind, clientName(r.client_id), r.label, (r.amount_cents / 100).toFixed(2), (r.tax_cents / 100).toFixed(2), r.method])
  return [head, ...body].map(l => l.map(csvCell).join(',')).join('\n')
}
