import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { formCount, matchProperty, matchSite, monthRange, topQueries, visitSources } from './google.ts'
import { checkState, makeState, seal, unseal } from '../../functions/_lib/google.ts'
import { onRequestPost } from '../../functions/api/google.ts'

const row = (k: string, n: number) => ({ dimensionValues: [{ value: k }], metricValues: [{ value: String(n) }] })

test('month ranges cross years and leap days', () => {
  assert.deepEqual(monthRange('2026-12-01'), { start: '2026-12-01', end: '2026-12-31' })
  assert.deepEqual(monthRange('2027-01-01', 1), { start: '2026-12-01', end: '2026-12-31' })
  assert.deepEqual(monthRange('2028-03-01', 1), { start: '2028-02-01', end: '2028-02-29' })
})
test('searches: last month’s spot when known, otherwise no change', () => {
  assert.deepEqual(topQueries([{ keys: ['web design'], clicks: 2, impressions: 90, position: 8.26 }, { keys: ['a|b'], clicks: 5, impressions: 40, position: 3 }], [{ keys: ['web design'], clicks: 1, impressions: 9, position: 12.04 }]), [
    { q: 'a b', clicks: 5, impressions: 40, position: 3, prev_position: 3 },
    { q: 'web design', clicks: 2, impressions: 90, position: 8.3, prev_position: 12 },
  ])
})
test('visit sources are in plain words and add up to 100', () => {
  for (const rows of [[row('Organic Search', 1), row('Direct', 1), row('Referral', 1)], [row('Organic Search', 335), row('Direct', 335), row('Email', 330)], [row('Organic Search', 60), row('Unassigned', 25), row('Direct', 15)], [row('Unassigned', 9)]])
    assert.equal(visitSources(rows).reduce((s, x) => s + x.pct, 0), 100)
  assert.deepEqual(visitSources([row('Organic Search', 60), row('Unassigned', 25), row('Direct', 15)]).map(s => s.label), ['Google and other search', 'Typed your address or bookmarked', 'Everything else'])
  assert.deepEqual(visitSources([]), [])
})
test('forms are never counted twice', () => {
  assert.equal(formCount([row('form_submit', 4), row('generate_lead', 4)]), 4)
  assert.equal(formCount([row('generate_lead', 3)]), 3)
  assert.equal(formCount([]), 0)
})
test('suggests a match only when it’s clear', () => {
  assert.equal(matchSite('https://bestwebsites.tech/', ['https://www.bestwebsites.tech/', 'sc-domain:bestwebsites.tech', 'sc-domain:notbestwebsites.tech']), 'sc-domain:bestwebsites.tech')
  assert.equal(matchSite('', ['sc-domain:a.com']), '')
  const c = { name: 'Best Websites LLC', website: 'bestwebsites.tech' }
  assert.equal(matchProperty(c, [{ id: '1', name: 'Best Websites' }, { id: '2', name: 'Oak Hill' }]), '1')
  assert.equal(matchProperty(c, [{ id: '1', name: 'Best Websites' }, { id: '2', name: 'bestwebsites.tech - GA4' }]), '')
})
test('the saved sign-in is unreadable without the secret, and tied to who started it', async () => {
  const s = await seal('refresh-123', 'secret')
  assert.ok(!s.includes('refresh'))
  assert.equal(await unseal(s, 'secret'), 'refresh-123')
  await assert.rejects(unseal(s, 'other'), /Connect Google again/)
  const st = await makeState('user-a', 'secret', 1000)
  assert.equal(await checkState(st, 'user-a', 'secret', 2000), true)
  assert.equal(await checkState(st, 'user-b', 'secret', 2000), false)
  assert.equal(await checkState(st, 'user-a', 'other', 2000), false)
  assert.equal(await checkState(st, 'user-a', 'secret', 1000 + 16 * 60_000), false)
  assert.equal(await checkState('user-a.99999999999999.x', 'user-a', 'secret', 2000), false)
})

const DB = 'https://db.example.co/rest/v1', ID = '11111111-1111-1111-1111-111111111111'
const env = { VITE_SUPABASE_URL: 'https://db.example.co', VITE_SUPABASE_ANON_KEY: 'anon', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'secret' }
const jwt = (o: object) => `h.${Buffer.from(JSON.stringify(o)).toString('base64url')}.s`
const post = async (body: object, e: object = env) => {
  const r = await onRequestPost({ env: e, request: new Request('https://app.dev/api/google', { method: 'POST', headers: { authorization: `Bearer ${jwt({ sub: 'user-a' })}` }, body: JSON.stringify(body) }) })
  return { status: r.status, body: await r.json() as any }
}
function web(t: TestContext, over: Record<string, (init: RequestInit) => Response>) {
  const calls: { url: string; body: string }[] = []
  t.mock.method(globalThis, 'fetch', async (u: string, init: RequestInit = {}) => {
    calls.push({ url: String(u), body: String(init.body ?? '') })
    const hit = Object.entries({ [`${DB}/rpc/is_staff`]: () => Response.json(true), ...over }).sort((a, b) => b[0].length - a[0].length).find(([k]) => String(u).startsWith(k))
    return hit ? hit[1](init) : new Response('nope', { status: 404 })
  })
  return calls
}
const ALL = 'openid email https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly'

