import { supabase } from './supabase'
import { must, useData } from './useData'
import type { Activity, AuditScore, BrandKit, Channel, Check, Client, Pending, SearchReport } from './types'

export interface ClientBundle {
  client: Client; kit: BrandKit; channels: Channel[]; checks: Check[]; activity: Activity[]
  scores: AuditScore[]; reports: SearchReport[]; pending: Pending
}

export async function loadClient(id: string): Promise<ClientBundle> {
  const [client, kit, channels, checks, activity, scores, reports, pending] = await Promise.all([
    supabase.from('clients').select('*').eq('id', id).single(),
    supabase.from('brand_kits').select('*').eq('client_id', id).single(),
    supabase.from('channels').select('*').eq('client_id', id),
    supabase.from('checks').select('*').eq('client_id', id).order('sort'),
    supabase.from('activity').select('*').eq('client_id', id).order('occurred_at', { ascending: false }).limit(50),
    supabase.from('audit_scores').select('*').eq('client_id', id).order('month'),
    supabase.from('search_reports').select('*').eq('client_id', id).eq('status', 'sent').order('month', { ascending: false }).limit(13),
    supabase.rpc('client_pending', { c: id }).single(),
  ])
  return {
    client: must(client) as Client, kit: must(kit) as BrandKit, channels: must(channels) as Channel[], checks: must(checks) as Check[],
    activity: must(activity) as Activity[], scores: must(scores) as AuditScore[], reports: must(reports) as SearchReport[],
    pending: (must(pending) as Pending | null) ?? { check_ids: [], brand_pending: false, brand_fields: [], brand_returned_note: null, brand_returned_at: null },
  }
}

export const useClient = (id: string) => useData(() => loadClient(id), [id])

export function channelStatus(kind: string, b: ClientBundle) {
  const ch = b.channels.find(c => c.kind === kind)
  if (!b.client.audit_ready) return { k: 'fix', l: 'Being reviewed', d: ch?.detail || '' }
  const failing = b.checks.filter(c => c.channel === kind && !c.passing)
  if (!failing.length) return { k: 'ok', l: 'Up to date', d: ch?.detail || '' }
  const onIt = failing.some(f => b.pending.check_ids.includes(f.id))
  return { k: onIt ? 'fix' : 'bad', l: onIt ? 'Team on it' : 'Needs attention', d: failing[0].issue || failing[0].label }
}
