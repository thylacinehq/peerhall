-- Class invites, creating a class, account status, consent evidence.
-- Product rule behind all of it: nobody in a class outranks anybody else on class content. Any member may share
-- the invite and rotate it. The 'rep' role that already exists keeps only what migration 2 gave it (removing a
-- member, deleting class chat messages); it gets no approval power over notices, dates or the timetable.
-- Migration numbers start at 20261212100001 on purpose, so they cannot collide with a parallel branch.

-- ---------- Small rate limiter (private schema, no API access) ----------
-- A raising function rolls its own writes back, so a failed attempt can only be COUNTED if the function returns
-- normally. join_class and peek_class therefore return NULL / no rows on a miss and note the miss; they raise
-- only when the limit itself is hit (nothing new to remember at that point).
create table private.rate_events (
  id bigint generated always as identity primary key,
  bucket text not null,
  key text not null,
  at timestamptz not null default now()
);
create index rate_events_lookup_idx on private.rate_events (bucket, key, at desc);

create function private.rate_check(p_bucket text, p_key text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from private.rate_events where bucket = p_bucket and key = p_key and at < now() - interval '1 day';
  if (select count(*) from private.rate_events
       where bucket = p_bucket and key = p_key and at > now() - p_window) >= p_max then
    raise exception 'too many attempts, try again later' using errcode = '54000';
  end if;
end $$;
create function private.rate_note(p_bucket text, p_key text) returns void
language sql security definer set search_path = ''
as $$ insert into private.rate_events (bucket, key) values (p_bucket, p_key) $$;
-- check, then record, for calls where every call counts.
create function private.rate_limit(p_bucket text, p_key text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.rate_check(p_bucket, p_key, p_max, p_window);
  perform private.rate_note(p_bucket, p_key);
end $$;
revoke all on function private.rate_check(text, text, int, interval), private.rate_note(text, text),
  private.rate_limit(text, text, int, interval) from public, anon, authenticated;

-- The caller's address as PostgREST passes it (first x-forwarded-for entry). Falls back to one shared bucket,
-- which is stricter, never looser. Behind Supabase's proxy this header is set by the platform; verify on the real project.
create function private.client_key() returns text
language sql stable set search_path = ''
as $$
  select coalesce(
    nullif(trim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for', ''), ',', 1)), ''),
    'unknown')
$$;

-- ---------- Account status ----------
-- 'suspended' is set by an admin (never by the user: the column is outside the UPDATE grant). Every membership
-- helper below returns false for a suspended user, so a still-valid JWT stops reading class content at once,
-- without waiting for the access token to expire. The user can still read their own profile (to see why).
-- Own private data (study sessions, DMs) is not gated here; that is a deliberate gap, see the README.
alter table public.profiles
  add column status text not null default 'active' check (status in ('active', 'suspended')),
  add column status_changed_at timestamptz;

create function private.is_active() returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.profiles where id = (select auth.uid()) and status = 'suspended')
$$;

create or replace function private.my_college() returns uuid
language sql stable security definer set search_path = ''
as $$ select college_id from public.profiles where id = (select auth.uid()) and status = 'active' $$;

create or replace function private.my_university() returns uuid
language sql stable security definer set search_path = ''
as $$
  select c.university_id from public.profiles p join public.colleges c on c.id = p.college_id
  where p.id = (select auth.uid()) and p.status = 'active'
$$;

create or replace function private.is_member(p_class uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_active() and exists (select 1 from public.class_members
                 where class_id = p_class and user_id = (select auth.uid()))
$$;

create or replace function private.is_rep(p_class uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_active() and exists (select 1 from public.class_members
                 where class_id = p_class and user_id = (select auth.uid()) and role = 'rep')
$$;

create or replace function private.can_see(p_level text, p_class uuid, p_college uuid, p_univ uuid, p_owner uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_level = 'public' then true
    when (select auth.uid()) is null then false
    when not private.is_active() then false
    when p_owner is not null and p_owner = (select auth.uid()) then true
    when p_level = 'class' then p_class is not null and private.is_member(p_class)
    when p_level = 'college' then
      (p_class is not null and private.is_member(p_class)) or p_college = private.my_college()
    when p_level = 'ktu' then
      (p_class is not null and private.is_member(p_class))
      or p_college = private.my_college() or p_univ = private.my_university()
    else false
  end
$$;

create function public.admin_set_user_status(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not (select private.is_admin()) then raise exception 'admin only' using errcode = '42501'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'bad status' using errcode = '22023'; end if;
  update public.profiles set status = p_status, status_changed_at = now() where id = p_user;
  if not found then raise exception 'no such user' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.admin_set_user_status(uuid, text) from public, anon;
grant execute on function public.admin_set_user_status(uuid, text) to authenticated;

-- ---------- Consent: what join_class and create_class demand ----------
-- Bump this when the terms change; everyone is then asked again (the app writes a new consents row).
create function private.current_terms_version() returns text
language sql immutable set search_path = ''
as $$ select '2026-12-draft-1'::text $$;

-- Current = the LATEST row of each kind is granted (withdrawal is a newer granted=false row), and the latest terms
-- row is for the current terms version.
create function private.has_current_consents(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select granted from public.consents where user_id = p_user and kind = 'age_18'
                    order by created_at desc, id desc limit 1), false)
     and coalesce((select granted and terms_version = private.current_terms_version() from public.consents
                    where user_id = p_user and kind = 'terms' order by created_at desc, id desc limit 1), false)
$$;
revoke all on function private.has_current_consents(uuid) from public, anon, authenticated;

-- Consent evidence survives account deletion. DECISION: migration 9 deletes consents rows with the user. Proof that
-- an adult accepted the terms may still be needed later (a dispute, DPDP Board), so before the user row goes we copy
-- the age_18 and terms rows, minus the user id (a one-way hash stays, which cannot be reversed to a person once the
-- account is gone). The table has no policy and no grant: service_role only. FLAG FOR COUNSEL: whether keeping this
-- is lawful erasure under DPDP, and for how long.
create table public.consent_evidence (
  id uuid primary key default gen_random_uuid(),
  subject_hash text not null,
  kind text not null check (kind in ('terms', 'age_18')),
  terms_version text,
  granted boolean not null,
  consented_at timestamptz not null,
  erased_at timestamptz not null default now()
);
alter table public.consent_evidence enable row level security;

create function private.keep_consent_evidence() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.consent_evidence (subject_hash, kind, terms_version, granted, consented_at)
    select encode(sha256(convert_to(old.id::text, 'utf8')), 'hex'), kind, terms_version, granted, created_at
      from public.consents where user_id = old.id and kind in ('terms', 'age_18');
  return old;
end $$;
revoke all on function private.keep_consent_evidence() from public;
create trigger keep_consent_evidence before delete on auth.users
  for each row execute function private.keep_consent_evidence();

-- ---------- Classes: creator, invite code expiry and rotation ----------
alter table public.classes
  add column created_by uuid references auth.users (id) on delete set null,
  add column created_at timestamptz not null default now();
create index classes_created_by_idx on public.classes (created_by);

alter table public.class_join_codes
  add column expires_at timestamptz not null default now() + interval '30 days',
  add column rotated_at timestamptz,
  add column rotated_by uuid references auth.users (id) on delete set null;
create index class_join_codes_rotated_by_idx on public.class_join_codes (rotated_by);
create unique index class_join_codes_lower_idx on public.class_join_codes (lower(code));

-- Any member can read the code (to share it). Not-members cannot.
drop policy join_codes_rep_read on public.class_join_codes;
create policy join_codes_member_read on public.class_join_codes for select to authenticated
  using (private.is_member(class_id));

-- Preview a class from its code. Callable signed out. Returns only what a student needs to recognise their class.
-- A miss returns no rows and is counted per caller address: 20 misses in 10 minutes, then it raises 54000.
create function public.peek_class(p_code text)
returns table (institution text, programme text, term_label text, group_name text, member_count bigint)
language plpgsql security definer set search_path = ''
as $$
declare v_key text := private.client_key();
begin
  perform private.rate_check('peek_miss', v_key, 20, interval '10 minutes');
  return query
    select col.name, p.name, 'S' || c.semester::text, c.division,
           (select count(*) from public.class_members m where m.class_id = c.id)
      from public.class_join_codes j
      join public.classes c on c.id = j.class_id
      join public.colleges col on col.id = c.college_id
      join public.programs p on p.id = c.program_id
     where lower(j.code) = lower(trim(p_code)) and j.expires_at > now();
  if not found then perform private.rate_note('peek_miss', v_key); end if;
end $$;
revoke all on function public.peek_class(text) from public;
grant execute on function public.peek_class(text) to anon, authenticated;

-- Join by code. A wrong or expired code returns NULL (and counts as a miss: 10 per hour per user, then 54000).
-- Consent and status are checked first, so nobody without 18+ and terms ever becomes a member.
create or replace function public.join_class(p_code text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid;
  v_college uuid;
  v_mine uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if not private.has_current_consents(v_uid) then
    raise exception 'accept the terms and confirm you are 18 or older first' using errcode = 'PH001';
  end if;
  perform private.rate_check('join_miss', v_uid::text, 10, interval '1 hour');
  select j.class_id, c.college_id into v_class, v_college
    from public.class_join_codes j join public.classes c on c.id = j.class_id
    where lower(j.code) = lower(trim(p_code)) and j.expires_at > now();
  if v_class is null then
    perform private.rate_note('join_miss', v_uid::text);
    return null;
  end if;
  select college_id into v_mine from public.profiles where id = v_uid;
  if v_mine is null then
    update public.profiles set college_id = v_college where id = v_uid;
  elsif v_mine <> v_college then
    raise exception 'class belongs to a different college' using errcode = '42501';
  end if;
  insert into public.class_members (class_id, user_id) values (v_class, v_uid) on conflict do nothing;
  return v_class;
end $$;
revoke all on function public.join_class(text) from public, anon;
grant execute on function public.join_class(text) to authenticated;

-- Any member makes a fresh code (the old one stops working at once) and a new 30-day expiry.
create function public.rotate_invite_code(p_class uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_member(p_class) then raise exception 'not a member of this class' using errcode = '42501'; end if;
  perform private.rate_limit('rotate_code', v_uid::text, 10, interval '1 day');
  update public.class_join_codes
     set code = v_code, expires_at = now() + interval '30 days', rotated_at = now(), rotated_by = v_uid
   where class_id = p_class;
  return v_code;
end $$;
revoke all on function public.rotate_invite_code(uuid) from public, anon;
grant execute on function public.rotate_invite_code(uuid) to authenticated;

-- Any signed-in adult starts a class. One class per (college, programme, semester, division): a second attempt
-- fails with 23505 and does NOT reveal the code. The creator is recorded in classes.created_by and joins as an
-- ordinary member: creating a class gives no authority over its content. 5 classes per user per day.
-- The programme must belong to the college's university.
create function public.create_class(p_college uuid, p_program uuid, p_semester int, p_division text default '')
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_mine uuid;
  v_div text := trim(coalesce(p_division, ''));
  v_class uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if not private.has_current_consents(v_uid) then
    raise exception 'accept the terms and confirm you are 18 or older first' using errcode = 'PH001';
  end if;
  if char_length(v_div) > 8 then raise exception 'division is too long' using errcode = '22023'; end if;
  if p_semester is null or p_semester not between 1 and 8 then raise exception 'bad semester' using errcode = '22023'; end if;
  if not exists (select 1 from public.colleges c join public.programs p on p.university_id = c.university_id
                  where c.id = p_college and p.id = p_program) then
    raise exception 'programme does not belong to this college''s university' using errcode = '22023';
  end if;
  perform private.rate_limit('create_class', v_uid::text, 5, interval '1 day');
  select college_id into v_mine from public.profiles where id = v_uid;
  if v_mine is null then
    update public.profiles set college_id = p_college where id = v_uid;
  elsif v_mine <> p_college then
    raise exception 'that college is not the one on your account' using errcode = '42501';
  end if;
  begin
    insert into public.classes (college_id, program_id, semester, division, created_by)
      values (p_college, p_program, p_semester, v_div, v_uid) returning id into v_class;
  exception when unique_violation then
    raise exception 'this class already exists, ask a classmate for the link' using errcode = '23505';
  end;
  insert into public.class_join_codes (class_id) values (v_class);
  insert into public.class_members (class_id, user_id, role) values (v_class, v_uid, 'student');
  return v_class;
end $$;
revoke all on function public.create_class(uuid, uuid, int, text) from public, anon;
grant execute on function public.create_class(uuid, uuid, int, text) to authenticated;

-- ---------- Report or claim a class ----------
-- For a squatted or wrong class, a claim, or abuse. The reporter need not be a member (a student locked out by a
-- squatter is exactly who needs this). Handled by an admin; there is no automatic effect.
create table public.class_reports (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  reporter_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('wrong_info', 'squatting', 'claim', 'abuse')),
  body text not null check (char_length(body) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'resolved', 'rejected')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index class_reports_class_idx on public.class_reports (class_id);
create index class_reports_reporter_idx on public.class_reports (reporter_id);
alter table public.class_reports enable row level security;
grant select, update on public.class_reports to authenticated;
create policy class_reports_read on public.class_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select private.is_admin()));
create policy class_reports_admin_update on public.class_reports for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create function public.report_class(p_class uuid, p_kind text, p_body text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  perform private.rate_limit('report_class', v_uid::text, 10, interval '1 day');
  insert into public.class_reports (class_id, reporter_id, kind, body) values (p_class, v_uid, p_kind, p_body)
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.report_class(uuid, text, text) from public, anon;
grant execute on function public.report_class(uuid, text, text) to authenticated;
