-- Each client's own look: pictures of their real website, shown on their home page.
-- Safe to run more than once.

alter table public.clients add column if not exists site_shot_url text not null default '';
alter table public.clients add column if not exists site_shot_mobile_url text not null default '';
alter table public.clients add column if not exists site_shot_at timestamptz;

-- Website pictures: anyone can view (they're public websites), only staff add or remove.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sites', 'sites', true, 3145728, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
drop policy if exists "site pictures staff upload" on storage.objects;
create policy "site pictures staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'sites' and public.is_staff());
-- Removing a file needs to be able to see it first, so staff get both.
drop policy if exists "site pictures staff read" on storage.objects;
create policy "site pictures staff read" on storage.objects for select to authenticated
  using (bucket_id = 'sites' and public.is_staff());
drop policy if exists "site pictures staff delete" on storage.objects;
create policy "site pictures staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'sites' and public.is_staff());
