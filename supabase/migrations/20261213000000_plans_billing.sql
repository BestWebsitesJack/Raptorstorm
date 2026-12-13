-- Phase 1: service plans, Stripe billing, time log and plan change requests.
-- Prices are in cents. Sales tax is added on top of every plan price.

-- ---------------------------------------------------------------------------
-- Settings (one row)
-- ---------------------------------------------------------------------------
create table public.billing_settings (
  id                  int primary key default 1 check (id = 1),
  sales_tax_rate      numeric(6,4) not null default 0.0780,   -- Hamilton County, Ohio combined rate
  sales_tax_label     text not null default 'Ohio sales tax (Hamilton County)',
  grace_days          int not null default 10 check (grace_days between 0 and 60),
  extra_hour_cents    int not null default 10000 check (extra_hour_cents >= 0),
  annual_free_months  int not null default 1 check (annual_free_months between 0 and 6),
  stripe_tax_rate_id  text,          -- filled in by the billing functions
  updated_at          timestamptz not null default now()
);
insert into public.billing_settings (id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Plans
-- ---------------------------------------------------------------------------
create table public.plans (
  id                 text primary key check (id ~ '^[a-z0-9-]+$'),
  name               text not null,
  monthly_cents      int  not null check (monthly_cents >= 0),
  new_client_cents   int  check (new_client_cents >= 0),  -- optional higher price for new sign-ups
  included_hours     numeric(5,2) not null default 0 check (included_hours >= 0),
  turnaround         text not null default '',
  summary            text not null default '',
  features           text[] not null default '{}',
  sort               int  not null default 0,
  active             boolean not null default true,
  stripe_product_id  text,
  updated_at         timestamptz not null default now()
);

insert into public.plans (id, name, monthly_cents, new_client_cents, included_hours, turnaround, summary, features, sort) values
 ('care', 'Care', 15000, null, 1, '3 business days',
  'Keep your website safe, current and online.',
  array['Hosting, domain and SSL renewals','Email and DNS management','Software updates, backups and uptime monitoring','1 hour of edits a month'], 1),
 ('growth', 'Growth', 35000, null, 2, '2 business days',
  'Everything in Care, plus steady local search work.',
  array['Everything in Care','On-page SEO for 1 to 2 pages a month','2 Google Business Profile posts a month','Review monitoring','Short monthly report','2 hours of edits a month'], 2),
 ('pro', 'Pro', 50000, 60000, 4, '1 to 2 business days',
  'Everything in Growth, plus deeper SEO and a monthly audit.',
  array['Everything in Growth','SEO for 4 to 6 pages a month','Monthly site audit with fixes','Schema markup, rank tracking and internal linking','Copy and photo changes','2 premium widgets included','10% off video','Detailed monthly report','4 hours of edits a month'], 3),
 ('full', 'Full Service', 85000, null, 6, 'Next business day',
  'Everything in Pro, plus new content, video and a quarterly strategy call.',
  array['Everything in Pro','2 new content pieces a month','New pages as needed','Up to 4 premium widgets','1 video a quarter','1 small design job a quarter','Quarterly strategy call','6 hours of edits a month'], 4);

-- ---------------------------------------------------------------------------
-- Each client's subscription
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  client_id               uuid primary key references public.clients(id) on delete cascade,
  plan_id                 text not null references public.plans(id),
  price_override_cents    int check (price_override_cents >= 0),   -- this client's monthly price, if different
  billing_interval        text not null default 'month' check (billing_interval in ('month','year')),
  status                  text not null default 'not_started'
                            check (status in ('not_started','active','past_due','canceled')),
  past_due_since          timestamptz,
  current_period_end      timestamptz,
  stripe_customer_id      text,
  stripe_subscription_id  text,
  updated_at              timestamptz not null default now()
);

