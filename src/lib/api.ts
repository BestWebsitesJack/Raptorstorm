import { supabase } from './supabase'

export class ApiError extends Error { constructor(public code: string, message: string) { super(message) } }

/** Calls one of our Cloudflare functions as the signed-in person. */
export async function callApi(path: string, body: object): Promise<Response> {
  const { data } = await supabase.auth.getSession()
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: JSON.stringify(body),
  })
  if (res.ok && !res.headers.get('content-type')?.startsWith('text/html')) return res
  const e = await res.json().catch(() => null) as { code?: string; message?: string } | null
  throw new ApiError(e?.code ?? 'offline', e?.message ?? 'This part isn’t running here. It works on the live site.')
}
export const google = async <T,>(want: string, more: object = {}) => await (await callApi('/api/google', { want, ...more })).json() as T
