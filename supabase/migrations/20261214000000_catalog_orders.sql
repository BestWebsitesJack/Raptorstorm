-- Phase 2: add-ons, the print and signage catalog, and orders.
-- Clients see names, descriptions and their prices. Costs and vendors live in
-- staff-only tables, so a vendor name can never reach a client.
-- Safe to run more than once: anything already in place is kept.

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
create table if not exists public.catalog_items (
  id              text primary key check (id ~ '^[a-z0-9-]+$'),
  kind            text not null check (kind in ('addon','product')),   -- addon = our service, product = printed or made goods
  category        text not null,
  name            text not null,
  description     text not null default '',
  unit            text not null default 'each',      -- what one quantity means: "box of 500", "hour"
  price_cents     int  check (price_cents >= 0),     -- one-time price per unit (or the low end of a range)
  price_max_cents int  check (price_max_cents >= 0), -- set for "from $X to $Y" items: the final price is quoted
  monthly_cents   int  check (monthly_cents >= 0),   -- recurring add-ons such as widgets
  setup_cents     int  check (setup_cents >= 0),     -- one-time setup on top
  min_qty         int  not null default 1 check (min_qty >= 1),
  reorder_months  int  check (reorder_months between 1 and 36),
  quote_only      boolean not null default false,
  rush_allowed    boolean not null default false,
  sort            int  not null default 0,
  active          boolean not null default true,
  updated_at      timestamptz not null default now()
);

-- Staff only: what it costs us and where it comes from.
create table if not exists public.catalog_costs (
  item_id     text primary key references public.catalog_items(id) on delete cascade,
  cost_cents  int check (cost_cents >= 0),
  markup_pct  numeric(6,2) not null default 25 check (markup_pct >= 0),
  vendor      text not null default '',
  vendor_sku  text not null default '',
  notes       text not null default '',
  updated_at  timestamptz not null default now()
);

-- A different price on a plan (widgets, video discount). Any field left null falls back to the item.
create table if not exists public.catalog_plan_prices (
  item_id        text not null references public.catalog_items(id) on delete cascade,
  plan_id        text not null references public.plans(id) on delete cascade,
  price_cents    int check (price_cents >= 0),
  price_max_cents int check (price_max_cents >= 0),
  monthly_cents  int check (monthly_cents >= 0),
  setup_cents    int check (setup_cents >= 0),
  note           text not null default '',
  primary key (item_id, plan_id)
);

-- One client's own price. Wins over plan and list prices.
create table if not exists public.client_prices (
  client_id      uuid not null references public.clients(id) on delete cascade,
  item_id        text not null references public.catalog_items(id) on delete cascade,
  price_cents    int check (price_cents >= 0),
  monthly_cents  int check (monthly_cents >= 0),
  setup_cents    int check (setup_cents >= 0),
  primary key (client_id, item_id)
);