-- Staff log time against a client. The description is shown to the owner.
create table public.time_entries (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients(id) on delete cascade,
  worked_on   date not null default current_date,
  hours       numeric(5,2) not null check (hours > 0 and hours <= 24),
  description text not null default '',
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index on public.time_entries (client_id, worked_on desc);

-- An owner asks to change plans. Staff apply it, then mark it done.
create table public.plan_requests (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid not null references public.clients(id) on delete cascade,
  from_plan     text references public.plans(id),
  to_plan       text not null references public.plans(id),
  status        text not null default 'new' check (status in ('new','done','declined')),
  requested_by  uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz
);
create unique index plan_requests_one_open on public.plan_requests (client_id) where status = 'new';

create trigger touch_plans before update on public.plans for each row execute function public.touch_updated_at();
create trigger touch_subs  before update on public.subscriptions for each row execute function public.touch_updated_at();
create trigger touch_bset  before update on public.billing_settings for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Keep clients.plan and clients.monthly_fee in step with the subscription,
-- so the existing screens show the new plan names.
-- ---------------------------------------------------------------------------
alter table public.clients drop constraint if exists clients_plan_check;

create or replace function public.sync_client_plan() returns trigger
language plpgsql security definer set search_path = public as $$
declare p plans;
begin
  select * into p from plans where id = new.plan_id;
  update clients set plan = p.name,
         monthly_fee = round(coalesce(new.price_override_cents, p.monthly_cents) / 100.0)::int
   where id = new.client_id;
  return new;
end $$;
create trigger on_subscription_change after insert or update of plan_id, price_override_cents on public.subscriptions
  for each row execute function public.sync_client_plan();

-- ---------------------------------------------------------------------------
-- What the owner may know about billing. "paused" is worked out here:
-- past due for longer than the grace period.
-- ---------------------------------------------------------------------------
create or replace function public.client_billing(c uuid)
returns table (plan_id text, monthly_cents int, billing_interval text, status text,
               pause_on timestamptz, current_period_end timestamptz, has_customer boolean,
               hours_used numeric, open_request text)
language plpgsql stable security definer set search_path = public as $$
declare s subscriptions; p plans; g int;
begin
  if not can_see_client(c) then raise exception 'not allowed'; end if;
  select grace_days into g from billing_settings where id = 1;
  select * into s from subscriptions where client_id = c;
  if found then select * into p from plans where id = s.plan_id; end if;
  return query select
    s.plan_id,
    coalesce(s.price_override_cents, p.monthly_cents),
    coalesce(s.billing_interval, 'month'),
    case when s.client_id is null then 'none'
         when s.status = 'past_due' and s.past_due_since + make_interval(days => g) <= now() then 'paused'
         else s.status end,
    case when s.status = 'past_due' then s.past_due_since + make_interval(days => g) end,
    s.current_period_end,
    s.stripe_customer_id is not null,
    coalesce((select sum(t.hours) from time_entries t where t.client_id = c
               and t.worked_on >= date_trunc('month', current_date)::date), 0),
    (select r.to_plan from plan_requests r where r.client_id = c and r.status = 'new');
end $$;

-- Owner asks for a different plan. One open request at a time; a new one replaces it.
create or replace function public.request_plan_change(c uuid, plan text)
returns void language plpgsql security definer set search_path = public as $$
declare cur text;
begin
  if not can_see_client(c) then raise exception 'not allowed'; end if;
  if not exists (select 1 from plans where id = plan and active) then raise exception 'unknown plan'; end if;
  select plan_id into cur from subscriptions where client_id = c;
  if cur = plan then raise exception 'already on that plan'; end if;
  delete from plan_requests where client_id = c and status = 'new';
  insert into plan_requests (client_id, from_plan, to_plan, requested_by) values (c, cur, plan, auth.uid());
end $$;

revoke execute on function public.client_billing(uuid), public.request_plan_change(uuid, text) from public, anon;
grant execute on function public.client_billing(uuid), public.request_plan_change(uuid, text) to authenticated;
revoke execute on function public.sync_client_plan() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.billing_settings enable row level security;
alter table public.plans            enable row level security;
alter table public.subscriptions    enable row level security;
alter table public.time_entries     enable row level security;
alter table public.plan_requests    enable row level security;

create policy "read settings"      on public.billing_settings for select to authenticated using (true);
create policy "staff settings"     on public.billing_settings for update to authenticated using (is_staff()) with check (is_staff());
create policy "read plans"         on public.plans for select to authenticated using (active or is_staff());
create policy "staff plans"        on public.plans for all to authenticated using (is_staff()) with check (is_staff());
create policy "read own sub"       on public.subscriptions for select to authenticated using (can_see_client(client_id));
create policy "staff subs"         on public.subscriptions for all to authenticated using (is_staff()) with check (is_staff());
create policy "read own time"      on public.time_entries for select to authenticated using (can_see_client(client_id));
create policy "staff time"         on public.time_entries for all to authenticated using (is_staff()) with check (is_staff());
create policy "read own requests"  on public.plan_requests for select to authenticated using (can_see_client(client_id));
create policy "staff requests"     on public.plan_requests for all to authenticated using (is_staff()) with check (is_staff());

grant select, insert, update, delete on public.billing_settings, public.plans, public.subscriptions,
  public.time_entries, public.plan_requests to authenticated;
