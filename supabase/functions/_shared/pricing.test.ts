import { test } from 'node:test'
import assert from 'node:assert/strict'
import { annualCents, monthlyCents, newClientCents, overage, taxCents, withTax, dollars, ratePercent } from './pricing.ts'

test('plan price uses the client override when set', () => {
  assert.equal(monthlyCents({ monthly_cents: 50000 }, null), 50000)
  assert.equal(monthlyCents({ monthly_cents: 50000 }, 45000), 45000)
  assert.equal(monthlyCents({ monthly_cents: 50000 }, 0), 0)
})
test('new clients see the new-client price', () => {
  assert.equal(newClientCents({ monthly_cents: 50000, new_client_cents: 60000 }), 60000)
  assert.equal(newClientCents({ monthly_cents: 35000, new_client_cents: null }), 35000)
})
test('annual prepay is one month free', () => {
  assert.equal(annualCents(15000, 1), 165000)
  assert.equal(annualCents(85000, 1), 935000)
  assert.equal(annualCents(1000, 20), 0)
})
test('Hamilton County 7.8% tax rounds to the cent', () => {
  assert.equal(taxCents(15000, 0.078), 1170)
  assert.equal(taxCents(35000, 0.078), 2730)
  assert.equal(taxCents(50000, 0.078), 3900)
  assert.equal(taxCents(85000, 0.078), 6630)
  assert.equal(taxCents(10050, 0.078), 784)   // 783.9 -> 784
  assert.equal(taxCents(6410, 0.078), 500)    // 499.98 -> 500
  assert.equal(taxCents(0, 0.078), 0)
  assert.deepEqual(withTax(165000, 0.078), { subtotal: 165000, tax: 12870, total: 177870 })
})
test('overage counts only hours beyond the plan', () => {
  assert.deepEqual(overage(0.5, 1, 10000), { extra: 0, cents: 0 })
  assert.deepEqual(overage(1, 1, 10000), { extra: 0, cents: 0 })
  assert.deepEqual(overage(2.25, 1, 10000), { extra: 1.25, cents: 12500 })
  assert.deepEqual(overage(4.1, 4, 10000), { extra: 0.1, cents: 1000 })
})
test('money and rate formatting', () => {
  assert.equal(dollars(15000), '$150')
  assert.equal(dollars(16170), '$161.70')
  assert.equal(ratePercent(0.078), '7.8%')
  assert.equal(ratePercent(0.0725), '7.25%')
})
