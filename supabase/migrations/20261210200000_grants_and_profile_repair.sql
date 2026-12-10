-- Make sure signed-in users can reach the tables (row-level security still decides
-- which rows), and let an account that signed up before the schema existed repair
-- its own missing profile.

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Keep the narrower rules from the first migration.
revoke update on public.profiles from authenticated;
grant update (client_id, full_name) on public.profiles to authenticated;
revoke execute on function public.snapshot_audit_scores(date) from public, anon, authenticated;

-- Profiles for anyone who signed up before the trigger existed.
insert into public.profiles (id, email, full_name, client_id)
select u.id, lower(u.email), coalesce(u.raw_user_meta_data->>'full_name', ''),
       (select client_id from public.client_invites i where i.email = lower(u.email))
from auth.users u
on conflict (id) do nothing;

-- Called by the app when a signed-in user has no profile yet.
create or replace function public.ensure_profile() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into profiles (id, email, full_name, client_id)
  select u.id, lower(u.email), coalesce(u.raw_user_meta_data->>'full_name', ''),
         (select client_id from client_invites i where i.email = lower(u.email))
  from auth.users u where u.id = auth.uid()
  on conflict (id) do nothing;
end $$;
revoke execute on function public.ensure_profile() from public, anon;
grant execute on function public.ensure_profile() to authenticated;
