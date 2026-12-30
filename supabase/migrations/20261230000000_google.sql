-- Google Analytics and Search Console: one sign-in for the agency, and which property belongs to each client.
-- Safe to run more than once.

alter table public.clients add column if not exists ga_property_id text not null default '' check (ga_property_id ~ '^[0-9]*$');
alter table public.clients add column if not exists gsc_site text not null default '';

-- One row: the Google account the agency connected. The token is encrypted before it gets here,
-- with a key only the Cloudflare function has, so it can't be used from the browser or this table.
create table if not exists public.google_connection (
  id            int primary key default 1 check (id = 1),
  email         text not null default '',
  token_enc     text not null,
  connected_at  timestamptz not null default now()
);
alter table public.google_connection enable row level security;
grant select, insert, update, delete on public.google_connection to authenticated;
drop policy if exists "staff google" on public.google_connection;
create policy "staff google" on public.google_connection for all to authenticated using (is_staff()) with check (is_staff());