insert into public.catalog_items (id, kind, category, name, description, unit, price_cents, price_max_cents, monthly_cents, setup_cents, min_qty, reorder_months, quote_only, rush_allowed, sort) values
  ('extra-hours', 'addon', 'Website and content add-ons', 'Extra hours', 'More website edits or updates than your plan includes this month.', 'hour', 10000, null, null, null, 1, null, false, true, 1),
  ('widget', 'addon', 'Website and content add-ons', 'Premium widget', 'Reviews feed, booking button, social feed, chat and more, added to your site.', 'widget', null, null, 2000, 5000, 1, null, false, false, 2),
  ('hero-video', 'addon', 'Website and content add-ons', 'Website hero video', 'A short looping video for the top of your homepage.', 'video', 25000, 50000, null, null, 1, null, false, true, 3),
  ('reel', 'addon', 'Website and content add-ons', 'Social reel', 'One short vertical video for Instagram, Facebook or TikTok.', 'reel', 15000, null, null, null, 1, null, false, true, 4),
  ('reels-monthly', 'addon', 'Website and content add-ons', 'Reels, 4 a month', 'Four short social videos every month.', 'month', null, null, 45000, null, 1, null, false, false, 5),
  ('animated-logo', 'addon', 'Website and content add-ons', 'Animated logo', 'Your logo brought to life for videos and your website.', 'logo', 15000, 25000, null, null, 1, null, false, true, 6),
  ('explainer', 'addon', 'Website and content add-ons', 'Explainer video', 'A 30 to 90 second video that explains what you do.', 'video', 30000, 60000, null, null, 1, null, false, true, 7),
  ('seasonal-promo', 'addon', 'Website and content add-ons', 'Seasonal promo', 'A promotion for your website, Google and social, designed and posted.', 'promo', 20000, null, null, null, 1, null, false, true, 8),
  ('photo-cleanup', 'addon', 'Website and content add-ons', 'Photo cleanup', 'Color, cropping and touch-ups for a batch of photos.', 'batch', 5000, 15000, null, null, 1, null, false, true, 9),
  ('logo-design', 'addon', 'Website and content add-ons', 'Logo design', 'A new logo, or a refresh of the one you have.', 'logo', 30000, 75000, null, null, 1, null, false, true, 10),
  ('print-design', 'addon', 'Website and content add-ons', 'Print design', 'Design for a flyer, card, sign or other printed piece. Printing is ordered separately.', 'design', 10000, 25000, null, null, 1, null, false, true, 11),
  ('mailbox', 'addon', 'Website and content add-ons', 'Email mailbox setup', 'A new business email address, set up and connected.', 'mailbox', 2500, null, null, null, 1, null, false, true, 12),
  ('new-site', 'addon', 'Website and content add-ons', 'New website', 'A new or rebuilt website. We will send you a quote.', 'site', null, null, null, null, 1, null, true, false, 13),
  ('business-cards', 'product', 'Print essentials', 'Business cards', '', 'box of 500', 3100, null, null, null, 1, 3, false, false, 100),
  ('letterhead', 'product', 'Print essentials', 'Letterhead', '', 'pack of 250', 7500, null, null, null, 1, 6, false, false, 101),
  ('envelopes', 'product', 'Print essentials', 'Envelopes', '', 'pack of 250', 8800, null, null, null, 1, 6, false, false, 102),
  ('notepads', 'product', 'Print essentials', 'Notepads', '', 'set of 25', 11200, null, null, null, 1, 6, false, false, 103),
  ('appointment-cards', 'product', 'Print essentials', 'Appointment or referral cards', '', 'box of 500', 3100, null, null, null, 1, 3, false, false, 104),
  ('rack-cards', 'product', 'Print essentials', 'Rack cards', '', 'pack of 250', 6200, null, null, null, 1, 6, false, false, 105),
  ('flyers', 'product', 'Print essentials', 'Flyers', '', 'pack of 250', 5000, null, null, null, 1, 6, false, false, 106),
  ('brochures', 'product', 'Print essentials', 'Tri-fold brochures', '', 'pack of 250', 15000, null, null, null, 1, 6, false, false, 107),
  ('door-hangers', 'product', 'Print essentials', 'Door hangers', '', 'pack of 500', 13800, null, null, null, 1, 4, false, false, 108),
  ('postcards', 'product', 'Print essentials', 'Direct mail postcards', '', 'pack of 500', 11200, null, null, null, 1, 3, false, false, 109),
  ('yard-signs', 'product', 'Signage', 'Yard signs with stakes', '', 'set of 10', 15000, null, null, null, 1, 12, false, false, 110),
  ('job-site-sign', 'product', 'Signage', 'Job-site sign', '', 'sign', 7500, null, null, null, 1, 12, false, false, 111),
  ('a-frame', 'product', 'Signage', 'A-frame sidewalk sign', '', 'sign', 18800, null, null, null, 1, 12, false, false, 112),
  ('vinyl-banner', 'product', 'Signage', 'Vinyl banner, 3 by 6 feet', '', 'banner', 7500, null, null, null, 1, 12, false, false, 113),
  ('window-lettering', 'product', 'Signage', 'Window decals and storefront lettering', '', 'job', null, null, null, null, 1, null, true, false, 114),
  ('lobby-sign', 'product', 'Signage', 'Lobby or wall sign', '', 'sign', null, null, null, null, 1, null, true, false, 115),
  ('trade-show-banner', 'product', 'Signage', 'Trade show banner', '', 'banner', 18800, null, null, null, 1, 12, false, false, 116),
  ('table-throw', 'product', 'Signage', 'Table throw', '', 'throw', 15000, null, null, null, 1, 12, false, false, 117),
  ('vehicle-magnets', 'product', 'Vehicle and field', 'Vehicle door magnets', '', 'pair', 7500, null, null, null, 1, 12, false, false, 118),
  ('truck-wrap', 'product', 'Vehicle and field', 'Truck or van wrap', '', 'vehicle', null, null, null, null, 1, null, true, false, 119),
  ('polos', 'product', 'Vehicle and field', 'Branded polos', '', 'shirt', 3100, null, null, null, 6, 12, false, false, 120),
  ('hats', 'product', 'Vehicle and field', 'Branded hats', '', 'hat', 2200, null, null, null, 12, 12, false, false, 121),
  ('safety-vests', 'product', 'Vehicle and field', 'Safety vests', '', 'vest', 1900, null, null, null, 6, 12, false, false, 122),
  ('equipment-decals', 'product', 'Vehicle and field', 'Tool and equipment decals', '', 'pack of 25', 3800, null, null, null, 1, 12, false, false, 123),
  ('pens', 'product', 'Promotional goods', 'Pens', '', 'box of 250', 12500, null, null, null, 1, 6, false, false, 124),
  ('mugs', 'product', 'Promotional goods', 'Mugs', '', 'box of 36', 18800, null, null, null, 1, 12, false, false, 125),
  ('tumblers', 'product', 'Promotional goods', 'Tumblers', '', 'box of 24', 25000, null, null, null, 1, 12, false, false, 126),
  ('tote-bags', 'product', 'Promotional goods', 'Tote bags', '', 'pack of 50', 18800, null, null, null, 1, 12, false, false, 127),
  ('magnets', 'product', 'Promotional goods', 'Magnets', '', 'pack of 250', 8800, null, null, null, 1, 6, false, false, 128),
  ('stickers', 'product', 'Promotional goods', 'Stickers', '', 'pack of 250', 7500, null, null, null, 1, 6, false, false, 129),
  ('water-bottles', 'product', 'Promotional goods', 'Water bottles', '', 'box of 24', 22500, null, null, null, 1, 12, false, false, 130),
  ('gift-boxes', 'product', 'Promotional goods', 'Client gift boxes', '', 'box', null, null, null, null, 1, null, true, false, 131),
  ('shopping-bags', 'product', 'Packaging and in-store', 'Branded bags', '', 'pack of 250', 18800, null, null, null, 1, 6, false, false, 132),
  ('boxes-tissue', 'product', 'Packaging and in-store', 'Branded boxes and tissue', '', 'order', null, null, null, null, 1, null, true, false, 133),
  ('thank-you-cards', 'product', 'Packaging and in-store', 'Thank-you cards and inserts', '', 'pack of 250', 6200, null, null, null, 1, 6, false, false, 134),
  ('menus', 'product', 'Packaging and in-store', 'Menus, price lists or service sheets', '', 'pack of 100', 10000, null, null, null, 1, 6, false, false, 135),
  ('name-badges', 'product', 'Packaging and in-store', 'Name badges', '', 'badge', 1500, null, null, null, 1, 12, false, false, 136),
  ('lanyards', 'product', 'Packaging and in-store', 'Lanyards', '', 'pack of 50', 12500, null, null, null, 1, 12, false, false, 137)
