// Cloudflare Pages Function: POST /api/google { want, ... }. Staff only.
//   "status"                -> is Google set up and connected, and as whom
//   "start"                 -> where to send the browser to sign in to Google
//   "finish" {code, state}  -> saves the sign-in (encrypted)
//   "disconnect"            -> forgets the sign-in and tells Google to cancel it
//   "options"               -> Analytics properties and Search Console sites the account can open
//   "month" {client_id, month: "2026-11-01"} -> that month's numbers. Saves nothing.
// Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Cloudflare Pages (see README).

import { fail, json, staffDb, type DbEnv } from '../_lib/staff.ts'
import { GoogleError, SCOPES, ask, checkState, jwtPart, makeState, seal, signInUrl, tokenCall, unseal, type GoogleEnv } from '../_lib/google.ts'
import { formCount, monthRange, topQueries, visitSources, type GaRow, type GoogleMonth, type GoogleOptions, type GscRow } from '../../src/lib/google.ts'

type Env = DbEnv & GoogleEnv
interface Body { want?: string; code?: string; state?: string; client_id?: string; month?: string }
const message = (e: unknown) => (e instanceof GoogleError ? e.message : 'Something went wrong talking to Google. Try again.')

export async function onRequestPost({ request, env }: { request: Request; env: Env }): Promise<Response> {
  const db = await staffDb(request, env)
  if (db instanceof Response) return db
  const body = await request.json().catch(() => ({})) as Body
  const secret = env.GOOGLE_CLIENT_SECRET, clientId = env.GOOGLE_CLIENT_ID
  if (!secret || !clientId) return body.want === 'status' ? json({ ready: false, email: '' }) : fail(501, 'setup', 'Google isn’t set up in Cloudflare yet.')

  const table = `${db.url}/rest/v1/google_connection`
  const user = String(jwtPart(db.headers.authorization).sub ?? '')
  const redirect = `${new URL(request.url).origin}/google-connected`

  try {
    if (body.want === 'start') return json({ url: signInUrl(clientId, redirect, await makeState(user, secret)) })

    if (body.want === 'finish') {
      if (!body.code || !(await checkState(String(body.state ?? ''), user, secret))) return fail(400, 'state', 'That Google sign-in expired. Press Connect Google again.')
      const t = await tokenCall(env, { grant_type: 'authorization_code', code: body.code, redirect_uri: redirect })
      const granted = (t.scope ?? '').split(' ')
      if (!SCOPES.every(s => granted.includes(s))) return fail(400, 'scopes', 'Google needs both boxes ticked: Analytics and Search Console. Press Connect Google again and tick them both.')
      if (!t.refresh_token) return fail(400, 'google', 'Google didn’t finish the sign-in. Press Connect Google again.')
      const email = String(jwtPart(t.id_token ?? '').email ?? '')
      const saved = await fetch(`${table}?on_conflict=id`, { method: 'POST', headers: { ...db.headers, prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ id: 1, email, token_enc: await seal(t.refresh_token, secret), connected_at: new Date().toISOString() }) })
      return saved.ok ? json({ ready: true, email }) : fail(500, 'database', 'The sign-in couldn’t be saved. Run 20261230000000_google.sql in the Supabase SQL Editor, then connect again.')
    }

    const got = await fetch(`${table}?id=eq.1&select=email,token_enc`, { headers: db.headers })
    if (!got.ok) return fail(500, 'database', 'The database isn’t ready for Google yet. Run 20261230000000_google.sql in the Supabase SQL Editor.')
    const [link] = await got.json() as { email: string; token_enc: string }[]
    if (body.want === 'status') return json({ ready: true, email: link?.email ?? '', connected: !!link })
    if (!link) return fail(409, 'reconnect', 'Connect Google first.')

    if (body.want === 'disconnect') {
      const token = await unseal(link.token_enc, secret).catch(() => '')
      if (token) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }).toString() }).catch(() => null)
      const gone = await fetch(`${table}?id=eq.1`, { method: 'DELETE', headers: db.headers })
      return gone.ok ? json({ ready: true, email: '', connected: false }) : fail(500, 'database', 'Couldn’t disconnect. Try again.')
    }

    const { access_token: token = '' } = await tokenCall(env, { grant_type: 'refresh_token', refresh_token: await unseal(link.token_enc, secret) })
    if (body.want === 'options') return json(await options(token, link.email))
    if (body.want === 'month') {
      if (!/^[0-9a-f-]{36}$/i.test(body.client_id ?? '') || !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(body.month ?? '')) return fail(400, 'request', 'That request isn’t valid.')
      const res = await fetch(`${db.url}/rest/v1/clients?id=eq.${body.client_id}&select=ga_property_id,gsc_site`, { headers: db.headers })
      const [c] = res.ok ? await res.json() as { ga_property_id: string; gsc_site: string }[] : []
      if (!c) return fail(404, 'client', 'That client wasn’t found.')
      if (!c.ga_property_id && !c.gsc_site) return fail(422, 'choose', 'Choose this client’s Analytics and Search Console on their page first.')
      return json(await month(token, c.ga_property_id, c.gsc_site, body.month!))
    }
    return fail(400, 'request', 'That request isn’t valid.')
  } catch (e) {
    return fail(502, e instanceof GoogleError ? e.code : 'google', message(e))
  }
}

