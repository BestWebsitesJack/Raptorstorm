// Shared by the Pages Functions: replies, and checking the caller is on the team.

export interface DbEnv { VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string }
export interface Db { url: string; headers: Record<string, string> }

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
export const fail = (status: number, code: string, message: string) => json({ code, message }, status)

/** Asks the database, as the signed-in person, whether they're staff. Gives back database access as them, or the refusal to send. */
export async function staffDb(request: Request, env: DbEnv): Promise<Db | Response> {
  const auth = request.headers.get('authorization') ?? ''
  const url = env.VITE_SUPABASE_URL?.replace(/\/$/, ''), key = env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) return fail(500, 'setup', 'The Supabase settings are missing in Cloudflare Pages.')
  if (!/^Bearer \S+$/.test(auth)) return fail(401, 'auth', 'Sign in first.')
  const headers = { apikey: key, authorization: auth, 'content-type': 'application/json' }
  const staff = await fetch(`${url}/rest/v1/rpc/is_staff`, { method: 'POST', headers, body: '{}' })
  if (!staff.ok || (await staff.json()) !== true) return fail(403, 'auth', 'Only the Best Websites team can do this.')
  return { url, headers }
}
