import { test } from 'node:test'
import assert from 'node:assert/strict'
import { needsQuote, orderTotals, priceFromCost, priceLabel, profitCents, vendorMentions } from './orderMath.ts'

const base = { price_cents: null, price_max_cents: null, monthly_cents: null, setup_cents: null, quote_only: false, unit: 'each' }

test('price labels read plainly', () => {
  assert.equal(priceLabel({ ...base, price_cents: 3100, unit: 'box of 500' }), '$31 per box of 500')
  assert.equal(priceLabel({ ...base, price_cents: 10000, unit: 'hour' }), '$100 an hour')
  assert.equal(priceLabel({ ...base, price_cents: 22500, price_max_cents: 45000, unit: 'video' }), '$225 to $450')
  assert.equal(priceLabel({ ...base, monthly_cents: 2000, setup_cents: 5000 }), '$20 a month plus $50 setup')
  assert.equal(priceLabel({ ...base, quote_only: true }), 'Priced by quote')
  assert.equal(priceLabel(base), 'Priced by quote')
})
test('order totals match the database', () => {
  const cards = { ...base, price_cents: 3100, unit: 'box of 500' }
  assert.deepEqual(orderTotals(cards, 2, false, 0.078), { quote: false, unit: 3100, subtotal: 6200, tax: 484, total: 6684, monthly: null, monthlyTax: null })
  const hours = { ...base, price_cents: 10000, unit: 'hour' }
  const r = orderTotals(hours, 3, true, 0.078)
  assert.equal(r.quote, false); if (!r.quote) { assert.equal(r.unit, 15000); assert.equal(r.total, 48510) }
  const widget = { ...base, monthly_cents: 2000, setup_cents: 5000 }
  const w = orderTotals(widget, 2, false, 0.078)
  if (!w.quote) { assert.equal(w.subtotal, 5000); assert.equal(w.tax, 390); assert.equal(w.monthly, 4000); assert.equal(w.monthlyTax, 312) }
})
test('ranges and quote-only items need a quote', () => {
  assert.equal(needsQuote({ ...base, price_cents: 22500, price_max_cents: 45000 }), true)
  assert.deepEqual(orderTotals({ ...base, price_cents: 22500, price_max_cents: 45000 }, 2, false, 0.078), { quote: true, low: 45000, high: 90000 })
  assert.equal(needsQuote({ ...base, price_cents: 3100 }), false)
})
test('profit and cost-plus pricing', () => {
  assert.equal(profitCents(6200, 5000, 899), 301)
  assert.equal(profitCents(null, 5000, 0), null)
  assert.equal(priceFromCost(2500, 25), 3100)
  assert.equal(priceFromCost(12000, 25), 15000)
})
test('vendor names are caught in client-facing text', () => {
  const v = ['Vistaprint', 'Elfsight', 'Runway', '']
  assert.deepEqual(vendorMentions('Printed by VistaPrint, shipped fast', v), ['Vistaprint'])
  assert.deepEqual(vendorMentions('Elfsight reviews widget', v), ['Elfsight'])
  assert.deepEqual(vendorMentions('A runway-style hero video', v), ['Runway'])
  assert.deepEqual(vendorMentions('Business cards on thick stock', v), [])
})
test('dollar input', async () => {
  const { parseDollars } = await import('./orderMath.ts')
  assert.equal(parseDollars('$1,250.50'), 125050)
  assert.equal(parseDollars(' 31 '), 3100)
  assert.equal(parseDollars(''), null)
  assert.ok(Number.isNaN(parseDollars('abc')))
  assert.ok(Number.isNaN(parseDollars('-5')))
})
