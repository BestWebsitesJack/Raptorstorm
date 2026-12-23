import type { BrandKit } from '../lib/types'
import { fnt, hx, mono } from '../lib/brand'

export function Logo({ kit, size }: { kit: Pick<BrandKit, 'logo_url' | 'name' | 'primary_color' | 'accent_color' | 'head_font'>; size: number }) {
  if (kit.logo_url && /^(https:\/\/|http:\/\/127\.0\.0\.1)/.test(kit.logo_url))
    return <img src={kit.logo_url} alt="Logo" style={{ width: 'auto', height: size, minWidth: size, maxWidth: size * 3.2, objectFit: 'contain', padding: size * 0.06, borderRadius: size * 0.16, background: '#fff', flex: 'none' }} />
  const m = mono(kit.name)
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" style={{ flex: 'none' }}>
      <rect width="40" height="40" rx="8" fill={hx(kit.primary_color, '#333333')} />
      <rect x="3" y="3" width="34" height="34" rx="6" fill="none" stroke={hx(kit.accent_color, '#999999')} strokeWidth="1.2" />
      <text x="20" y="25" textAnchor="middle" fontFamily={`'${fnt(kit.head_font)}',serif`} fontSize={m.length > 2 ? 12.5 : 15} fontWeight="600" fill="#fff">{m}</text>
    </svg>
  )
}