async function options(token: string, email: string): Promise<GoogleOptions> {
  const problems: string[] = []
  const properties: GoogleOptions['properties'] = []
  const [, sites] = await Promise.all([
    (async () => {
      let page = ''
      do {
        const r = await ask<{ accountSummaries?: { propertySummaries?: { property: string; displayName: string }[] }[]; nextPageToken?: string }>(token, 'Google Analytics', `https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200${page && `&pageToken=${encodeURIComponent(page)}`}`)
        for (const a of r.accountSummaries ?? []) for (const p of a.propertySummaries ?? []) properties.push({ id: p.property.replace('properties/', ''), name: p.displayName })
        page = r.nextPageToken ?? ''
      } while (page)
    })().catch(e => { problems.push(message(e)) }),
    ask<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>(token, 'Search Console', 'https://www.googleapis.com/webmasters/v3/sites')
      .then(r => (r.siteEntry ?? []).filter(s => s.permissionLevel !== 'siteUnverifiedUser').map(s => s.siteUrl).sort())
      .catch(e => { problems.push(message(e)); return [] as string[] }),
  ])
  return { email, properties: properties.sort((a, b) => a.name.localeCompare(b.name)), sites, problems }
}

async function month(token: string, property: string, site: string, m: string): Promise<GoogleMonth> {
  const problems: string[] = [], now = monthRange(m), before = monthRange(m, 1)
  const gsc = (range: { start: string; end: string }, more: object) =>
    ask<{ rows?: GscRow[] }>(token, 'Search Console', `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { startDate: range.start, endDate: range.end, ...more }).then(r => r.rows ?? [])
  const ga = (more: object) =>
    ask<{ rows?: GaRow[] }>(token, 'Google Analytics', `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`, { dateRanges: [{ startDate: now.start, endDate: now.end }], ...more }).then(r => r.rows ?? [])

  const [search, analytics] = await Promise.all([
    !site ? null : Promise.all([gsc(now, {}), gsc(now, { dimensions: ['query'], rowLimit: 25 }), gsc(before, { dimensions: ['query'], rowLimit: 5000 })])
      .then(([total, q, old]) => {
        if (!total[0]) { problems.push('Search Console has nothing for this month. That’s normal if the site was added to it later.'); return null }
        return { clicks: total[0].clicks, impressions: total[0].impressions, queries: topQueries(q, old) }
      }).catch(e => { problems.push(message(e)); return null }),
    !property ? null : Promise.all([
      ga({ metrics: [{ name: 'sessions' }] }),
      ga({ metrics: [{ name: 'sessions' }], dimensions: [{ name: 'sessionDefaultChannelGroup' }] }),
      ga({ metrics: [{ name: 'eventCount' }], dimensions: [{ name: 'eventName' }], dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: ['form_submit', 'generate_lead'] } } } }),
    ]).then(([total, sources, events]) => {
      const sessions = Number(total[0]?.metricValues?.[0]?.value) || 0
      if (!sessions) { problems.push('Analytics has no visits for this month. That’s normal if it was added to the site later.'); return null }
      return { sessions, forms: formCount(events), sources: visitSources(sources) }
    }).catch(e => { problems.push(message(e)); return null }),
  ])
  if (!site) problems.push('Search Console isn’t chosen for this client yet.')
  if (!property) problems.push('Analytics isn’t chosen for this client yet.')
  return { search, analytics, problems: [...new Set(problems)] }
}