on conflict do nothing;

-- Starting costs are rough estimates: check each one against your supplier and edit it in Catalog.
insert into public.catalog_costs (item_id, cost_cents, markup_pct) values
  ('business-cards', 2500, 25),
  ('letterhead', 6000, 25),
  ('envelopes', 7000, 25),
  ('notepads', 9000, 25),
  ('appointment-cards', 2500, 25),
  ('rack-cards', 5000, 25),
  ('flyers', 4000, 25),
  ('brochures', 12000, 25),
  ('door-hangers', 11000, 25),
  ('postcards', 9000, 25),
  ('yard-signs', 12000, 25),
  ('job-site-sign', 6000, 25),
  ('a-frame', 15000, 25),
  ('vinyl-banner', 6000, 25),
  ('window-lettering', null, 25),
  ('lobby-sign', null, 25),
  ('trade-show-banner', 15000, 25),
  ('table-throw', 12000, 25),
  ('vehicle-magnets', 6000, 25),
  ('truck-wrap', null, 25),
  ('polos', 2500, 25),
  ('hats', 1800, 25),
  ('safety-vests', 1500, 25),
  ('equipment-decals', 3000, 25),
  ('pens', 10000, 25),
  ('mugs', 15000, 25),
  ('tumblers', 20000, 25),
  ('tote-bags', 15000, 25),
  ('magnets', 7000, 25),
  ('stickers', 6000, 25),
  ('water-bottles', 18000, 25),
  ('gift-boxes', null, 25),
  ('shopping-bags', 15000, 25),
  ('boxes-tissue', null, 25),
  ('thank-you-cards', 5000, 25),
  ('menus', 8000, 25),
  ('name-badges', 1200, 25),
  ('lanyards', 10000, 25)
