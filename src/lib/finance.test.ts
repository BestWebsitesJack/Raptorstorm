import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byClient, byMonth, monthsLeft, mrr, period, recentMonthlyProfit, salesTaxByMonth, toCsv, totals, type LedgerRow } from './finance.ts'

const R = (day: string, kind: LedgerRow['kind'], amount: number, tax = 0, client: string | null = 'a'): LedgerRow => ({ day, kind, client_id: client, label: 'x', amount_cents: amount, tax_cents: tax, method: '', ref: day + kind })
const rows = [R('2026-10-05', 'plan', 50000, 3900), R('2026-11-05', 'plan', 50000, 3900), R('2026-11-09', 'order', 6200, 484), R('2026-11-10', 'order_cost', -5800),
  R('2026-11-20', 'expense', -2500, 0, null), R('2026-12-05', 'plan', 50000, 3900, 'b'), R('2026-12-06', 'fee', -1480, 0, 'b'), R('2026-12-07', 'other', 10000, 780, 'b')]

test('totals', () => {
  assert.deepEqual(totals(rows), { plans: 150000, orders: 6200, other: 10000, income: 166200, costs: 9780, profit: 156420, salesTax: 12964 })
})
test('by month and client', () => {
  const m = byMonth(rows, 2026)
  assert.equal(m.length, 12)
  assert.equal(m[10].profit, 50000 + 6200 - 5800 - 2500)
  assert.equal(m[0].income, 0)
  const c = byClient(rows)
  assert.equal(c.find(x => x.client_id === 'b')!.profit, 58520)
  assert.equal(c.find(x => x.client_id === '')!.costs, 2500)
})
test('periods', () => {
  const d = new Date(2026, 11, 13)
  assert.deepEqual(period('month', d), { from: '2026-12-01', to: '2026-12-31' })
  assert.deepEqual(period('quarter', d), { from: '2026-10-01', to: '2026-12-31' })
  assert.deepEqual(period('year', d), { from: '2026-01-01', to: '2026-12-31' })
  assert.deepEqual(period('month', d, 2025), { from: '2025-01-01', to: '2025-12-31' })
  assert.deepEqual(period('quarter', new Date(2026, 1, 3)), { from: '2026-01-01', to: '2026-03-31' })
})
test('recent pace and months left', () => {
  // Sep (0), Oct (50000), Nov (47900) before December
  assert.equal(recentMonthlyProfit(rows, new Date(2026, 11, 13)), Math.round((0 + 50000 + 47900) / 3))
  assert.ok(Math.abs(monthsLeft(new Date(2026, 11, 31))) < 0.001)
  assert.ok(Math.abs(monthsLeft(new Date(2026, 0, 1)) - (11 + 30 / 31)) < 0.001)
})
test('MRR counts paying plans; yearly is spread over 12 months', () => {
  const price = (id: string) => ({ pro: 50000, care: 15000 } as Record<string, number>)[id]
  assert.equal(mrr([
    { status: 'active', plan_id: 'pro', price_override_cents: null, billing_interval: 'month' },
    { status: 'past_due', plan_id: 'care', price_override_cents: 12000, billing_interval: 'month' },
    { status: 'active', plan_id: 'care', price_override_cents: null, billing_interval: 'year' },
    { status: 'not_started', plan_id: 'pro', price_override_cents: null, billing_interval: 'month' },
  ], price, 1), 50000 + 12000 + Math.round(15000 * 11 / 12))
})
test('sales tax owed after payments', () => {
  const s = salesTaxByMonth(rows, [{ period: '2026-11', amount_cents: 4000 }], 2026)
  assert.deepEqual(s[10], { key: '2026-11', label: 'Nov', collected: 4384, sent: 4000, owed: 384 })
  assert.equal(s[11].owed, 4680)
})
test('csv escapes', () => {
  const csv = toCsv([{ ...R('2026-12-01', 'order', 6200, 484), label: 'Cards, "rush"' }], () => 'Harlan & Reyes')
  assert.equal(csv.split('\n')[1], '2026-12-01,order,Harlan & Reyes,"Cards, ""rush""",62.00,4.84,')
})
