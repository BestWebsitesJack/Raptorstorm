-- What's trending: 2 or 3 items on each client's home page, linking to their Order page.
-- Safe to run more than once.

-- Your picks (1, 2, 3 show first) and a photo per item.
alter table public.catalog_items add column if not exists featured_rank int check (featured_rank between 1 and 9);
alter table public.catalog_items add column if not exists image_url text not null default '';

-- Item photos: anyone can view, only staff upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog', 'catalog', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
drop policy if exists "catalog photos staff upload" on storage.objects;
create policy "catalog photos staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog' and public.is_staff());
drop policy if exists "catalog photos staff change" on storage.objects;
create policy "catalog photos staff change" on storage.objects for update to authenticated
  using (bucket_id = 'catalog' and public.is_staff());
drop policy if exists "catalog photos staff delete" on storage.objects;
create policy "catalog photos staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'catalog' and public.is_staff());

-- Photos for the items a client can see. Clients can't read catalog_items directly.
create or replace function public.catalog_photos()
returns table (id text, image_url text)
language sql stable security definer set search_path = public as $$
  select i.id, i.image_url from catalog_items i where i.active and i.image_url <> '';
$$;

-- Up to three items for one client, best first:
--   1. reorder: something they had delivered that is due again within two weeks
--   2. picked:  your featured items, in your order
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
    select i.id, 'picked', null, 2, i.featured_rank::bigint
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
   limit 3;
end $$;

revoke execute on function public.trending(uuid), public.catalog_photos() from public, anon;
grant execute on function public.trending(uuid), public.catalog_photos() to authenticated;
