-- Phase 3: money in, money out, sales tax and an income tax estimate.
-- Everything here is staff only. Cash basis: income counts on the day it is paid.
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Payments for plans (from Stripe automatically) and any other income you record
-- (a plan paid by Venmo or check, a one-off job outside the catalog).
-- Catalog orders are counted from the orders table once marked paid, so they are not repeated here.
-- ---------------------------------------------------------------------------
create table if not exists public.payments (
  id                uuid primary key default gen_random_uuid(),
  client_id         uuid references public.clients(id) on delete set null,
  paid_on           date not null default current_date,
  kind              text not null default 'plan' check (kind in ('plan','other')),
  method            text not null default 'stripe' check (method in ('stripe','venmo','paypal','check','cash','other')),
  amount_cents      int  not null check (amount_cents >= 0),   -- before sales tax
  tax_cents         int  not null default 0 check (tax_cents >= 0),
  fee_cents         int  not null default 0 check (fee_cents >= 0), -- card or processing fees, if you want them in the numbers
  description       text not null default '',
  stripe_invoice_id text unique,
  created_at        timestamptz not null default now()
);
create index if not exists payments_paid_on_idx on public.payments (paid_on);

-- What the business spends: software, contractors, supplies, ads and the rest.
create table if not exists public.expenses (
  id           uuid primary key default gen_random_uuid(),
  spent_on     date not null default current_date,
  category     text not null default 'Other',
  description  text not null default '',
  amount_cents int  not null check (amount_cents >= 0),
  client_id    uuid references public.clients(id) on delete set null,  -- optional: a cost for one client
  created_at   timestamptz not null default now()
);
create index if not exists expenses_spent_on_idx on public.expenses (spent_on);

-- Sales tax sent to Ohio and income tax estimates paid.
create table if not exists public.tax_payments (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('sales','federal','ohio','city')),
  period       text not null default '',          -- "2026-11" or "2026 Q4"
  paid_on      date not null default current_date,
  amount_cents int  not null check (amount_cents >= 0),
  notes        text not null default '',
  created_at   timestamptz not null default now()
);

-- Your tax situation for the estimate. Editable on the Finance page.
create table if not exists public.tax_settings (
  id                    int primary key default 1 check (id = 1),
  filing_status         text not null default 'single' check (filing_status in ('single','joint')),
  other_income_cents    int  not null default 0 check (other_income_cents >= 0),
  ss_wage_base_cents    int  not null default 18450000,
  qbi_pct               numeric(5,2) not null default 20,
  ohio_biz_exempt_cents int  not null default 25000000,
  ohio_biz_rate         numeric(6,4) not null default 0.0300,
  city_rate             numeric(6,4) not null default 0.0180,
  updated_at            timestamptz not null default now()
);
insert into public.tax_settings (id) values (1) on conflict do nothing;
create or replace trigger touch_tset before update on public.tax_settings for each row execute function public.touch_updated_at();

-- Orders: the day an order was paid, so it lands in the right month.
alter table public.orders add column if not exists paid_on date;
update public.orders set paid_on = updated_at::date where invoice_status = 'paid' and paid_on is null;

create or replace function public.order_paid_on()
returns trigger language plpgsql as $$
begin
  if new.invoice_status = 'paid' and new.paid_on is null then new.paid_on := current_date; end if;
  if new.invoice_status <> 'paid' then new.paid_on := null; end if;
  return new;
end $$;
create or replace trigger orders_paid_on before insert or update on public.orders for each row execute function public.order_paid_on();

-- ---------------------------------------------------------------------------
-- One ledger of every dollar in and out, for the dashboard and for your own SQL.
-- amount is before sales tax; money out is negative.
-- ---------------------------------------------------------------------------
create or replace view public.finance_ledger with (security_invoker = true) as
  select p.paid_on as day, case when p.kind = 'plan' then 'plan' else 'other' end as kind, p.client_id,
         coalesce(nullif(p.description, ''), case when p.kind = 'plan' then 'Plan payment' else 'Other income' end) as label,
         p.amount_cents as amount_cents, p.tax_cents, p.method, p.id as ref
    from public.payments p
  union all
  select p.paid_on, 'fee', p.client_id, 'Payment processing fee', -p.fee_cents, 0, p.method, p.id
    from public.payments p where p.fee_cents > 0
  union all
  select o.paid_on, 'order', o.client_id, 'Order ' || o.number || ': ' || o.item_name, o.subtotal_cents, coalesce(o.tax_cents, 0), o.paid_via, o.id
    from public.orders o where o.invoice_status = 'paid' and o.paid_on is not null and o.status <> 'canceled' and public.is_staff()
  union all
  select coalesce(o.paid_on, o.created_at::date), 'order_cost', o.client_id, 'Cost of order ' || o.number, -(coalesce(c.cost_cents, 0) + coalesce(c.shipping_cents, 0)), 0, '', o.id
    from public.orders o join public.order_costs c on c.order_id = o.id
   where o.status <> 'canceled' and coalesce(c.cost_cents, 0) + coalesce(c.shipping_cents, 0) > 0
  union all
  select e.spent_on, 'expense', e.client_id, e.category || coalesce(': ' || nullif(e.description, ''), ''), -e.amount_cents, 0, '', e.id
    from public.expenses e;

-- ---------------------------------------------------------------------------
-- Row level security: staff only.
-- ---------------------------------------------------------------------------
alter table public.payments     enable row level security;
alter table public.expenses     enable row level security;
alter table public.tax_payments enable row level security;
alter table public.tax_settings enable row level security;
drop policy if exists "staff payments" on public.payments;
create policy "staff payments"     on public.payments     for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists "staff expenses" on public.expenses;
create policy "staff expenses"     on public.expenses     for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists "staff tax payments" on public.tax_payments;
create policy "staff tax payments" on public.tax_payments for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists "staff tax settings" on public.tax_settings;
create policy "staff tax settings" on public.tax_settings for all to authenticated using (is_staff()) with check (is_staff());
grant select, insert, update, delete on public.payments, public.expenses, public.tax_payments to authenticated;
grant select, update on public.tax_settings to authenticated;
grant select on public.finance_ledger to authenticated;
revoke all on public.finance_ledger from anon;
