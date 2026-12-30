// Turns Google's report formats into the app's monthly report. Pure data in, plain data out.
import type { Query, Source } from './types.ts'

export interface GoogleOptions { email: string; properties: { id: string; name: string }[]; sites: string[]; problems: string[] }
export interface GoogleMonth {
  search: { clicks: number; impressions: number; queries: Query[] } | null
  analytics: { sessions: number; forms: number; sources: Source[] } | null
  problems: string[]
}
export interface GscRow { keys?: string[]; clicks: number; impressions: number; position: number }
export interface GaRow { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }

const iso = (d: Date) => d.toISOString().slice(0, 10)
/** First and last day of a "2026-11-01" month, `back` months earlier. */
export function monthRange(month: string, back = 0) {
  const [y, m] = month.split('-').map(Number)
  return { start: iso(new Date(Date.UTC(y, m - 1 - back, 1))), end: iso(new Date(Date.UTC(y, m - back, 0))) }
}

const round1 = (n: number) => Math.round(n * 10) / 10
export function topQueries(now: GscRow[], before: GscRow[], max = 10): Query[] {
  const was = new Map(before.map(r => [r.keys?.[0] ?? '', r.position]))
  return [...now].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, max).filter(r => r.keys?.[0])
    .map(r => ({ q: r.keys![0].replace(/\|/g, ' '), clicks: r.clicks, impressions: r.impressions, position: round1(r.position), prev_position: round1(was.get(r.keys![0]) ?? r.position) }))
}

const PLAIN: Record<string, string> = {
  'Organic Search': 'Google and other search', Direct: 'Typed your address or bookmarked', 'Organic Social': 'Social media', Referral: 'Links on other websites',
  Email: 'Email', 'Paid Search': 'Search ads', 'Paid Social': 'Social media ads', 'Organic Video': 'Video sites', 'Organic Shopping': 'Shopping sites', Display: 'Display ads',
  'AI Assistant': 'AI assistants', SMS: 'Text messages',
}
/** Share of visits by source, biggest first. Small ones are grouped, and it always adds up to 100. */
export function visitSources(rows: GaRow[], max = 5): Source[] {
  const all = rows.map(r => ({ label: r.dimensionValues?.[0]?.value ?? '', n: Number(r.metricValues?.[0]?.value) || 0 })).filter(r => r.n > 0).sort((a, b) => b.n - a.n)
  const total = all.reduce((s, r) => s + r.n, 0)
  if (!total) return []
  const top = all.filter(r => PLAIN[r.label]).slice(0, max).map(r => ({ label: PLAIN[r.label], pct: Math.round((100 * r.n) / total) })).filter(s => s.pct > 0)
  const rest = 100 - top.reduce((s, r) => s + r.pct, 0)
  if (rest < 0) top[0].pct += rest
  return rest > 0 ? (all.length > top.length ? [...top, { label: 'Everything else', pct: rest }] : top.map((s, i) => (i ? s : { ...s, pct: s.pct + rest }))) : top
}

/** Contact forms sent. Analytics counts them as form_submit by itself; some sites are set up with generate_lead instead. */
export function formCount(rows: GaRow[]) {
  const n = (name: string) => Number(rows.find(r => r.dimensionValues?.[0]?.value === name)?.metricValues?.[0]?.value) || 0
  return n('form_submit') || n('generate_lead')
}

const host = (s: string) => s.replace(/^sc-domain:/, '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '').toLowerCase()
export const siteLabel = (s: string) => (s.startsWith('sc-domain:') ? `${s.slice(10)} (whole domain)` : s)
/** The Search Console site for a client's website, preferring the one that covers the whole domain. */
export function matchSite(website: string, sites: string[]) {
  const h = host(website)
  if (!h) return ''
  const hits = sites.filter(s => host(s) === h)
  return hits.find(s => s.startsWith('sc-domain:')) ?? hits[0] ?? ''
}
/** The Analytics property for a client, only when exactly one is clearly theirs. */
export function matchProperty(client: { name: string; website: string }, props: { id: string; name: string }[]) {
  const squash = (s: string) => s.toLowerCase().replace(/\b(llc|inc|ltd|co)\b\.?/g, '').replace(/[^a-z0-9]/g, '')
  const h = host(client.website), stem = squash(h.split('.')[0]), name = squash(client.name)
  const hits = props.filter(p => { const s = squash(p.name); return (h && p.name.toLowerCase().includes(h)) || (s && (s === name || s === stem)) })
  return hits.length === 1 ? hits[0].id : ''
}