on conflict do nothing;

-- Widgets: Pro pays $15 a month for each widget beyond the 2 included; Full Service includes up to 4.
-- Video: Pro and Full Service get 10% off.
insert into public.catalog_plan_prices (item_id, plan_id, price_cents, price_max_cents, monthly_cents, setup_cents, note) values
  ('widget', 'pro',  null, null, 1500, 0, 'Beyond the 2 included with Pro'),
  ('widget', 'full', null, null, 1500, 0, 'Beyond the 4 included with Full Service'),
  ('hero-video', 'pro',  22500, 45000, null, null, '10% off video on Pro'),
  ('hero-video', 'full', 22500, 45000, null, null, '10% off video'),
  ('explainer',  'pro',  27000, 54000, null, null, '10% off video on Pro'),
  ('explainer',  'full', 27000, 54000, null, null, '10% off video'),
  ('reel',       'pro',  13500, null, null, null, '10% off video on Pro'),
  ('reel',       'full', 13500, null, null, null, '10% off video')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id               uuid primary key default gen_random_uuid(),
  number           bigint generated always as identity,
  client_id        uuid not null references public.clients(id) on delete cascade,
  item_id          text references public.catalog_items(id) on delete set null,
  item_name        text not null,                 -- kept as ordered, even if the catalog changes
  unit             text not null default '',
  qty              int  not null check (qty >= 1),
  rush             boolean not null default false,
  unit_cents       int  check (unit_cents >= 0),  -- null until quoted
  setup_cents      int  not null default 0 check (setup_cents >= 0),
  monthly_cents    int  check (monthly_cents >= 0),
  estimate_low_cents  int,
  estimate_high_cents int,
  subtotal_cents   int  check (subtotal_cents >= 0),
  tax_rate         numeric(6,4) not null,
  tax_cents        int  check (tax_cents >= 0),
  total_cents      int  check (total_cents >= 0),
  client_notes     text not null default '',
  status           text not null default 'requested'
                     check (status in ('quote_requested','quoted','requested','in_progress','ordered','shipped','delivered','canceled')),
  invoice_status   text not null default 'not_invoiced' check (invoice_status in ('not_invoiced','invoiced','paid')),
  paid_via         text not null default '' check (paid_via in ('','stripe','venmo','paypal','check','cash','other')),
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists orders_client_created_idx on public.orders (client_id, created_at desc);
create index if not exists orders_status_idx on public.orders (status);

-- Staff only: what the order cost us and the supplier's details.
create table if not exists public.order_costs (
  order_id        uuid primary key references public.orders(id) on delete cascade,
  cost_cents      int check (cost_cents >= 0),
  shipping_cents  int check (shipping_cents >= 0),
  vendor          text not null default '',
  vendor_ref      text not null default '',
  notes           text not null default '',
  updated_at      timestamptz not null default now()
);

