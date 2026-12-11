-- UX pass: a "first audit done" flag per client, and a note the owner can read
-- when the team sends back their brand kit request.

-- New clients start with every check passing, so their score would read 100
-- before anyone has looked. Hide the score until staff publish the first audit.
alter table public.clients add column if not exists audit_ready boolean not null default false;
-- Existing clients have already been reviewed: keep showing their score.
update public.clients set audit_ready = true where audit_ready = false;

-- client_pending gains the team's note on the owner's last brand kit request,
-- when that request was sent back and nothing newer has been sent since.
drop function if exists public.client_pending(uuid);
create function public.client_pending(c uuid)
returns table (check_ids uuid[], brand_pending boolean, brand_fields text[], brand_returned_note text, brand_returned_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_see_client(c) then raise exception 'not allowed'; end if;
  return query
  with last_brand as (
    select d.status, d.return_note, d.decided_at from drafts d
     where d.client_id = c and d.kind = 'brand'
     order by d.created_at desc limit 1
  )
  select
    coalesce(array_agg(d.check_id) filter (where d.kind = 'fix' and d.check_id is not null), '{}'),
    bool_or(d.kind = 'brand') is true,
    coalesce((select array(select jsonb_object_keys(d2.payload)) from drafts d2
               where d2.client_id = c and d2.kind = 'brand' and d2.status = 'pending' limit 1), '{}'),
    (select case when lb.status = 'returned' and lb.decided_at > now() - interval '30 days'
                 then coalesce(nullif(lb.return_note, ''), 'Your team kept your current brand kit for now.') end from last_brand lb),
    (select case when lb.status = 'returned' and lb.decided_at > now() - interval '30 days' then lb.decided_at end from last_brand lb)
  from drafts d where d.client_id = c and d.status = 'pending';
end $$;

revoke execute on function public.client_pending(uuid) from public, anon;
grant execute on function public.client_pending(uuid) to authenticated;
