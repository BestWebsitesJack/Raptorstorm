import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSite, siteUrl } from './siteParse.ts'
import { contrast, palette, suggest } from './color.ts'
import { clientTheme } from './theme.ts'
import { parseClientList } from './clientList.ts'
import { onRequestPost } from '../../functions/api/site-look.ts'

const PAGE = `<html><head><meta name="theme-color" content="#1b5e20">
<link rel="apple-touch-icon" href="/touch.png"><link rel="icon" href="/favicon.ico">
<script type="application/ld+json">{"@graph":[{"@type":"Dentist","telephone":"513-555-0100","logo":{"url":"https://cdn.example.com/ld.png"},"address":{"streetAddress":"12 Main St","addressLocality":"Cincinnati","addressRegion":"OH","postalCode":"45202"}}]}</script></head>
<body><!-- <img src="/old-logo.png"> --><header><a href="/"><img class="site-logo" src="data:image/gif;base64,R0lGODlhAQ" data-src="/img/logo.svg?v=2&amp;x=1" alt="Acme"></a></header>
<h1>Gentle <em>care</em> &amp; bright smiles</h1><a href="tel:+1-513-555-0142">Call</a></body></html>`

test('finds the logo, phone, address and tagline on a real-looking page', () => {
  const f = parseSite(PAGE, 'https://www.example.com/')
  assert.deepEqual(f.logos, ['https://www.example.com/img/logo.svg?v=2&x=1', 'https://cdn.example.com/ld.png', 'https://www.example.com/touch.png'])
  assert.equal(f.phone, '(513) 555-0142')
  assert.equal(f.address, '12 Main St, Cincinnati, OH 45202')
  assert.equal(f.tagline, 'Gentle care & bright smiles')
  assert.equal(f.themeColor, '#1B5E20')
})
test('a page with nothing useful gives blanks, not guesses', () => {
  assert.deepEqual(parseSite('<html><body>Hi &#99999999; <script type="application/ld+json">{bad</script></body></html>', 'https://x.com/'), { logos: [], phone: '', address: '', tagline: '', themeColor: '' })
})
test('reads a logo drawn into the page as SVG', () => {
  const [l] = parseSite('<div class="logo"><a href="/"><svg viewBox="0 0 9 9"><path d="M0 0h9v9z"/></svg></a></div>', 'https://x.com/').logos
  assert.match(decodeURIComponent(l), /^data:image\/svg\+xml,<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox/)
})
test('only public website addresses are fetched', () => {
  assert.equal(siteUrl('example.com'), 'https://example.com/')
  assert.equal(siteUrl('http://www.example.com/about'), 'https://www.example.com/about')
  for (const bad of ['', 'localhost', '127.0.0.1', '192.168.1.1', 'db.internal', 'example.com:8080', 'file:///etc/passwd', 'a@example.com']) assert.equal(siteUrl(bad), '', bad)
})

const pixels = (...runs: [number, number[]][]) => runs.flatMap(([n, c]) => Array.from({ length: n }, () => c).flat())
test('palette picks brand colors and spots white logos', () => {
  const p = palette(pixels([600, [255, 255, 255, 255]], [200, [20, 90, 50, 255]], [80, [230, 160, 30, 255]], [100, [130, 130, 130, 255]]))
  assert.deepEqual(p, { colors: ['#145A32', '#E6A01E'], light: false })
  assert.deepEqual(suggest(p.colors), { primary: '#145A32', accent: '#E6A01E' })
  assert.equal(palette(pixels([500, [0, 0, 0, 0]], [300, [255, 255, 255, 255]])).light, true)
  assert.deepEqual(suggest(['#7A1F4B', '#F9F2DA', '#F2C14E']), { primary: '#7A1F4B', accent: '#F2C14E' })
  assert.equal(suggest([]), null)
})
test('text stays readable whatever colors a client has', () => {
  const pick = (v: string, i: number) => (v.startsWith('light-dark(') ? v.slice(11, -1).split(',')[i] : v)
  const shades = ['#000000', '#FFFFFF', '#FFEB3B', '#FF0000', '#00FF00', '#0000FF', '#808080', '#145A32', '#F5A9B8']
  for (const primary_color of shades) for (const accent_color of shades) {
    const t = clientTheme({ primary_color, accent_color, bg_color: '#FFFFFF' }) as Record<string, string>
    for (const i of [0, 1]) {
      const g = (k: string) => pick(t[k], i), at = `${primary_color} ${accent_color} ${i}`
      assert.ok(contrast(g('--ink'), g('--bg')) >= 7, `ink ${at}`)
      assert.ok(contrast(g('--muted'), g('--soft')) >= 4.4, `muted ${at}`)
      assert.ok(contrast(g('--gold'), g('--soft')) >= 4.5, `link ${at}`)
      assert.ok(contrast('#F7F5F0', g('--side')) >= 7, `sidebar ${at}`)
      assert.ok(contrast(g('--sideaccent'), g('--side')) >= 4.5, `sidebar accent ${at}`)
      assert.ok(contrast(g('--ongold'), g('--goldf')) >= 4.5, `button ${at}`)
      assert.ok(contrast(g('--goldf'), g('--panel')) >= 1.5, `ring ${at}`)
    }
  }
  assert.equal(clientTheme({ primary_color: '#1A2744', accent_color: '#B8860B', bg_color: '#F7F5F0' }), undefined)
})
test('client list: commas in names, spreadsheets, headers and repeats', () => {
  const r = parseClientList('Name\tWebsite\tIndustry\nOak Hill\thttps://oakhill.com/\tLandscaping\nSmith, Jones & Co, www.smithjones.com, Legal, Family\nJust A Name\nOak Hill, other.com\nRenamed, WWW.old.com\n', [{ name: 'Old', website: 'https://old.com/' }])
  assert.deepEqual(r.add, [
    { name: 'Oak Hill', website: 'oakhill.com', vertical: 'Landscaping' },
    { name: 'Smith, Jones & Co', website: 'www.smithjones.com', vertical: 'Legal, Family' },
    { name: 'Just A Name', website: '', vertical: '' },
  ])
  assert.deepEqual(r.skipped, ['Oak Hill', 'Renamed'])
})