test('non-staff get nothing', async t => {
  const calls = web(t, { [`${DB}/rpc/is_staff`]: () => Response.json(false) })
  for (const want of ['status', 'start', 'finish', 'options', 'month', 'disconnect']) assert.equal((await post({ want })).status, 403)
  assert.ok(calls.every(c => c.url.endsWith('is_staff')))
})
test('sign-in: refuses a bad state or a missing box, and stores only an encrypted token', async t => {
  let scope = 'openid email https://www.googleapis.com/auth/analytics.readonly'
  const calls = web(t, {
    'https://oauth2.googleapis.com/token': () => Response.json({ access_token: 'a', refresh_token: 'refresh-123', scope, id_token: jwt({ email: 'me@example.com' }) }),
    [`${DB}/google_connection`]: () => new Response(null, { status: 201 }),
  })
  assert.deepEqual((await post({ want: 'status' }, { ...env, GOOGLE_CLIENT_ID: '' })).body, { ready: false, email: '' })
  const u = new URL((await post({ want: 'start' })).body.url)
  assert.equal(u.searchParams.get('redirect_uri'), 'https://app.dev/google-connected')
  const state = u.searchParams.get('state')
  assert.equal((await post({ want: 'finish', code: 'c', state: 'forged' })).body.code, 'state')
  assert.equal((await post({ want: 'finish', code: 'c', state })).body.code, 'scopes')
  assert.ok(!calls.some(c => c.url.includes('google_connection')))
  scope = ALL
  const done = await post({ want: 'finish', code: 'c', state })
  assert.deepEqual(done.body, { ready: true, email: 'me@example.com' })
  const saved = calls.find(c => c.url.includes('google_connection'))!.body
  assert.ok(!saved.includes('refresh-123'))
  assert.equal(await unseal(JSON.parse(saved).token_enc, 'secret'), 'refresh-123')
})
test('month: one service failing doesn’t lose the other', async t => {
  const token_enc = await seal('refresh-123', 'secret')
  let analytics = () => new Response('{"error":{"details":[{"reason":"SERVICE_DISABLED"}]}}', { status: 403 })
  const calls = web(t, {
    'https://oauth2.googleapis.com/token': () => Response.json({ access_token: 'a' }),
    [`${DB}/google_connection`]: () => Response.json([{ email: 'me@example.com', token_enc }]),
    [`${DB}/clients`]: () => Response.json([{ ga_property_id: '42', gsc_site: 'sc-domain:example.com' }]),
    'https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aexample.com/searchAnalytics/query': i => {
      const b = JSON.parse(String(i.body))
      return Response.json({ rows: b.dimensions ? [{ keys: ['web design'], clicks: 3, impressions: 50, position: b.startDate === '2026-11-01' ? 6 : 9 }] : [{ clicks: 7, impressions: 210, position: 11 }] })
    },
    'https://analyticsdata.googleapis.com/v1beta/properties/42:runReport': () => analytics(),
  })
  const a = (await post({ want: 'month', client_id: ID, month: '2026-11-01' })).body
  assert.deepEqual(a.search, { clicks: 7, impressions: 210, queries: [{ q: 'web design', clicks: 3, impressions: 50, position: 6, prev_position: 9 }] })
  assert.equal(a.analytics, null)
  assert.match(a.problems[0], /Google Analytics isn’t switched on/)
  analytics = () => Response.json({})
  assert.match((await post({ want: 'month', client_id: ID, month: '2026-11-01' })).body.problems[0], /no visits/)
  assert.equal((await post({ want: 'month', client_id: ID, month: '2026-13-01' })).status, 400)
  assert.ok(calls.every(c => !c.body.includes('service_role')))
})
test('an expired sign-in asks them to connect again', async t => {
  const token_enc = await seal('old', 'secret')
  web(t, { 'https://oauth2.googleapis.com/token': () => Response.json({ error: 'invalid_grant' }, { status: 400 }), [`${DB}/google_connection`]: () => Response.json([{ email: '', token_enc }]) })
  assert.equal((await post({ want: 'options' })).body.code, 'reconnect')
})
