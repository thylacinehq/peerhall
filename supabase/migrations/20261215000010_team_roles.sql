-- Team roles: who works on Peerhall, in a table instead of only a JWT claim.
--
--   admin      the founder. Everything a moderator can do (the /mod console) and the only one who can hand out
--              `developer`. Set by migration or by SQL in the dashboard (supabase/ops/grant-team-roles.sql), never
--              from the app: no function here writes `admin`.
--   developer  the team building Peerhall. Opens the staging site; no moderator powers, no say over roles.
--
-- The moderator role that already existed (JWT app_metadata.role = 'admin', checked by private.is_admin()) is folded
-- in, not duplicated: private.is_admin() now answers true for that claim OR an `admin` row here, so every policy and
-- function that already calls it (the moderator console, takedowns, grievances) works for both without a change.
--
-- One row per person: the roles are a ladder (admin > developer), so a person holds the highest one only.

create table public.staff_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'developer')),
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now()
);
create index staff_roles_granted_by_idx on public.staff_roles (granted_by);
comment on table public.staff_roles is 'Peerhall team roles. Read your own row only; written by grant_developer/revoke_developer (developer) or SQL (admin).';

alter table public.staff_roles enable row level security;
revoke all on public.staff_roles from anon, authenticated;
grant select on public.staff_roles to authenticated;
grant select, insert, update, delete on public.staff_roles to service_role;
create policy staff_roles_read_own on public.staff_roles for select to authenticated
  using (user_id = (select auth.uid()));
-- No insert, update or delete grant for authenticated: every write goes through the SECURITY DEFINER functions below.

-- ---------- Helpers (private: the API does not expose this schema) ----------
-- SECURITY DEFINER so a policy can ask about anyone, anon included, without the caller being able to read the table.
create function private.staff_role(p_uid uuid) returns text
language sql stable security definer set search_path = ''
as $$ select role from public.staff_roles where user_id = p_uid $$;

create function private.is_admin(p_uid uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.staff_role(p_uid) = 'admin', false) $$;

-- Team = admin or developer (the ladder: an admin is on the team too).
create function private.is_team(p_uid uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.staff_role(p_uid) in ('admin', 'developer'), false) $$;

-- Not callable by clients: with an argument they would tell anyone who is on the team. A policy that needs one later
-- must grant it to authenticated in its own migration (a missing grant fails loudly, it never opens a hole).
revoke all on function private.staff_role(uuid), private.is_admin(uuid), private.is_team(uuid) from public, anon, authenticated;
grant execute on function private.staff_role(uuid), private.is_admin(uuid), private.is_team(uuid) to service_role;

-- The caller is an admin: the old JWT claim, or an admin row. Replaces the claim-only version; CREATE OR REPLACE keeps
-- its grants, and every existing caller (policies included) keeps working.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') = 'admin'
      or coalesce(private.staff_role((select auth.uid())) = 'admin', false)
$$;

-- ---------- What the app calls ----------
-- The caller's own role: 'admin', 'developer' or null. Takes no argument, so it can only ever answer about the caller.
create function public.my_staff_role() returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then null
    when private.is_admin() then 'admin'
    else private.staff_role((select auth.uid()))
  end
$$;
revoke all on function public.my_staff_role() from public, anon;
grant execute on function public.my_staff_role() to authenticated, service_role;

-- Admin only: make someone a developer. Never makes an admin, never touches an admin's row, never the caller's own.
create function public.grant_developer(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if p_user is null or p_user = v_uid then raise exception 'you cannot change your own role' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'no such account' using errcode = 'P0002'; end if;
  if private.staff_role(p_user) = 'admin' then raise exception 'an admin is changed by SQL only' using errcode = '42501'; end if;
  insert into public.staff_roles (user_id, role, granted_by) values (p_user, 'developer', v_uid)
    on conflict (user_id) do update set granted_by = excluded.granted_by, granted_at = now()
    where public.staff_roles.role = 'developer';
end $$;

-- Admin only: take `developer` away. An admin row is left alone (SQL only), and so is the caller's own.
create function public.revoke_developer(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if p_user is null or p_user = v_uid then raise exception 'you cannot change your own role' using errcode = '42501'; end if;
  if private.staff_role(p_user) = 'admin' then raise exception 'an admin is changed by SQL only' using errcode = '42501'; end if;
  delete from public.staff_roles where user_id = p_user and role = 'developer';
end $$;

revoke all on function public.grant_developer(uuid), public.revoke_developer(uuid) from public, anon;
grant execute on function public.grant_developer(uuid), public.revoke_developer(uuid) to authenticated, service_role;