create or replace trigger touch_catalog before update on public.catalog_items for each row execute function public.touch_updated_at();
create or replace trigger touch_ccosts  before update on public.catalog_costs for each row execute function public.touch_updated_at();
create or replace trigger touch_orders  before update on public.orders for each row execute function public.touch_updated_at();
create or replace trigger touch_ocosts  before update on public.order_costs for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Prices a client sees: their own price, else their plan's, else the list price.
-- ---------------------------------------------------------------------------
create or replace function public.client_catalog(c uuid)
returns table (id text, kind text, category text, name text, description text, unit text,
               price_cents int, price_max_cents int, monthly_cents int, setup_cents int,
               min_qty int, reorder_months int, quote_only boolean, rush_allowed boolean, sort int, price_note text)
language plpgsql stable security definer set search_path = public as $$
declare pl text;
begin
  if not can_see_client(c) then raise exception 'not allowed'; end if;
  select s.plan_id into pl from subscriptions s where s.client_id = c;
  return query
  select i.id, i.kind, i.category, i.name, i.description, i.unit,
         coalesce(cp.price_cents, pp.price_cents, i.price_cents),
         case when cp.price_cents is not null then null else coalesce(pp.price_max_cents, i.price_max_cents) end,
         coalesce(cp.monthly_cents, pp.monthly_cents, i.monthly_cents),
         coalesce(cp.setup_cents, pp.setup_cents, i.setup_cents),
         i.min_qty, i.reorder_months, i.quote_only, i.rush_allowed, i.sort,
         case when cp.item_id is not null then 'Your price' else coalesce(nullif(pp.note, ''), '') end
  from catalog_items i
  left join catalog_plan_prices pp on pp.item_id = i.id and pp.plan_id = pl
  left join client_prices cp on cp.item_id = i.id and cp.client_id = c
  where i.active
  order by i.sort;
end $$;

