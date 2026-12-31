-- What's trending: five items instead of three, and a "New idea" label for concepts clients haven't tried yet.
-- Adds sales decks, one-pagers and a loyalty program to the catalog. Safe to run more than once.

alter table public.catalog_items add column if not exists is_new boolean not null default false;

-- The first run adds the items and sets the starting picks. After that, picks are yours to change in the Catalog.
do $$
begin
  if exists (select 1 from public.catalog_items where id = 'loyalty-program') then return; end if;
  insert into public.catalog_items (id, kind, category, name, description, unit, quote_only, rush_allowed, sort, is_new) values
    ('sales-deck', 'addon', 'Website and content add-ons', 'Sales deck', 'A polished presentation to show customers what you do.', 'deck', true, true, 12, false),
    ('one-pager', 'addon', 'Website and content add-ons', 'One-pager', 'Your business on a single page, to email or hand out.', 'page', true, true, 13, false),
    ('loyalty-program', 'addon', 'Website and content add-ons', 'Loyalty program', 'Reward repeat customers and give them a reason to come back.', 'program', true, false, 14, true)
  on conflict (id) do nothing;
  update public.catalog_items set featured_rank = null where featured_rank is not null;
  update public.catalog_items i set featured_rank = p.rank
    from (values ('business-cards', 1), ('yard-signs', 2), ('sales-deck', 3), ('one-pager', 4), ('loyalty-program', 5)) as p(id, rank)
   where i.id = p.id;
end $$;

-- Up to five items for one client, best first:
--   1. reorder: something they had delivered that is due again within two weeks
--   2. picked:  your featured items, in your order ("new" when marked as a new idea)
--   3. popular: what's been ordered most in the last 60 days, by anyone (never says by whom)
-- Anything they already have on order is left out.
create or replace function public.trending(c uuid)
returns table (id text, reason text, qty int, image_url text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_see_client(c) then raise exception 'not allowed'; end if;
  return query
  with open_items as (
    select o.item_id from orders o
     where o.client_id = c and o.status in ('quote_requested','quoted','requested','in_progress','ordered','shipped')
  ),
  last_delivered as (
    select distinct on (o.item_id) o.item_id, o.qty, o.created_at
      from orders o where o.client_id = c and o.status = 'delivered' and o.item_id is not null
     order by o.item_id, o.created_at desc
  ),
  candidates as (
    select i.id, 'reorder'::text as reason, d.qty, 1 as tier, 0::bigint as score
      from last_delivered d join catalog_items i on i.id = d.item_id
     where i.reorder_months is not null
       and d.created_at + make_interval(months => i.reorder_months) - interval '14 days' <= now()
    union all
    select i.id, case when i.is_new then 'new' else 'picked' end, null, 2, i.featured_rank::bigint
      from catalog_items i where i.featured_rank is not null
    union all
    select o.item_id, 'popular', null, 3, -count(*)
      from orders o
     where o.created_at > now() - interval '60 days' and o.status <> 'canceled' and o.item_id is not null
     group by o.item_id
  ),
  best as (
    select distinct on (k.id) k.id, k.reason, k.qty, k.tier, k.score
      from candidates k join catalog_items i on i.id = k.id
     where i.active and k.id not in (select item_id from open_items where item_id is not null)
     order by k.id, k.tier, k.score
  )
  select b.id, b.reason, b.qty, i.image_url
    from best b join catalog_items i on i.id = b.id
   order by b.tier, b.score, i.sort
   limit 5;
end $$;
