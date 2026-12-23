// Cloudflare Pages Function: POST /api/site-look { client_id, want }
//   want "brand"             -> logo choices and contact details from the client's home page
//   want "desktop" | "mobile" -> a picture of the client's website
// Staff only. It saves nothing: the app shows the result, and staff choose what to keep.
// Pictures need CF_ACCOUNT_ID and CF_BROWSER_TOKEN set in Cloudflare Pages (see README).

import { parseSite, siteUrl } from '../../src/lib/siteParse.ts'

export interface Env { VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string; CF_ACCOUNT_ID?: string; CF_BROWSER_TOKEN?: string }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const fail = (status: number, code: string, message: string) => json({ code, message }, status)

const VIEW = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}
const UA = 'Mozilla/5.0 (compatible; BrandOS/1.0)'
const MAX_HTML = 3_000_000, MAX_LOGO = 1_500_000

/** Reads a response, giving up once it passes `max` bytes. */
async function readUpTo(res: Response, max: number): Promise<Uint8Array | null> {
  if (Number(res.headers.get('content-length') ?? 0) > max || !res.body) return null
  const parts: Uint8Array[] = []
  let size = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) { await reader.cancel(); return null }
    parts.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const p of parts) { all.set(p, at); at += p.length }
  return all
}

function dataUrl(bytes: Uint8Array, type: string) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${type};base64,${btoa(bin)}`
}

async function logoData(src: string) {
  if (src.startsWith('data:')) return src
  const safe = siteUrl(src)
  if (!safe) return null
  try {
    const res = await fetch(safe + new URL(src).search, { headers: { 'user-agent': UA, accept: 'image/*' }, signal: AbortSignal.timeout(8000) })
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim()
    if (!res.ok || !/^image\/(png|jpeg|webp|gif|avif|svg\+xml)$/.test(type)) return null
    const bytes = await readUpTo(res, MAX_LOGO)
    return bytes && bytes.length ? dataUrl(bytes, type) : null
  } catch { return null }
}

export async function onRequestPost({ request, env }: { request: Request; env: Env }): Promise<Response> {
  const auth = request.headers.get('authorization') ?? ''
  const db = env.VITE_SUPABASE_URL?.replace(/\/$/, ''), key = env.VITE_SUPABASE_ANON_KEY
  if (!db || !key) return fail(500, 'setup', 'The Supabase settings are missing in Cloudflare Pages.')
  if (!/^Bearer \S+$/.test(auth)) return fail(401, 'auth', 'Sign in first.')

  const body = await request.json().catch(() => null) as { client_id?: unknown; want?: unknown } | null
  const id = String(body?.client_id ?? ''), want = String(body?.want ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(id) || !['brand', 'desktop', 'mobile'].includes(want)) return fail(400, 'request', 'That request isn’t valid.')

  // Ask the database, as the signed-in person, whether they're staff and what the client's website is.
  const headers = { apikey: key, authorization: auth, 'content-type': 'application/json' }
  const staff = await fetch(`${db}/rest/v1/rpc/is_staff`, { method: 'POST', headers, body: '{}' })
  if (!staff.ok || (await staff.json()) !== true) return fail(403, 'auth', 'Only the Best Websites team can do this.')
  const found = await fetch(`${db}/rest/v1/clients?id=eq.${id}&select=website`, { headers })
  const rows = found.ok ? await found.json() as { website: string }[] : []
  if (!rows[0]) return fail(404, 'client', 'That client wasn’t found.')
  const url = siteUrl(rows[0].website)
  if (!url) return fail(422, 'website', 'Add this client’s website address first, like example.com.')

  if (want === 'brand') {
    let res: Response
    try { res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(15000) }) }
    catch { return fail(502, 'site', 'Their website didn’t answer. Check the address is right.') }
    if (!res.ok) return fail(502, 'site', `Their website answered with an error (${res.status}). It may be blocking automatic visits.`)
    const html = await readUpTo(res, MAX_HTML)
    if (!html) return fail(502, 'site', 'Their home page was empty or too large to read.')
    const facts = parseSite(new TextDecoder().decode(html), res.url || url)
    const logos = (await Promise.all(facts.logos.map(logoData))).filter((l): l is string => !!l)
    return json({ ...facts, logos })
  }

  if (!env.CF_ACCOUNT_ID || !env.CF_BROWSER_TOKEN) return fail(501, 'shots_setup', 'Automatic pictures aren’t set up in Cloudflare yet. You can upload your own below.')
  let shot: Response
  try {
    shot = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/browser-run/screenshot`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.CF_BROWSER_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ url, viewport: VIEW[want as 'desktop' | 'mobile'], screenshotOptions: { type: 'jpeg', quality: 82 }, gotoOptions: { waitUntil: 'networkidle2', timeout: 30000 } }),
      signal: AbortSignal.timeout(60000),
    })
  } catch { return fail(502, 'site', 'Their website took too long to load. Try again, or upload your own picture.') }
  // Cloudflare's free plan takes one picture every 10 seconds; the app waits and asks again.
  if (shot.status === 429) return fail(429, 'busy', 'Cloudflare is busy. Trying again shortly.')
  if (shot.status === 401 || shot.status === 403) return fail(502, 'shots_setup', 'Cloudflare didn’t accept the picture token. Check CF_ACCOUNT_ID and CF_BROWSER_TOKEN.')
  const type = (shot.headers.get('content-type') ?? '').split(';')[0]
  if (!shot.ok || !type.startsWith('image/')) return fail(502, 'site', 'Couldn’t take a picture of their website. Try again, or upload your own.')
  return new Response(shot.body, { headers: { 'content-type': type, 'cache-control': 'no-store' } })
}
