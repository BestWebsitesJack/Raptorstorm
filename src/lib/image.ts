import { palette, type Palette } from './color.ts'

export interface LogoArt { canvas: HTMLCanvasElement; look: Palette }

export function load(src: string) {
  return new Promise<HTMLImageElement>((ok, no) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => ok(img)
    img.onerror = () => no(new Error('That picture couldn’t be opened.'))
    img.src = src
  })
}

/** Draws a logo (SVG included) at up to 800 px, trims see-through edges and reads its colors. */
export async function readLogo(src: string): Promise<LogoArt> {
  const img = await load(src)
  const w0 = img.naturalWidth || 600, h0 = img.naturalHeight || 200
  const vector = src.startsWith('data:image/svg')
  const k = vector ? 800 / Math.max(w0, h0) : Math.min(1, 800 / Math.max(w0, h0))
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k))
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(img, 0, 0, w, h)
  const px = x.getImageData(0, 0, w, h).data
  let l = w, t = h, r = -1, b = -1
  for (let i = 3, n = 0; i < px.length; i += 4, n++) if (px[i] > 8) {
    const cx = n % w, cy = (n / w) | 0
    if (cx < l) l = cx; if (cx > r) r = cx; if (cy < t) t = cy; if (cy > b) b = cy
  }
  if (r < 0) throw new Error('That picture is blank.')
  const out = document.createElement('canvas'); out.width = r - l + 1; out.height = b - t + 1
  out.getContext('2d')!.drawImage(c, l, t, out.width, out.height, 0, 0, out.width, out.height)
  return { canvas: out, look: palette(px) }
}

/** The PNG to store. A white logo gets their primary color behind it, or it would vanish on white. */
export function logoPng(art: LogoArt, behind: string): Promise<Blob> {
  let c = art.canvas
  if (art.look.light) {
    const pad = Math.round(Math.min(c.width, c.height) * 0.25)
    const o = document.createElement('canvas'); o.width = c.width + pad * 2; o.height = c.height + pad * 2
    const x = o.getContext('2d')!
    x.fillStyle = behind; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, pad, pad)
    c = o
  }
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Couldn’t save that logo.'))), 'image/png'))
}

/** Shrinks an uploaded website picture to a sensible width, keeping the top of the page. */
export async function shrinkShot(file: Blob, kind: 'desktop' | 'mobile'): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = await load(url)
    const w = Math.min(img.naturalWidth, kind === 'desktop' ? 1440 : 780)
    const h = Math.round(Math.min(img.naturalHeight * (w / img.naturalWidth), w * (kind === 'desktop' ? 0.75 : 2.2)))
    const c = document.createElement('canvas'); c.width = w; c.height = h
    c.getContext('2d')!.drawImage(img, 0, 0, w, img.naturalHeight * (w / img.naturalWidth))
    return await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Couldn’t save that picture.'))), 'image/jpeg', 0.85))
  } finally { URL.revokeObjectURL(url) }
}

/** Main colors of a website picture. */
export async function shotColors(shot: Blob): Promise<string[]> {
  const url = URL.createObjectURL(shot)
  try {
    const img = await load(url)
    const c = document.createElement('canvas'); c.width = 240; c.height = Math.round((240 * img.naturalHeight) / img.naturalWidth)
    const x = c.getContext('2d', { willReadFrequently: true })!
    x.drawImage(img, 0, 0, c.width, c.height)
    return palette(x.getImageData(0, 0, c.width, c.height).data).colors
  } finally { URL.revokeObjectURL(url) }
}
