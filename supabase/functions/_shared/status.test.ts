import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPaused, mapStatus, pastDueSince } from './status.ts'

test('Stripe statuses map to ours', () => {
  assert.equal(mapStatus('active'), 'active')
  assert.equal(mapStatus('trialing'), 'active')
  assert.equal(mapStatus('past_due'), 'past_due')
  assert.equal(mapStatus('unpaid'), 'past_due')
  assert.equal(mapStatus('canceled'), 'canceled')
  assert.equal(mapStatus('incomplete_expired'), 'canceled')
  assert.equal(mapStatus('incomplete'), 'not_started')
})
test('past due date keeps the first failure and clears on payment', () => {
  const now = new Date('2026-12-13T12:00:00Z')
  assert.equal(pastDueSince('past_due', null, now), '2026-12-13T12:00:00.000Z')
  assert.equal(pastDueSince('past_due', '2026-12-01T00:00:00.000Z', now), '2026-12-01T00:00:00.000Z')
  assert.equal(pastDueSince('active', '2026-12-01T00:00:00.000Z', now), null)
})
test('work pauses 10 days after the first failed payment, not before', () => {
  const since = '2026-12-01T00:00:00.000Z'
  assert.equal(isPaused('past_due', since, 10, new Date('2026-12-10T23:59:59Z')), false)
  assert.equal(isPaused('past_due', since, 10, new Date('2026-12-11T00:00:00Z')), true)
  assert.equal(isPaused('active', since, 10, new Date('2027-01-01T00:00:00Z')), false)
  assert.equal(isPaused('past_due', null, 10, new Date('2027-01-01T00:00:00Z')), false)
})
