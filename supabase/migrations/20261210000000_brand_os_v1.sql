-- Brand OS Version 1 schema
-- Two kinds of signed-in people:
--   staff  : the Best Websites team. Sees every client, approves drafts, writes reports.
--   client : a business owner. Sees only their own business, edits the brand kit,
--            and only ever sees the short client note once a draft is approved.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.clients (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  vertical     text not null default '',
  locations    int  not null default 1 check (locations > 0),
  plan         text not null default 'Essentials' check (plan in ('Essentials','Signature','Multi-location')),
  monthly_fee  int  not null default 0 check (monthly_fee >= 0),
  website      text not null default '',
  address      text not null default '',
  created_at   timestamptz not null default now()
);

create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text not null default '',
  role        text not null default 'client' check (role in ('staff','client')),
  client_id   uuid references public.clients(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index on public.profiles (client_id);

-- Staff add an email here; whoever signs up (or already signed up) with it
-- is attached to that client.
create table public.client_invites (
  email       text primary key,
  client_id   uuid not null references public.clients(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table public.brand_kits (
  client_id     uuid primary key references public.clients(id) on delete cascade,
  name          text not null default '',
  tagline       text not null default '',
  primary_color text not null default '#1A2744',
  accent_color  text not null default '#B8860B',
  bg_color      text not null default '#F7F5F0',
  head_font     text not null default 'Playfair Display',
  body_font     text not null default 'DM Sans',
  phone         text not null default '',
  logo_url      text not null default '',
  voice_do      text[] not null default '{}',
  voice_avoid   text[] not null default '{}',
  updated_at    timestamptz not null default now()
);

create table public.channels (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients(id) on delete cascade,
  kind       text not null check (kind in ('web','gbp','social','email','print')),
  detail     text not null default '',
  unique (client_id, kind)
);

create table public.checks (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients(id) on delete cascade,
  key        text not null,
  label      text not null,
  channel    text not null check (channel in ('web','gbp','social','email','print')),
  weight     int  not null check (weight > 0),
  passing    boolean not null default true,
  issue      text not null default '',
  sort       int  not null default 0,
  updated_at timestamptz not null default now(),
  unique (client_id, key)
);

-- Work the team prepares. Clients never read this table directly.
create table public.drafts (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid not null references public.clients(id) on delete cascade,
  kind          text not null default 'fix' check (kind in ('fix','brand')),
  check_id      uuid references public.checks(id) on delete set null,
  channel_label text not null default '',
  title         text not null,
  source        text not null default '',
  why           text not null default '',
  before_text   text not null default '',
  after_text    text not null default '',
  client_note   text not null,
  payload       jsonb,            -- proposed brand kit, for kind = 'brand'
  status        text not null default 'pending' check (status in ('pending','approved','returned')),
  return_note   text not null default '',
  created_by    uuid references public.profiles(id) on delete set null,
  decided_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz
);
create index on public.drafts (status, created_at desc);
create unique index drafts_one_pending_brand on public.drafts (client_id) where kind = 'brand' and status = 'pending';

-- "What we did for you" feed. Only ever holds client-safe text.
create table public.activity (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  occurred_at  timestamptz not null default now(),
  channel_label text not null default '',
  body         text not null,
  draft_id     uuid references public.drafts(id) on delete set null
);
create index on public.activity (client_id, occurred_at desc);

-- Monthly brand health history (one row per client per month).
create table public.audit_scores (
  client_id  uuid not null references public.clients(id) on delete cascade,
  month      date not null,
  score      int  not null check (score between 0 and 100),
  primary key (client_id, month)
);

-- Monthly search numbers. Entered by staff in V1; pulled from Google in a later version.
create table public.search_reports (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  month        date not null,
  impressions  int not null default 0,
  clicks       int not null default 0,
  calls        int not null default 0,
  directions   int not null default 0,
  sessions     int not null default 0,
  forms        int not null default 0,
  queries      jsonb not null default '[]',  -- [{q, clicks, impressions, position, prev_position}]
  sources      jsonb not null default '[]',  -- [{label, pct}]
  next_steps   text[] not null default '{}',
  summary      text not null default '',
  status       text not null default 'draft' check (status in ('draft','sent')),
  sent_at      timestamptz,
  updated_at   timestamptz not null default now(),
  unique (client_id, month)
);

-- ---------------------------------------------------------------------------
-- Helpers used by policies
-- ---------------------------------------------------------------------------

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'staff');
$$;

create or replace function public.my_client_id() returns uuid
language sql stable security definer set search_path = public as $$
  select client_id from profiles where id = auth.uid();
$$;

create or replace function public.can_see_client(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() or c = public.my_client_id();
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- New auth user -> profile, attached to a client if invited.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name, client_id)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    (select client_id from client_invites where email = lower(new.email))
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Invite for someone who already has an account -> attach now.
create or replace function public.handle_invite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.email := lower(new.email);
  update profiles set client_id = new.client_id
   where email = new.email and role = 'client';
  return new;
end $$;

create trigger on_invite_upsert
  before insert or update on public.client_invites
  for each row execute function public.handle_invite();

-- New client -> brand kit, the five channels and the nine standard checks.
create or replace function public.seed_client() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into brand_kits (client_id, name, voice_do, voice_avoid)
  values (new.id, new.name,
          array['Warm and steady','Plain-spoken, short sentences','Confident, never salesy'],
          array['Jargon in public posts','Hard-sell language']);

  insert into channels (client_id, kind, detail) values
    (new.id, 'web',    coalesce(nullif(new.website, ''), 'Website')),
    (new.id, 'gbp',    'Google Business Profile'),
    (new.id, 'social', 'Profile, cover and highlights'),
    (new.id, 'email',  'Staff email signatures'),
    (new.id, 'print',  'Business cards and letterhead');

  insert into checks (client_id, key, label, channel, weight, sort) values
    (new.id, 'logo',    'Same logo on every channel',               'social', 12, 1),
    (new.id, 'hours',   'Hours match everywhere',                   'gbp',    10, 2),
    (new.id, 'reviews', 'Reviews answered within 2 days',           'gbp',    10, 3),
    (new.id, 'colors',  'Brand colors consistent',                  'web',    14, 4),
    (new.id, 'phone',   'Phone number matches everywhere',          'email',  12, 5),
    (new.id, 'posts',   'Google update posted in the last 30 days', 'gbp',    10, 6),
    (new.id, 'sig',     'Staff email signatures current',           'email',  12, 7),
    (new.id, 'site',    'Website secure and loading fast',          'web',    10, 8),
    (new.id, 'print',   'Print templates on current brand',         'print',  10, 9);
  return new;
end $$;

create trigger on_client_created
  after insert on public.clients
  for each row execute function public.seed_client();

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

create trigger touch_checks before update on public.checks for each row execute function public.touch_updated_at();
create trigger touch_kits before update on public.brand_kits for each row execute function public.touch_updated_at();
create trigger touch_reports before update on public.search_reports for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Health score
-- ---------------------------------------------------------------------------

create or replace function public.health_score(c uuid) returns int
language sql stable security invoker set search_path = public as $$
  select coalesce(round(100.0 * sum(weight) filter (where passing) / nullif(sum(weight), 0))::int, 100)
  from checks where client_id = c;
$$;

create view public.client_health with (security_invoker = true) as
  select c.id as client_id, public.health_score(c.id) as score
  from public.clients c;

-- Run monthly (pg_cron or by hand) to record each client's score.
create or replace function public.snapshot_audit_scores(m date default date_trunc('month', now())::date)
returns void language sql security definer set search_path = public as $$
  insert into audit_scores (client_id, month, score)
  select id, m, health_score(id) from clients
  on conflict (client_id, month) do update set score = excluded.score;
$$;
revoke execute on function public.snapshot_audit_scores(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Actions (RPC)
-- ---------------------------------------------------------------------------

-- What a client is allowed to know about pending work, without the internal reasoning.
create or replace function public.client_pending(c uuid)
returns table (check_ids uuid[], brand_pending boolean, brand_fields text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_see_client(c) then raise exception 'not allowed'; end if;
  return query
  select
    coalesce(array_agg(d.check_id) filter (where d.kind = 'fix' and d.check_id is not null), '{}'),
    bool_or(d.kind = 'brand') is true,
    coalesce((select array(select jsonb_object_keys(d2.payload)) from drafts d2
               where d2.client_id = c and d2.kind = 'brand' and d2.status = 'pending' limit 1), '{}')
  from drafts d where d.client_id = c and d.status = 'pending';
end $$;

-- Client (or staff on their behalf) sends brand kit changes for review.
-- payload holds only the changed fields.
create or replace function public.submit_brand_kit(c uuid, changes jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  allowed text[] := array['name','tagline','primary_color','accent_color','bg_color','head_font','body_font','phone','logo_url'];
  k text; who text; draft uuid; labels text;
begin
  if not can_see_client(c) then raise exception 'not allowed'; end if;
  if changes is null or changes = '{}'::jsonb then raise exception 'no changes'; end if;
  for k in select jsonb_object_keys(changes) loop
    if not k = any(allowed) then raise exception 'field % cannot be changed', k; end if;
    if jsonb_typeof(changes->k) <> 'string' then raise exception 'field % must be text', k; end if;
  end loop;
  if changes ? 'logo_url' and changes->>'logo_url' <> '' and changes->>'logo_url' !~ '^https://' then
    raise exception 'logo must be an https link';
  end if;
  for k in select unnest(array['primary_color','accent_color','bg_color']) loop
    if changes ? k and changes->>k !~ '^#[0-9A-Fa-f]{6}$' then raise exception '% must look like #1A2744', k; end if;
  end loop;

  select coalesce(nullif(full_name, ''), email) into who from profiles where id = auth.uid();
  select string_agg(replace(replace(replace(x, '_color', ' color'), '_font', ' font'), '_url', ''), ', ')
    into labels from jsonb_object_keys(changes) x;

  delete from drafts where client_id = c and kind = 'brand' and status = 'pending';
  insert into drafts (client_id, kind, channel_label, title, source, why, client_note, payload, created_by)
  values (c, 'brand', 'All channels', 'Roll out brand kit changes everywhere',
          'Requested by ' || coalesce(who, 'the client') || ' from the brand kit',
          'Changed: ' || labels || '. Check contrast on website buttons and that print files still meet bleed before approving. Approval updates the website, Google, social, email signatures and print together.',
          'Rolled out your updated brand kit to your website, Google, social, email signatures and print.',
          changes, auth.uid())
  returning id into draft;
  return draft;
end $$;

-- Staff approve: apply the change, mark the check passing, tell the client.
create or replace function public.approve_draft(d uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r drafts;
begin
  if not is_staff() then raise exception 'staff only'; end if;
  select * into r from drafts where id = d and status = 'pending' for update;
  if not found then raise exception 'draft not found or already decided'; end if;

  if r.kind = 'brand' and r.payload is not null then
    update brand_kits set
      name          = coalesce(r.payload->>'name', name),
      tagline       = coalesce(r.payload->>'tagline', tagline),
      primary_color = coalesce(r.payload->>'primary_color', primary_color),
      accent_color  = coalesce(r.payload->>'accent_color', accent_color),
      bg_color      = coalesce(r.payload->>'bg_color', bg_color),
      head_font     = coalesce(r.payload->>'head_font', head_font),
      body_font     = coalesce(r.payload->>'body_font', body_font),
      phone         = coalesce(r.payload->>'phone', phone),
      logo_url      = coalesce(r.payload->>'logo_url', logo_url)
    where client_id = r.client_id;
  elsif r.check_id is not null then
    update checks set passing = true, issue = '' where id = r.check_id;
  end if;

  update drafts set status = 'approved', decided_by = auth.uid(), decided_at = now() where id = d;
  insert into activity (client_id, channel_label, body, draft_id)
  values (r.client_id, r.channel_label, r.client_note, r.id);
end $$;

create or replace function public.return_draft(d uuid, note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'staff only'; end if;
  update drafts set status = 'returned', return_note = coalesce(note, ''), decided_by = auth.uid(), decided_at = now()
   where id = d and status = 'pending';
  if not found then raise exception 'draft not found or already decided'; end if;
end $$;

-- Staff send the monthly search summary to the client.
create or replace function public.send_search_report(r uuid)
returns void language plpgsql security definer set search_path = public as $$
declare rep search_reports;
begin
  if not is_staff() then raise exception 'staff only'; end if;
  select * into rep from search_reports where id = r;
  if not found then raise exception 'report not found'; end if;
  if rep.status <> 'sent' then
    insert into activity (client_id, channel_label, body)
    values (rep.client_id, 'Search', 'Sent your ' || to_char(rep.month, 'FMMonth') || ' search report: ' || rep.clicks || ' people found you on Google.');
  end if;
  update search_reports set status = 'sent', sent_at = now() where id = r;
end $$;

revoke execute on function public.approve_draft(uuid), public.return_draft(uuid, text),
  public.send_search_report(uuid), public.submit_brand_kit(uuid, jsonb), public.client_pending(uuid)
  from public, anon;
grant execute on function public.approve_draft(uuid), public.return_draft(uuid, text),
  public.send_search_report(uuid), public.submit_brand_kit(uuid, jsonb), public.client_pending(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.clients        enable row level security;
alter table public.profiles       enable row level security;
alter table public.client_invites enable row level security;
alter table public.brand_kits     enable row level security;
alter table public.channels       enable row level security;
alter table public.checks         enable row level security;
alter table public.drafts         enable row level security;
alter table public.activity       enable row level security;
alter table public.audit_scores   enable row level security;
alter table public.search_reports enable row level security;

-- Read: staff see everything, clients see their own business.
create policy "read own client"   on public.clients      for select to authenticated using (can_see_client(id));
create policy "read own kit"      on public.brand_kits   for select to authenticated using (can_see_client(client_id));
create policy "read own channels" on public.channels     for select to authenticated using (can_see_client(client_id));
create policy "read own checks"   on public.checks       for select to authenticated using (can_see_client(client_id));
create policy "read own activity" on public.activity     for select to authenticated using (can_see_client(client_id));
create policy "read own scores"   on public.audit_scores for select to authenticated using (can_see_client(client_id));
create policy "read sent reports" on public.search_reports for select to authenticated
  using (is_staff() or (client_id = my_client_id() and status = 'sent'));
create policy "read self"         on public.profiles     for select to authenticated using (id = auth.uid() or is_staff());

-- Staff-only tables and writes. Clients change things only through the RPCs above.
create policy "staff drafts"   on public.drafts         for all to authenticated using (is_staff()) with check (is_staff());
create policy "staff invites"  on public.client_invites for all to authenticated using (is_staff()) with check (is_staff());
create policy "staff clients"  on public.clients        for all to authenticated using (is_staff()) with check (is_staff());
create policy "staff kits"     on public.brand_kits     for all to authenticated using (is_staff()) with check (is_staff());
create policy "staff channels" on public.channels       for all to authenticated using (is_staff()) with check (is_staff());
create policy "staff checks"   on public.checks         for all to authenticated using (is_staff()) with check (is_staff());
create policy "staff activity" on public.activity       for all to authenticated using (is_staff()) with check (is_staff());
create policy "staff scores"   on public.audit_scores   for all to authenticated using (is_staff()) with check (is_staff());
create policy "staff reports"  on public.search_reports for all to authenticated using (is_staff()) with check (is_staff());
-- Staff can attach people to clients. Nobody can change roles from the app;
-- promote a staff member in the SQL editor (see README).
create policy "staff profiles" on public.profiles for update to authenticated using (is_staff()) with check (is_staff());
revoke update on public.profiles from authenticated;
grant update (client_id, full_name) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Logo storage: public read, clients write under their own client id folder.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1572864, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy "logo upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and (storage.foldername(name))[1] = coalesce(
    case when public.is_staff() then (storage.foldername(name))[1] end,
    public.my_client_id()::text));
