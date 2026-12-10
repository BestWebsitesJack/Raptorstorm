import type { ReactNode } from 'react'
import type { BrandKit, Check, Client } from '../lib/types'
import { fnt, hx } from '../lib/brand'
import { Logo } from './Logo'

// Every preview is drawn from one brand kit, so a kit change shows up everywhere at once.

const colors = (b: BrandKit) => ({ P: hx(b.primary_color, '#333333'), A: hx(b.accent_color, '#999999'), G: hx(b.bg_color, '#ffffff'), H: fnt(b.head_font), T: fnt(b.body_font) })
const failing = (checks: Check[], key: string) => checks.find(c => c.key === key && !c.passing)
const domain = (c: Client) => c.website.replace(/^https?:\/\//, '').replace(/\/$/, '') || 'yourwebsite.com'

export function Mock({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div>
      <div className="mock-label"><h3>{title}</h3><span className="muted sm">{sub}</span></div>
      {children}
    </div>
  )
}

export function PWeb({ b, client }: { b: BrandKit; client: Client }) {
  const { P, A, G, H, T } = colors(b)
  return (
    <div className="frame">
      <div className="fbar"><i /><i /><i /><span>{domain(client)}</span></div>
      <div style={{ background: G, fontFamily: `'${T}',sans-serif`, color: '#222' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid rgba(0,0,0,.07)', flexWrap: 'wrap' }}>
          <Logo kit={b} size={30} />
          <b style={{ fontFamily: `'${H}',serif`, color: P, fontSize: 15 }}>{b.name}</b>
          <span style={{ marginLeft: 'auto', fontSize: 12, color: '#555', display: 'flex', gap: 12 }}><span>Services</span><span>About</span><span>Contact</span></span>
        </div>
        <div style={{ padding: '26px 18px 22px', background: `linear-gradient(120deg,${P},color-mix(in srgb,${P} 70%,#000))`, color: '#fff' }}>
          <div style={{ fontFamily: `'${H}',serif`, fontSize: 'clamp(22px,3vw,30px)', lineHeight: 1.15, maxWidth: '16ch' }}>{b.tagline || b.name}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <span style={{ background: A, color: '#fff', padding: '8px 14px', borderRadius: 6, fontSize: 13, fontWeight: 600 }}>Book a consultation</span>
            {b.phone && <span style={{ border: '1px solid rgba(255,255,255,.5)', padding: '8px 14px', borderRadius: 6, fontSize: 13, whiteSpace: 'nowrap' }}>Call {b.phone}</span>}
          </div>
        </div>
      </div>
    </div>
  )
}

export function PGbp({ b, client, checks }: { b: BrandKit; client: Client; checks: Check[] }) {
  const { P, A } = colors(b)
  const hours = failing(checks, 'hours'), reviews = failing(checks, 'reviews')
  return (
    <div className="frame" style={{ fontFamily: 'Arial,sans-serif' }}>
      <div style={{ height: 92, background: `linear-gradient(135deg,${P},${A})`, position: 'relative' }}>
        <div style={{ position: 'absolute', left: 14, bottom: -22, border: '3px solid #fff', borderRadius: 10, background: '#fff', display: 'flex' }}><Logo kit={b} size={48} /></div>
      </div>
      <div style={{ padding: '30px 14px 14px', fontSize: 13, color: '#333' }}>
        <div style={{ fontSize: 18, color: '#202124' }}>{b.name}</div>
        <div style={{ margin: '3px 0', color: '#5f6368' }}>{client.vertical}</div>
        <div style={{ borderTop: '1px solid #eee', paddingTop: 8, lineHeight: 1.7 }}>
          {client.address && <div>{client.address}</div>}
          {b.phone && <div style={{ whiteSpace: 'nowrap' }}>{b.phone}</div>}
          <div style={hours ? { background: '#FDE7E7', color: '#B3261E', borderRadius: 4, padding: '0 4px', display: 'inline-block' } : { color: '#188038' }}>
            {hours ? hours.issue || 'Hours don’t match your website' : 'Hours match your website'}
          </div>
        </div>
        <div style={{ borderTop: '1px solid #eee', marginTop: 8, paddingTop: 8, color: reviews ? '#B3261E' : '#188038' }}>
          {reviews ? reviews.issue || 'Reviews awaiting a reply' : 'All reviews answered'}
        </div>
      </div>
    </div>
  )
}

export function PSocial({ b, checks }: { b: BrandKit; checks: Check[] }) {
  const { P, A, H } = colors(b)
  const old = failing(checks, 'logo')
  return (
    <div className="frame">
      <div style={{ aspectRatio: '3.2/1', minHeight: 110, background: old ? '#C9CCD1' : `linear-gradient(100deg,${P} 55%,${A})`, display: 'flex', alignItems: 'center', gap: 14, padding: '0 20px', color: '#fff', position: 'relative' }}>
        <Logo kit={b} size={56} />
        <div style={{ fontFamily: `'${H}',serif`, fontSize: 'clamp(16px,2.4vw,22px)', lineHeight: 1.2 }}>{b.tagline || b.name}</div>
        {old && <span style={{ position: 'absolute', right: 10, top: 10, background: '#B3261E', color: '#fff', font: '600 11px Arial', padding: '3px 8px', borderRadius: 4 }}>Out of date</span>}
      </div>
      <div style={{ padding: '10px 14px', font: '13px Arial,sans-serif', color: '#555' }}>{old ? old.issue : 'Facebook cover · also used on Instagram highlights'}</div>
    </div>
  )
}

export function PSig({ b, client }: { b: BrandKit; client: Client }) {
  const { P, A, H, T } = colors(b)
  return (
    <div className="frame" style={{ padding: 16, fontFamily: `'${T}',sans-serif`, fontSize: 13, color: '#333' }}>
      <div style={{ color: '#777', marginBottom: 12 }}>Thanks, and talk soon.</div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', borderTop: `2px solid ${A}`, paddingTop: 12 }}>
        <Logo kit={b} size={44} />
        <div>
          <b style={{ fontFamily: `'${H}',serif`, color: P, fontSize: 15 }}>Your name</b>
          <div>Owner · {b.name}</div>
          <div style={{ whiteSpace: 'nowrap' }}>{b.phone}{b.phone && ' · '}{domain(client)}</div>
        </div>
      </div>
    </div>
  )
}

export function PCard({ b, client }: { b: BrandKit; client: Client }) {
  const { P, A, G, H, T } = colors(b)
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10 }}>
      <div className="frame" style={{ aspectRatio: '1.75', background: P, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 8, color: '#fff', fontFamily: `'${H}',serif`, fontSize: 12, textAlign: 'center', padding: 8 }}>
        <Logo kit={b} size={40} /><span>{b.name}</span>
      </div>
      <div className="frame" style={{ aspectRatio: '1.75', background: G, padding: 12, fontFamily: `'${T}',sans-serif`, fontSize: 11, color: '#333', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <b style={{ fontFamily: `'${H}',serif`, color: P, fontSize: 14 }}>Your name</b>
        <span>Title</span>
        <span style={{ height: 2, width: 20, background: A, margin: '6px 0' }} />
        <span style={{ whiteSpace: 'nowrap' }}>{b.phone}</span>
        <span>{client.address.split(',')[0]}</span>
      </div>
    </div>
  )
}
