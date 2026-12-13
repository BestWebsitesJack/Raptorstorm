// How a Stripe subscription status maps onto ours. Pure, so it can be tested in Node.
export type OurStatus = 'not_started' | 'active' | 'past_due' | 'canceled'

export function mapStatus(stripeStatus: string): OurStatus {
  switch (stripeStatus) {
    case 'active': case 'trialing': return 'active'
    case 'past_due': case 'unpaid': return 'past_due'
    case 'canceled': case 'incomplete_expired': return 'canceled'
    default: return 'not_started' // incomplete, paused (Stripe's own pause)
  }
}

/** When past due started: keep the first date, clear it once paid. */
export function pastDueSince(next: OurStatus, current: string | null, now: Date): string | null {
  if (next !== 'past_due') return null
  return current ?? now.toISOString()
}

/** Work pauses once the grace period after the first failed payment has passed. */
export function isPaused(status: string, since: string | null, graceDays: number, now: Date): boolean {
  if (status !== 'past_due' || !since) return false
  return now.getTime() >= new Date(since).getTime() + graceDays * 864e5
}
