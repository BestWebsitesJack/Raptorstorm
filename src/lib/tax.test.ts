import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bracketTax, estimateTax, FED_2026, projectYear, DEFAULT_TAX } from './tax.ts'

test('federal brackets', () => {
  assert.equal(bracketTax(0, FED_2026.single.brackets), 0)
  assert.equal(bracketTax(1240000, FED_2026.single.brackets), 124000)          // $12,400 at 10%
  assert.equal(bracketTax(5040000, FED_2026.single.brackets), 124000 + 456000) // + $38,000 at 12%
})

test('$100,000 profit, single, no other income', () => {
  const t = estimateTax(10000000)
  // SE: 92,350 x 15.3% = 14,129.55
  assert.equal(t.se, 1412955)
  assert.equal(t.halfSe, 706478)
  // QBI is capped at 20% of income after the standard deduction: 20% x 76,835.22 = 15,367.04
  assert.equal(t.qbi, 1536704)
  assert.equal(t.taxable, 7683522 - 1536704)
  assert.equal(t.federal, bracketTax(6146818, FED_2026.single.brackets))
  assert.equal(t.ohio, 0)               // under the $250,000 business income deduction
  assert.equal(t.city, 180000)          // 1.8%
  assert.equal(t.total, t.se + t.federal + t.ohio + t.city)
  assert.ok(t.effective > 0.2 && t.effective < 0.3)
})

test('Social Security stops at the wage base', () => {
  const t = estimateTax(30000000)
  const base = 30000000 * 0.9235
  assert.equal(t.se, Math.round(18450000 * 0.124 + base * 0.029))
  assert.ok(t.ohio > 0)
})

test('other household income pushes business profit into higher brackets', () => {
  const alone = estimateTax(5000000)
  const withSpouse = estimateTax(5000000, { ...DEFAULT_TAX, filing_status: 'joint', other_income_cents: 9000000 })
  assert.ok(withSpouse.federal > estimateTax(5000000, { ...DEFAULT_TAX, filing_status: 'joint' }).federal)
  assert.ok(alone.federal > 0)
})

test('no profit, no tax', () => {
  assert.equal(estimateTax(0).total, 0)
  assert.equal(estimateTax(-500000).total, 0)
  assert.equal(estimateTax(30000).se, 0) // under $400 of SE earnings
})

test('projection', () => {
  assert.equal(projectYear(5000000, 600000, 3), 6800000)
  assert.equal(projectYear(5000000, -100, 3), 5000000)
})
