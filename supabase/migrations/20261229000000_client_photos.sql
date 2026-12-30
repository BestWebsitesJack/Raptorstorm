-- Photos and new wording clients send to the team, for their website, Google profile and social pages.
-- Safe to run more than once, including after an earlier copy of this file.

create table if not exists public.client_photos (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  batch_id     uuid not null,                        -- photos sent together
  path         text not null unique,                 -- file in the client-photos bucket
  thumb_path   text,                                 -- small copy for the grid; empty when the browser can't read the format
  goes_on      text not null default 'anywhere' check (goes_on in ('anywhere','website','google','social')),
  note         text not null default '' check (char_length(note) <= 1000),
  status       text not null default 'new' check (status in ('new','used','aside')),
  used_on      text[] not null default '{}',
  uploaded_by  uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  -- A photo's files always sit in its own client's folder.
  check (path like client_id::text || '/%'),
  check (thumb_path is null or thumb_path like client_id::text || '/%')
);
-- What's in the photo, in the client's words. Also used as its alt text.
alter table public.client_photos add column if not exists description text not null default '' check (char_length(description) <= 500);
create index if not exists client_photos_status on public.client_photos (status, created_at desc);
create index if not exists client_photos_client on public.client_photos (client_id, created_at desc);

alter table public.client_photos enable row level security;
grant select, insert, update, delete on public.client_photos to authenticated;

drop policy if exists "read own photos" on public.client_photos;
create policy "read own photos" on public.client_photos for select to authenticated using (can_see_client(client_id));
drop policy if exists "send own photos" on public.client_photos;
create policy "send own photos" on public.client_photos for insert to authenticated
  with check (can_see_client(client_id) and uploaded_by = auth.uid() and status = 'new' and used_on = '{}');
-- Owners can take a photo back until the team has used it.
drop policy if exists "remove own new photos" on public.client_photos;
create policy "remove own new photos" on public.client_photos for delete to authenticated
  using (can_see_client(client_id) and status = 'new');
drop policy if exists "staff photos" on public.client_photos;
create policy "staff photos" on public.client_photos for all to authenticated using (is_staff()) with check (is_staff());

-- Staff mark photos as used. Each client gets one line in their "What we did for you" feed.
create or replace function public.use_client_photos(ids uuid[], place text)
returns void language plpgsql security definer set search_path = public as $$
declare label text; words text;
begin
  if not is_staff() then raise exception 'staff only'; end if;
  select x.l, x.w into label, words from (values
    ('website', 'Website', 'your website'),
    ('google',  'Google',  'your Google Business Profile'),
    ('social',  'Social',  'your social pages'),
    ('print',   'Print',   'your print pieces')) x(k, l, w) where x.k = place;
  if not found then raise exception 'unknown place'; end if;

  with done as (
    update client_photos p set status = 'used', used_on = array_append(p.used_on, place)
     where p.id = any(ids) and not place = any(p.used_on)
    returning p.client_id
  )
  insert into activity (client_id, channel_label, body)
  select client_id, label,
         case when count(*) = 1 then 'Added a photo you sent to ' else 'Added ' || count(*) || ' photos you sent to ' end || words || '.'
    from done group by client_id;
end $$;
revoke execute on function public.use_client_photos(uuid[], text) from public, anon;
grant execute on function public.use_client_photos(uuid[], text) to authenticated;

-- New wording for a page, sent with photos or on its own.
create table if not exists public.client_texts (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  batch_id     uuid not null,                        -- matches the photos it was sent with, if any
  page         text not null default '' check (char_length(page) <= 200),
  body         text not null check (char_length(body) between 1 and 10000),
  status       text not null default 'new' check (status in ('new','used','aside')),
  uploaded_by  uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists client_texts_status on public.client_texts (status, created_at desc);
create index if not exists client_texts_client on public.client_texts (client_id, created_at desc);

alter table public.client_texts enable row level security;
grant select, insert, update, delete on public.client_texts to authenticated;
drop policy if exists "read own texts" on public.client_texts;
create policy "read own texts" on public.client_texts for select to authenticated using (can_see_client(client_id));
drop policy if exists "send own texts" on public.client_texts;
create policy "send own texts" on public.client_texts for insert to authenticated
  with check (can_see_client(client_id) and uploaded_by = auth.uid() and status = 'new');
drop policy if exists "remove own new texts" on public.client_texts;
create policy "remove own new texts" on public.client_texts for delete to authenticated
  using (can_see_client(client_id) and status = 'new');
drop policy if exists "staff texts" on public.client_texts;
create policy "staff texts" on public.client_texts for all to authenticated using (is_staff()) with check (is_staff());

-- Staff mark wording as live, and the client gets one line in their feed.
create or replace function public.finish_client_text(t uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r client_texts;
begin
  if not is_staff() then raise exception 'staff only'; end if;
  update client_texts set status = 'used' where id = t and status <> 'used' returning * into r;
  if not found then raise exception 'That wording was already marked done.'; end if;
  insert into activity (client_id, channel_label, body)
  values (r.client_id, 'Website', 'Updated your website with the wording you sent' || case when r.page <> '' then ' (' || r.page || ')' else '' end || '.');
end $$;
revoke execute on function public.finish_client_text(uuid) from public, anon;
grant execute on function public.finish_client_text(uuid) to authenticated;

-- Photo files are private: only that client and the team can open them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-photos', 'client-photos', false, 26214400, array['image/png','image/jpeg','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;

drop policy if exists "client photos upload" on storage.objects;
create policy "client photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'client-photos' and (public.is_staff() or (storage.foldername(name))[1] = public.my_client_id()::text));
drop policy if exists "client photos read" on storage.objects;
create policy "client photos read" on storage.objects for select to authenticated
  using (bucket_id = 'client-photos' and (public.is_staff() or (storage.foldername(name))[1] = public.my_client_id()::text));
-- The app removes the list entry first, so a file still on the list can't be deleted by its owner.
drop policy if exists "client photos delete" on storage.objects;
create policy "client photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'client-photos' and (public.is_staff() or (
    (storage.foldername(name))[1] = public.my_client_id()::text
    and not exists (select 1 from public.client_photos p where p.path = name or p.thumb_path = name))));
