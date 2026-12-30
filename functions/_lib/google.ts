// Google sign-in and reports for functions/api/google.ts.

export interface GoogleEnv { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string }
export class GoogleError extends Error {
  code: string
  constructor(code: string, message: string) { super(message); this.code = code }
}

export const SCOPES = ['https://www.googleapis.com/auth/analytics.readonly', 'https://www.googleapis.com/auth/webmasters.readonly']

const enc = new TextEncoder()
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
export function jwtPart(token: string): Record<string, unknown> {
  try { return JSON.parse(new TextDecoder().decode(unb64(token.split('.')[1]))) } catch { return {} }
}

// The Google client secret never leaves Cloudflare, so keys made from it keep the saved sign-in
// useless to anyone who can only read the database.
const keyBytes = (secret: string, use: string) => crypto.subtle.digest('SHA-256', enc.encode(`brand-os:${use}:${secret}`))
async function aes(secret: string) { return crypto.subtle.importKey('raw', await keyBytes(secret, 'token'), 'AES-GCM', false, ['encrypt', 'decrypt']) }
export async function seal(text: string, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return `${b64(iv)}.${b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(secret), enc.encode(text)))}`
}
export async function unseal(sealed: string, secret: string) {
  try {
    const [iv, data] = sealed.split('.').map(unb64)
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await aes(secret), data))
  } catch { throw new GoogleError('reconnect', 'The saved Google sign-in can’t be read any more. Connect Google again.') }
}

/** A short-lived signed note that ties the trip to Google to the person who started it. */
async function hmac(secret: string) { return crypto.subtle.importKey('raw', await keyBytes(secret, 'state'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']) }
export async function makeState(user: string, secret: string, now = Date.now()) {
  const body = `${user}.${now + 15 * 60_000}`
  return `${body}.${b64(await crypto.subtle.sign('HMAC', await hmac(secret), enc.encode(body)))}`
}
export async function checkState(state: string, user: string, secret: string, now = Date.now()) {
  const [who, until, sig] = state.split('.')
  if (!sig || who !== user || !(Number(until) > now)) return false
  try { return await crypto.subtle.verify('HMAC', await hmac(secret), unb64(sig), enc.encode(`${who}.${until}`)) } catch { return false }
}

export function signInUrl(clientId: string, redirect: string, state: string) {
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: ['openid', 'email', ...SCOPES].join(' '),
    access_type: 'offline', prompt: 'consent select_account', state,
  })
}

interface Tokens { access_token?: string; refresh_token?: string; id_token?: string; scope?: string; error?: string }
export async function tokenCall(env: GoogleEnv, params: Record<string, string>): Promise<Tokens> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, ...params }).toString(),
  })
  const t = await res.json().catch(() => ({})) as Tokens
  if (res.ok) return t
  if (t.error === 'invalid_client') throw new GoogleError('setup_bad', 'Google didn’t accept GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Check both in Cloudflare.')
  if (t.error === 'invalid_grant') throw new GoogleError('reconnect', 'Google needs you to sign in again. Press Connect Google.')
  throw new GoogleError('google', 'Google sign-in didn’t work. Try again in a minute.')
}

/** Calls a Google report and turns its errors into something a person can act on. */
export async function ask<T>(token: string, what: string, url: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) })
  } catch { throw new GoogleError('google', `${what} took too long to answer. Try again.`) }
  if (res.ok) return await res.json() as T
  const text = await res.text()
  if (/SERVICE_DISABLED|accessNotConfigured|has not been used in project/.test(text)) throw new GoogleError('api_off', `${what} isn’t switched on in your Google Cloud project yet. Turn on its API, wait a few minutes and try again.`)
  if (res.status === 401) throw new GoogleError('reconnect', 'Google needs you to sign in again. Press Connect Google.')
  if (res.status === 403 || res.status === 404) throw new GoogleError('access', `Your Google account can’t open this client in ${what}. Check the right one is chosen on the client’s page.`)
  throw new GoogleError('google', `${what} answered with an error (${res.status}). Try again in a minute.`)
}
