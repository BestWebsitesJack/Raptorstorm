// Reads a client's home page HTML and picks out what a brand kit needs.
// Pure text in, plain data out: used by functions/api/site-look.ts.

export interface SiteFacts { logos: string[]; phone: string; tagline: string; address: string; themeColor: string }

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—' }
const codePoint = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '')
export const decode = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => codePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)

const text = (html: string) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

export function attr(tag: string, name: string) {
  const m = tag.match(new RegExp(`[\\s"']${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? '').trim() : ''
}

function absolute(src: string, base: string) {
  if (/^data:image\//i.test(src)) return src
  try { const u = new URL(src, base); return /^https?:$/.test(u.protocol) ? u.href : '' } catch { return '' }
}

/** Lazy-loading themes keep the real address in data-src and a blank pixel in src. */
function imgSrc(tag: string) {
  for (const a of ['data-src', 'data-lazy-src', 'src']) {
    const v = attr(tag, a)
    if (v && !/^data:image\/(gif|svg\+xml)[^,]*,(R0lGOD|%3Csvg[^>]*%3E%3C\/svg)/i.test(v)) return v
  }
  return (attr(tag, 'srcset') || attr(tag, 'data-srcset')).split(',')[0].trim().split(/\s+/)[0] || ''
}

type Json = Record<string, unknown>
function jsonLd(html: string): Json[] {
  const out: Json[] = []
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') { out.push(v as Json); Object.values(v).forEach(walk) }
  }
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1])) } catch { /* a broken block just means fewer facts */ }
  }
  return out
}

const str = (v: unknown) => (typeof v === 'string' ? decode(v).trim() : '')

export function usPhone(raw: string) {
  const d = raw.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : ''
}

function findLogos(html: string, base: string, ld: Json[]) {
  const found: string[] = []
  const add = (src: string) => { const u = src && absolute(src, base); if (u && !found.includes(u)) found.push(u) }
  const isLogo = (tag: string) => /logo/i.test(['src', 'data-src', 'alt', 'class', 'id'].map(a => attr(tag, a)).join(' '))
  const header = html.match(/<header[\s\S]*?<\/header>/i)?.[0] ?? ''

  const headerImgs = header.match(/<img\b[^>]*>/gi) ?? []
  headerImgs.filter(isLogo).forEach(t => add(imgSrc(t)))
  // A logo drawn straight into the page as SVG.
  const svg = html.match(/<(?:a|div|span|h1)\b[^>]*(?:logo|brand)[^>]*>\s*(?:<(?!svg|img)[^>]*>\s*)*(<svg[\s\S]*?<\/svg>)/i)?.[1]
  if (svg && svg.length < 200_000) {
    const full = /xmlns=/.test(svg) ? svg : svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"')
    add(`data:image/svg+xml,${encodeURIComponent(full)}`)
  }
  for (const o of ld) {
    const l = o.logo as unknown
    add(str(l) || str((l as Json | undefined)?.url) || str((l as Json | undefined)?.contentUrl))
  }
  if (headerImgs[0]) add(imgSrc(headerImgs[0]))
  ;(html.match(/<img\b[^>]*>/gi) ?? []).filter(isLogo).slice(0, 3).forEach(t => add(imgSrc(t)))
  const links = html.match(/<link\b[^>]*>/gi) ?? []
  links.filter(t => /apple-touch-icon/i.test(attr(t, 'rel'))).forEach(t => add(attr(t, 'href')))
  links.filter(t => /(^|\s)icon(\s|$)/i.test(attr(t, 'rel')) && !/\.ico(\?|$)/i.test(attr(t, 'href'))).forEach(t => add(attr(t, 'href')))
  return found.slice(0, 6)
}

export function parseSite(html: string, base: string): SiteFacts {
  const clean = html.replace(/<!--[\s\S]*?-->/g, '')
  const ld = jsonLd(clean)
  const metas = clean.match(/<meta\b[^>]*>/gi) ?? []
  const meta = (n: string) => { const t = metas.find(m => (attr(m, 'name') || attr(m, 'property')).toLowerCase() === n); return t ? attr(t, 'content') : '' }

  const tel = clean.match(/href\s*=\s*["']?tel:([^"'>\s]+)/i)?.[1] ?? ''
  const phone = usPhone(tel) || ld.map(o => usPhone(str(o.telephone))).find(Boolean) || ''

  const a = ld.find(o => str(o.streetAddress))
  const address = a ? [str(a.streetAddress), str(a.addressLocality), [str(a.addressRegion), str(a.postalCode)].filter(Boolean).join(' ')].filter(Boolean).join(', ') : ''

  const h1 = text(clean.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '')
  const theme = meta('theme-color')
  return {
    logos: findLogos(clean, base, ld), phone, address,
    tagline: h1.length >= 4 && h1.length <= 90 ? h1 : '',
    themeColor: /^#[0-9a-f]{6}$/i.test(theme) ? theme.toUpperCase() : '',
  }
}

/** Turns what staff typed ("example.com", "https://example.com/") into an https address, or '' if it isn't a public site. */
export function siteUrl(website: string) {
  const raw = website.trim()
  if (!raw) return ''
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
    const ok = /^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(u.hostname) && !/\.(local|internal|localhost)$/i.test(u.hostname) && !u.port && !u.username
    return ok ? `https://${u.host}${u.pathname}` : ''
  } catch { return '' }
}