const ID = '11111111-1111-1111-1111-111111111111'
const env = { VITE_SUPABASE_URL: 'https://db.example.co', VITE_SUPABASE_ANON_KEY: 'anon' }
const cf = { ...env, CF_ACCOUNT_ID: 'acct', CF_BROWSER_TOKEN: 'secret' }
const post = (want: string, e: object = env, auth = 'Bearer user') => onRequestPost({ env: e, request: new Request('https://app/api/site-look', { method: 'POST', headers: auth ? { authorization: auth } : {}, body: JSON.stringify({ client_id: ID, want }) }) })
function web(t: { mock: { method: (o: object, n: string, f: unknown) => void } }, over: Record<string, () => Response>) {
  const calls: string[] = []
  const all: Record<string, () => Response> = {
    'https://db.example.co/rest/v1/rpc/is_staff': () => Response.json(true),
    [`https://db.example.co/rest/v1/clients?id=eq.${ID}&select=website`]: () => Response.json([{ website: 'example.com' }]),
    'https://example.com/': () => new Response(PAGE), ...over,
  }
  t.mock.method(globalThis, 'fetch', async (u: string) => { calls.push(String(u)); return (all[String(u)] ?? (() => new Response('no', { status: 404 })))() })
  return calls
}

test('the website reader refuses anyone who isn’t staff, before touching any website', async t => {
  const calls = web(t, { 'https://db.example.co/rest/v1/rpc/is_staff': () => Response.json(false) })
  assert.equal((await post('brand')).status, 403)
  assert.equal((await post('brand', env, '')).status, 401)
  assert.deepEqual(calls, ['https://db.example.co/rest/v1/rpc/is_staff'])
})
test('returns only logos that really are images', async t => {
  web(t, { 'https://example.com/img/logo.svg?v=2&x=1': () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } }), 'https://example.com/touch.png': () => new Response('<html>', { headers: { 'content-type': 'text/html' } }) })
  const r = await (await post('brand')).json() as { logos: string[]; phone: string }
  assert.deepEqual(r.logos, [`data:image/svg+xml;base64,${btoa('<svg/>')}`])
  assert.equal(r.phone, '(513) 555-0142')
})
test('pictures: not set up, busy, bad token and success', async t => {
  let answer = () => new Response('', { status: 429 })
  web(t, { 'https://api.cloudflare.com/client/v4/accounts/acct/browser-run/screenshot': () => answer() })
  const code = async (r: Response) => ((await r.json()) as { code: string }).code
  assert.equal(await code(await post('desktop')), 'shots_setup')
  assert.equal(await code(await post('desktop', cf)), 'busy')
  answer = () => new Response('', { status: 403 })
  assert.equal(await code(await post('mobile', cf)), 'shots_setup')
  answer = () => new Response('jpg', { headers: { 'content-type': 'image/jpeg' } })
  const ok = await post('desktop', cf)
  assert.equal(ok.headers.get('content-type'), 'image/jpeg')
  assert.equal(await ok.text(), 'jpg')
})
