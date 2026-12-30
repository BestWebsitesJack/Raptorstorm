export type ChannelKind = 'web' | 'gbp' | 'social' | 'email' | 'print'

export interface Profile { id: string; email: string; full_name: string; role: 'staff' | 'client'; client_id: string | null }
export interface Client { id: string; name: string; vertical: string; locations: number; plan: string; monthly_fee: number; website: string; address: string; audit_ready: boolean; site_shot_url?: string; site_shot_mobile_url?: string; site_shot_at?: string | null; ga_property_id?: string; gsc_site?: string }
export interface BrandKit {
  client_id: string; name: string; tagline: string; primary_color: string; accent_color: string; bg_color: string
  head_font: string; body_font: string; phone: string; logo_url: string; voice_do: string[]; voice_avoid: string[]
}
export interface Channel { id: string; client_id: string; kind: ChannelKind; detail: string }
export interface Check { id: string; client_id: string; key: string; label: string; channel: ChannelKind; weight: number; passing: boolean; issue: string; sort: number }
export interface Draft {
  id: string; client_id: string; kind: 'fix' | 'brand'; check_id: string | null; channel_label: string; title: string; source: string
  why: string; before_text: string; after_text: string; client_note: string; payload: Partial<BrandKit> | null
  status: 'pending' | 'approved' | 'returned'; return_note: string; created_at: string; decided_at: string | null
}
export interface Activity { id: string; client_id: string; occurred_at: string; channel_label: string; body: string }
export interface AuditScore { client_id: string; month: string; score: number }
export interface Query { q: string; clicks: number; impressions: number; position: number; prev_position: number }
export interface Source { label: string; pct: number }
export interface SearchReport {
  id: string; client_id: string; month: string; impressions: number; clicks: number; calls: number; directions: number
  sessions: number; forms: number; queries: Query[]; sources: Source[]; next_steps: string[]; summary: string
  status: 'draft' | 'sent'; sent_at: string | null
}
export interface Pending { check_ids: string[]; brand_pending: boolean; brand_fields: string[]; brand_returned_note: string | null; brand_returned_at: string | null }
