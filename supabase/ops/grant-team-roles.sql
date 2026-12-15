-- NOT a migration. Run by hand in the Supabase SQL editor (it runs as postgres, which bypasses RLS), after
-- migrations/20261215000010_team_roles.sql is applied. Replace the placeholders in your copy before running;
-- never commit real addresses or names to this repository.
--
-- `admin` can only be set here: the app has no function that writes it. `developer` can also be granted later from
-- the app by an admin (public.grant_developer). Every person must have signed in once so their account exists.
-- Safe to run again: it only changes the rows of the addresses listed.

begin;

-- The founder.
insert into public.staff_roles (user_id, role, granted_by)
select u.id, 'admin', null from auth.users u where lower(u.email) = lower('<ADMIN_EMAIL>')
on conflict (user_id) do update set role = 'admin', granted_at = now();

-- The team. Add or remove lines as needed.
insert into public.staff_roles (user_id, role, granted_by)
select u.id, 'developer', (select a.id from auth.users a where lower(a.email) = lower('<ADMIN_EMAIL>'))
  from auth.users u
 where lower(u.email) in (lower('<DEV_EMAIL_1>'), lower('<DEV_EMAIL_2>'))
on conflict (user_id) do update set granted_by = excluded.granted_by, granted_at = now()
 where public.staff_roles.role = 'developer';  -- never demotes an admin

-- Check: every address above should appear once. A missing one has not signed in yet (no auth.users row).
select u.email, s.role, s.granted_at
  from public.staff_roles s join auth.users u on u.id = s.user_id
 order by s.role, u.email;

commit;

-- To take developer away by SQL:
--   delete from public.staff_roles s using auth.users u
--    where u.id = s.user_id and s.role = 'developer' and lower(u.email) = lower('<DEV_EMAIL_1>');