-- An owner (or staff for them) places an order. Prices are worked out here, not in the browser.
create or replace function public.place_order(c uuid, item text, quantity int, want_rush boolean default false, notes text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  it record; rate numeric; unit_p int; sub int; tax int; quoted boolean; o uuid;
begin
  if not can_see_client(c) then raise exception 'not allowed'; end if;
  select * into it from client_catalog(c) x where x.id = item;
  if not found then raise exception 'That item is not available.'; end if;
  if quantity is null or quantity < it.min_qty then raise exception 'The minimum for % is %.', it.name, it.min_qty; end if;
  if quantity > 10000 then raise exception 'For orders that large, ask your team for a quote.'; end if;
  if want_rush and not it.rush_allowed then raise exception 'Rush is not available for %.', it.name; end if;
  select sales_tax_rate into rate from billing_settings where id = 1;

  quoted := it.quote_only or it.price_max_cents is not null or (it.price_cents is null and it.monthly_cents is null);
  unit_p := case when quoted then null
                 when it.price_cents is null then 0
                 when want_rush then round(it.price_cents * 1.5)::int
                 else it.price_cents end;
  sub := case when quoted then null else unit_p * quantity + coalesce(it.setup_cents, 0) end;
  tax := case when quoted then null else round(sub * rate)::int end;

  insert into orders (client_id, item_id, item_name, unit, qty, rush, unit_cents, setup_cents, monthly_cents,
                      estimate_low_cents, estimate_high_cents, subtotal_cents, tax_rate, tax_cents, total_cents,
                      client_notes, status, created_by)
  values (c, it.id, it.name, it.unit, quantity, coalesce(want_rush, false), unit_p, coalesce(it.setup_cents, 0), it.monthly_cents,
          case when quoted then it.price_cents * quantity end,
          case when quoted then it.price_max_cents * quantity end,
          sub, rate, tax, sub + tax, left(coalesce(notes, ''), 2000),
          case when quoted then 'quote_requested' else 'requested' end, auth.uid())
  returning id into o;
  return o;
end $$;

-- Staff set the final price on a quote. Tax is added here.
create or replace function public.set_quote(o uuid, unit_price int, setup int default 0)
returns void language plpgsql security definer set search_path = public as $$
declare r orders; sub int;
begin
  if not is_staff() then raise exception 'staff only'; end if;
  if unit_price is null or unit_price < 0 or coalesce(setup, 0) < 0 then raise exception 'Enter a price of 0 or more.'; end if;
  select * into r from orders where id = o for update;
  if not found then raise exception 'order not found'; end if;
  if r.status not in ('quote_requested','quoted') then raise exception 'This order is past the quote stage.'; end if;
  sub := unit_price * r.qty + coalesce(setup, 0);
  update orders set unit_cents = unit_price, setup_cents = coalesce(setup, 0), subtotal_cents = sub,
         tax_cents = round(sub * r.tax_rate)::int, total_cents = sub + round(sub * r.tax_rate)::int, status = 'quoted'
   where id = o;
end $$;

-- The owner accepts or declines a quote, or cancels an order nobody has started.
create or replace function public.client_order_action(o uuid, action text)
returns void language plpgsql security definer set search_path = public as $$
declare r orders;
begin
  select * into r from orders where id = o for update;
  if not found or not can_see_client(r.client_id) then raise exception 'not allowed'; end if;
  if action = 'accept' and r.status = 'quoted' then update orders set status = 'requested' where id = o;
  elsif action = 'cancel' and r.status in ('quote_requested','quoted','requested') then update orders set status = 'canceled' where id = o;
  else raise exception 'That can''t be done to this order now.';
  end if;
end $$;

revoke execute on function public.client_catalog(uuid), public.place_order(uuid, text, int, boolean, text),
  public.set_quote(uuid, int, int), public.client_order_action(uuid, text) from public, anon;
grant execute on function public.client_catalog(uuid), public.place_order(uuid, text, int, boolean, text),
  public.set_quote(uuid, int, int), public.client_order_action(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.catalog_items       enable row level security;
alter table public.catalog_costs       enable row level security;
alter table public.catalog_plan_prices enable row level security;
alter table public.client_prices       enable row level security;
alter table public.orders              enable row level security;
alter table public.order_costs         enable row level security;

-- Clients read the catalog only through client_catalog(); staff manage everything.
drop policy if exists "staff catalog" on public.catalog_items;
create policy "staff catalog"     on public.catalog_items       for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists "staff costs" on public.catalog_costs;
create policy "staff costs"       on public.catalog_costs       for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists "staff plan prices" on public.catalog_plan_prices;
create policy "staff plan prices" on public.catalog_plan_prices for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists "staff client prices" on public.client_prices;
create policy "staff client prices" on public.client_prices     for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists "read own orders" on public.orders;
create policy "read own orders"   on public.orders              for select to authenticated using (can_see_client(client_id));
drop policy if exists "staff orders" on public.orders;
create policy "staff orders"      on public.orders              for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists "staff order costs" on public.order_costs;
create policy "staff order costs" on public.order_costs         for all to authenticated using (is_staff()) with check (is_staff());

grant select, insert, update, delete on public.catalog_items, public.catalog_costs, public.catalog_plan_prices,
  public.client_prices, public.orders, public.order_costs to authenticated;

-- ---------------------------------------------------------------------------
-- Never let a supplier name reach a client: block it in anything clients read.
-- ---------------------------------------------------------------------------
create or replace function public.no_vendor_names()
returns trigger language plpgsql security definer set search_path = public as $$
declare txt text; v text;
begin
  txt := lower(coalesce(new.name, '') || ' ' || coalesce(new.description, '') || ' ' || coalesce(new.unit, '') || ' ' || coalesce(new.category, ''));
  for v in select unnest(array['vistaprint','elfsight','runway']) union select lower(trim(vendor)) from catalog_costs where length(trim(vendor)) > 1 loop
    if position(v in txt) > 0 then
      raise exception 'Clients can see the name and description. Take out "%" first.', v;
    end if;
  end loop;
  return new;
end $$;
create or replace trigger catalog_no_vendor before insert or update on public.catalog_items for each row execute function public.no_vendor_names();
