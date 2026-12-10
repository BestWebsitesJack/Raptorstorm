import type { SearchReport } from '../lib/types'

export const METRICS: { k: keyof SearchReport; plain: string; raw: string }[] = [
  { k: 'impressions', plain: 'Times you showed up in Google search', raw: 'Impressions (Search Console)' },
  { k: 'clicks', plain: 'People who clicked to your website from Google', raw: 'Clicks (Search Console)' },
  { k: 'calls', plain: 'Calls straight from your Google listing', raw: 'Calls (Business Profile)' },
  { k: 'directions', plain: 'Direction requests to your office', raw: 'Direction requests (Business Profile)' },
  { k: 'sessions', plain: 'Visits to your website, from anywhere', raw: 'Sessions (Analytics)' },
  { k: 'forms', plain: 'Contact forms filled out', raw: 'Key event: form_submit (Analytics)' },
]

export function SearchFigures({ now, prev }: { now: SearchReport; prev?: SearchReport }) {
  return (
    <div className="stats">
      {METRICS.map(m => {
        const n = now[m.k] as number, p = prev ? (prev[m.k] as number) : null
        const d = p == null ? null : n - p
        return (
          <div className="stat" key={m.k}>
            <b>{n.toLocaleString()}</b>
            <span>{m.plain}</span>
            {d != null && d !== 0 && <div className="sm" style={{ color: d > 0 ? 'var(--ok)' : 'var(--bad)', fontWeight: 600 }}>{d > 0 ? 'Up' : 'Down'} {Math.abs(d).toLocaleString()}</div>}
          </div>
        )
      })}
    </div>
  )
}

export function spot(p: number) {
  const page = Math.ceil(p / 10), pos = Math.round(p - (page - 1) * 10) || 1
  return `Page ${page}, spot ${pos}`
}
