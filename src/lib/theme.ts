import type { CSSProperties } from 'react'
import { contrast, hsl, hueSat, luminance, mix, readable } from './color.ts'

const PAPER = '#F7F5F0'
const HEX = /^#[0-9a-f]{6}$/i

/** Dresses a client's app in their own colors. Whatever colors they pick, text stays readable.
 *  Returns nothing while a kit still has the starting colors, so the standard look shows. */
export function clientTheme(kit: { primary_color: string; accent_color: string; bg_color: string }): CSSProperties | undefined {
  const { primary_color: p, accent_color: a, bg_color: g } = kit
  if (!HEX.test(p) || !HEX.test(a)) return
  if (p.toUpperCase() === '#1A2744' && a.toUpperCase() === '#B8860B') return
  const side = readable(p, PAPER, 8)
  const { h, s } = hueSat(p)
  const tint = Math.min(s, 0.32)
  const dark = { bg: hsl(h, tint, 0.075), panel: hsl(h, tint, 0.125), soft: hsl(h, tint, 0.17), line: hsl(h, tint, 0.26), side: hsl(h, tint, 0.045) }
  const bg = HEX.test(g) && luminance(g) > 0.8 ? g : PAPER
  // A near-white or near-black accent can't carry a button or the score ring, so nudge it into view.
  const fill = readable(readable(a, '#FFFFFF', 1.6), dark.panel, 1.6)
  const ink = contrast('#FFFFFF', fill) >= 4.5 ? '#FFFFFF' : contrast('#111318', fill) >= 4.5 ? '#111318' : '#FFFFFF'
  const onSide = readable(mix(a, '#FFFFFF', 0.25), mix(side, '#FFFFFF', 0.08), 4.6)
  return {
    '--side': `light-dark(${side},${dark.side})`,
    '--hero': side,
    '--ink': `light-dark(${side},#F1EFEA)`,
    '--bg': `light-dark(${bg},${dark.bg})`,
    '--panel': `light-dark(#FFFFFF,${dark.panel})`,
    '--soft': `light-dark(${mix(bg, side, 0.05)},${dark.soft})`,
    '--line': `light-dark(${mix(bg, side, 0.12)},${dark.line})`,
    '--muted': `light-dark(${readable(mix(side, '#FFFFFF', 0.3), bg, 5)},${readable(hsl(h, 0.12, 0.68), dark.soft, 5)})`,
    '--goldf': fill,
    '--ongold': ink,
    '--gold': `light-dark(${readable(a, mix(bg, side, 0.05), 4.6)},${readable(a, dark.soft, 4.6)})`,
    '--sideaccent': onSide,
    '--sidehi': onSide,
  } as CSSProperties
}
