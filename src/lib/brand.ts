import type { BrandKit, Check, ChannelKind } from './types'

export const FONTS = ['Lora', 'Playfair Display', 'Libre Baskerville', 'Montserrat', 'DM Sans', 'Source Sans 3']

export const KIT_FIELDS: [keyof BrandKit, string][] = [
  ['logo_url', 'Logo'], ['name', 'Business name'], ['tagline', 'Tagline'], ['primary_color', 'Primary color'],
  ['accent_color', 'Accent color'], ['bg_color', 'Background'], ['head_font', 'Headline font'], ['body_font', 'Text font'], ['phone', 'Phone'],
]

export const CHANNELS: { kind: ChannelKind; name: string; ico: string }[] = [
  { kind: 'web', name: 'Website', ico: 'M3 5h18v14H3zM3 9h18' },
  { kind: 'gbp', name: 'Google Business Profile', ico: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z' },
  { kind: 'social', name: 'Facebook & Instagram', ico: 'M4 4h16v16H4zM8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0' },
  { kind: 'email', name: 'Email signatures', ico: 'M3 6h18v12H3zM3 7l9 6 9-6' },
  { kind: 'print', name: 'Print templates', ico: 'M6 3h9l3 3v15H6zM9 11h6M9 15h6' },
]

export const hx = (v: string, d: string) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d)
export const fnt = (f: string) => (FONTS.includes(f) ? f : 'DM Sans')
export const mono = (name: string) =>
  (name || '?').replace(/&/g, ' ').split(/\s+/).filter(w => /^[A-Za-z]/.test(w) && !/^(and|of|the)$/i.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?'

export function diff(a: BrandKit, b: BrandKit) {
  return KIT_FIELDS.filter(([k]) => a[k] !== b[k])
}

export function score(checks: Check[]) {
  const total = checks.reduce((s, c) => s + c.weight, 0)
  if (!total) return 100
  return Math.round((100 * checks.filter(c => c.passing).reduce((s, c) => s + c.weight, 0)) / total)
}

export const monthName = (iso: string, style: 'long' | 'short' = 'long') =>
  new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleString('en-US', { month: style })
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export const firstOfMonth = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
