// Color math for brand palettes and per-client themes.

export type RGB = [number, number, number]
export const toRgb = (hex: string): RGB => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as RGB
export const toHex = (c: RGB) => '#' + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase()

export function luminance(hex: string) {
  const [r, g, b] = toRgb(hex).map(v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** t = 0 gives a, t = 1 gives b. */
export const mix = (a: string, b: string, t: number) => { const x = toRgb(a), y = toRgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * t) as RGB) }

/** Moves a color toward black or white, just far enough to be readable on `on`. */
export function readable(color: string, on: string, min: number) {
  const toward = luminance(on) > 0.18 ? '#000000' : '#FFFFFF'
  for (let t = 0; t <= 1; t += 0.05) { const c = mix(color, toward, t); if (contrast(c, on) >= min) return c }
  return toward
}

export function hueSat(hex: string): { h: number; s: number } {
  const [r, g, b] = toRgb(hex).map(v => v / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2
  if (!d) return { h: 0, s: 0 }
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: h * 60, s: d / (1 - Math.abs(2 * l - 1)) }
}
export function hsl(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) }
  return toHex([f(0), f(8), f(4)])
}

export interface Palette { colors: string[]; light: boolean }

/** Main colors in an image, most used first. Skips see-through pixels, white, and plain grays.
 *  `light` is true when a see-through logo is mostly white, so it would vanish on a white page. */
export function palette(px: ArrayLike<number>, max = 5): Palette {
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>()
  let solid = 0, clear = 0, pale = 0, darkN = 0
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 128) { clear++; continue }
    solid++
    const r = px[i], g = px[i + 1], b = px[i + 2]
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b)
    if (lo > 225) { pale++; continue }
    if (hi - lo < 24) { if (hi < 90) darkN++; continue }
    const k = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)
    const e = bins.get(k) ?? { n: 0, r: 0, g: 0, b: 0 }
    e.n++; e.r += r; e.g += g; e.b += b; bins.set(k, e)
  }
  const out: RGB[] = []
  for (const e of [...bins.values()].sort((a, b) => b.n - a.n)) {
    if (out.length >= max || e.n < solid * 0.005) break
    const c: RGB = [e.r / e.n, e.g / e.n, e.b / e.n]
    if (out.every(o => Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) > 60)) out.push(c)
  }
  const colors = out.map(toHex)
  // Black or charcoal is a real brand color when it's a good part of the logo.
  if (darkN > solid * 0.15 && colors.length < max) colors.push('#1F1F1F')
  return { colors, light: clear > (solid + clear) * 0.1 && pale > solid * 0.8 }
}

/** Best guess at a primary and accent from a list of colors. */
export function suggest(colors: string[]): { primary: string; accent: string } | null {
  if (!colors.length) return null
  const top = colors
  const primary = [...top].sort((a, b) => luminance(a) - luminance(b))[0]
  // The most vivid of the rest. Cream and other near-whites are backgrounds, not accents.
  const vivid = (c: string) => { const v = toRgb(c); return Math.max(...v) - Math.min(...v) }
  const accent = top.filter(c => c !== primary && luminance(c) < 0.8).sort((a, b) => vivid(b) - vivid(a))[0] ?? primary
  return { primary, accent }
}
