import { Link } from 'react-router-dom'
import { useClientCtx } from '../pages/client/context'
import { longDate } from '../lib/billing'

/** Shown on every client page when a payment has failed or work is paused. */
export default function PayNotice() {
  const { base, data } = useClientCtx()
  const b = data.billing
  if (b.status === 'past_due') return (
    <div className="banner" role="alert">
      <span><b>Your last payment didn’t go through.</b> Please update your payment method{b.pause_on ? ` by ${longDate(b.pause_on)}` : ''} so your team can keep working.</span>
      <Link className="btn" to={`${base}/plan`}>Update payment</Link>
    </div>
  )
  if (b.status === 'paused') return (
    <div className="banner" role="alert" style={{ background: 'var(--badb)' }}>
      <span><b>Work is paused because of a missed payment.</b> Update your payment method and your team picks up right where they left off.</span>
      <Link className="btn" to={`${base}/plan`}>Update payment</Link>
    </div>
  )
  return null
}
