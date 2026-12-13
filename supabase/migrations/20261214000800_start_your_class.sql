-- Start your class: the first student from a class creates it; later students ask to join when they have no code.
-- Founder rules this follows: anybody in a class can approve a newcomer (no gatekeeper rep); the region defaults
-- (time zone, date order) come from DATA on the university and college, never from code, so a new country is a row
-- and not a deploy; the stage word ("Semester", "Term", "Year") lives in curricula.label_pack, not here.

-- ---------- Region defaults ----------
-- timezone: an IANA name. date_order: how a date reads, d = day, m = month, y = year. NULL = unknown, the app
-- then uses the device's own setting. A college inherits from its university unless it sets its own.
alter table public.universities
  add column timezone text check (timezone is null or char_length(timezone) between 3 and 64),
  add column date_order text check (date_order is null or date_order in ('dmy', 'mdy', 'ymd'));
alter table public.colleges
  add column timezone text check (timezone is null or char_length(timezone) between 3 and 64),
  add column date_order text check (date_order is null or date_order in ('dmy', 'mdy', 'ymd')),
  -- A college a student proposed is usable at once and carries confirmed = false until staff accept it.
  add column confirmed boolean not null default true,
  add column proposed_by uuid references auth.users (id) on delete set null;
create index colleges_proposed_by_idx on public.colleges (proposed_by) where proposed_by is not null;
alter table public.classes
  add column timezone text,
  add column date_order text check (date_order is null or date_order in ('dmy', 'mdy', 'ymd'));

-- Indian universities: Asia/Kolkata, day first. (Data, set where the country says so.)
update public.universities set timezone = 'Asia/Kolkata', date_order = 'dmy' where country = 'IN';

-- ---------- Division, normalised ----------
-- "div b", "Division B", " b " all mean B. Free text; create_class refuses more than 8 characters after cleaning.
create function private.norm_division(p text) returns text
language sql immutable set search_path = ''
as $$
  select upper(trim(regexp_replace(regexp_replace(
           regexp_replace(coalesce(p, ''), '^\s*(division|div|section|sec)\.?\s*', '', 'i'),
           '[^[:alnum:] -]', '', 'g'), '\s+', ' ', 'g')))
$$;

-- ---------- create_class: normalised division, region defaults copied onto the class ----------
create or replace function public.create_class(p_college uuid, p_program uuid, p_semester int, p_division text default '')
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_mine uuid;
  v_div text := private.norm_division(p_division);
  v_class uuid;
  v_tz text;
  v_do text;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if not private.has_current_consents(v_uid) then
    raise exception 'accept the terms and confirm you are 18 or older first' using errcode = 'PH001';
  end if;
  if char_length(v_div) > 8 then raise exception 'division is too long' using errcode = '22023'; end if;
  if p_semester is null or p_semester not between 1 and 8 then raise exception 'bad semester' using errcode = '22023'; end if;
  select coalesce(c.timezone, u.timezone), coalesce(c.date_order, u.date_order) into v_tz, v_do
    from public.colleges c join public.universities u on u.id = c.university_id
    join public.programs p on p.university_id = c.university_id
   where c.id = p_college and p.id = p_program;
  if not found then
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
    insert into public.classes (college_id, program_id, semester, division, created_by, timezone, date_order)
      values (p_college, p_program, p_semester, v_div, v_uid, v_tz, v_do) returning id into v_class;
  exception when unique_violation then
    raise exception 'this class already exists, ask a classmate for the link' using errcode = '23505';
  end;
  insert into public.class_join_codes (class_id) values (v_class);
  insert into public.class_members (class_id, user_id, role) values (v_class, v_uid, 'student');
  return v_class;
end $$;

-- ---------- Does the class exist? A yes or no, nothing more ----------
-- The screen says "your class may already be on Peerhall" and shows nothing about it: no code, no members.
-- 60 checks an hour per person, so it cannot be used to map a college's classes.
create function public.class_exists(p_college uuid, p_program uuid, p_stage int, p_division text default '')
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  perform private.rate_limit('class_exists', v_uid::text, 60, interval '1 hour');
  return exists (select 1 from public.classes
                  where college_id = p_college and program_id = p_program and semester = p_stage
                    and division = private.norm_division(p_division));
end $$;
grant execute on function public.class_exists(uuid, uuid, int, text) to authenticated;

-- ---------- A college that is not listed: usable now, marked unconfirmed ----------
-- Inserts the college (confirmed = false) AND a proposals row so staff can accept, merge or reject it.
-- The same name at the same university returns the row that is already there.
create function public.propose_college(p_university uuid, p_name text, p_city text default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_city text := nullif(trim(coalesce(p_city, '')), '');
  v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if not private.has_current_consents(v_uid) then
    raise exception 'accept the terms and confirm you are 18 or older first' using errcode = 'PH001';
  end if;
  if char_length(v_name) not between 3 and 120 then raise exception 'college name must be 3 to 120 characters' using errcode = '22023'; end if;
  if v_city is not null and char_length(v_city) > 80 then raise exception 'city is too long' using errcode = '22023'; end if;
  if not exists (select 1 from public.universities where id = p_university) then
    raise exception 'no such university' using errcode = 'P0002';
  end if;
  select id into v_id from public.colleges where university_id = p_university and lower(name) = lower(v_name);
  if found then return v_id; end if;
  perform private.rate_limit('propose_college', v_uid::text, 5, interval '1 day');
  v_id := gen_random_uuid();
  insert into public.colleges (id, university_id, name, short, city, confirmed, proposed_by)
    values (v_id, p_university, v_name, 'P' || substr(replace(v_id::text, '-', ''), 1, 8), v_city, false, v_uid);
  insert into public.orgs (id, kind, name, short, city, parent_id, country, source, trust)
    select v_id, 'college', v_name, null, v_city, p_university, u.country, 'proposal', 'unconfirmed'
      from public.universities u where u.id = p_university
    on conflict do nothing;
  insert into public.proposals (proposer_id, kind, target_id, payload, resolved_id)
    values (v_uid, 'institution', p_university,
            jsonb_build_object('level', 'college', 'name', v_name, 'city', v_city, 'college_id', v_id), v_id);
  return v_id;
end $$;
grant execute on function public.propose_college(uuid, text, text) to authenticated;

-- ---------- Join requests ----------
-- "Your class may already be on Peerhall": the person asks, and anybody already in that class can say yes.
-- One approval is enough (this is a class of classmates, not a vote). The requester sees only their own rows;
-- members see the requests for their class. Nobody writes the table directly: only the functions below.
create table public.join_requests (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  requester_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  created_at timestamptz not null default now(),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz
);
create unique index join_requests_one_open_idx on public.join_requests (class_id, requester_id) where status = 'pending';
create index join_requests_class_idx on public.join_requests (class_id, status);
create index join_requests_requester_idx on public.join_requests (requester_id);
create index join_requests_decided_by_idx on public.join_requests (decided_by) where decided_by is not null;
alter table public.join_requests enable row level security;
grant select on public.join_requests to authenticated;
create policy join_requests_read on public.join_requests for select to authenticated
  using (requester_id = (select auth.uid()) or private.is_member(class_id));

-- Ask to join the class that matches these four answers. Returns the request id, or NULL when there is no such
-- class (the caller learns nothing either way beyond what class_exists already told them). 3 requests a day.
create function public.request_to_join(p_college uuid, p_program uuid, p_stage int, p_division text default '')
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid;
  v_mine uuid;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if not private.has_current_consents(v_uid) then
    raise exception 'accept the terms and confirm you are 18 or older first' using errcode = 'PH001';
  end if;
  select id into v_class from public.classes
   where college_id = p_college and program_id = p_program and semester = p_stage
     and division = private.norm_division(p_division);
  if v_class is null then return null; end if;
  select college_id into v_mine from public.profiles where id = v_uid;
  if v_mine is not null and v_mine <> p_college then
    raise exception 'that college is not the one on your account' using errcode = '42501';
  end if;
  if exists (select 1 from public.class_members where class_id = v_class and user_id = v_uid) then return v_class; end if;
  select id into v_id from public.join_requests where class_id = v_class and requester_id = v_uid and status = 'pending';
  if found then return v_id; end if;
  perform private.rate_limit('join_request', v_uid::text, 3, interval '1 day');
  insert into public.join_requests (class_id, requester_id) values (v_class, v_uid) returning id into v_id;
  return v_id;
end $$;
grant execute on function public.request_to_join(uuid, uuid, int, text) to authenticated;

-- What a member sees: the open requests for their classes, with the asker's name.
create function public.my_class_join_requests()
returns table (id uuid, class_id uuid, requester_name text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.class_id, coalesce(nullif(p.display_name, ''), 'Someone'), r.created_at
    from public.join_requests r
    left join public.profiles p on p.id = r.requester_id
   where r.status = 'pending' and private.is_member(r.class_id)
   order by r.created_at
$$;
grant execute on function public.my_class_join_requests() to authenticated;

create function private.decide_join(p_id uuid, p_approve boolean) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  r public.join_requests;
  v_college uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select * into r from public.join_requests where id = p_id for update;
  if not found then raise exception 'no such request' using errcode = 'P0002'; end if;
  if not private.is_member(r.class_id) or r.requester_id = v_uid then
    raise exception 'only someone already in this class can decide' using errcode = '42501';
  end if;
  if r.status <> 'pending' then return r.class_id; end if;
  update public.join_requests
     set status = case when p_approve then 'approved' else 'denied' end, decided_by = v_uid, decided_at = now()
   where id = p_id;
  if p_approve then
    select college_id into v_college from public.classes where id = r.class_id;
    update public.profiles set college_id = v_college where id = r.requester_id and college_id is null;
    insert into public.class_members (class_id, user_id) values (r.class_id, r.requester_id) on conflict do nothing;
  end if;
  return r.class_id;
end $$;
revoke all on function private.decide_join(uuid, boolean) from public, anon, authenticated;

create function public.approve_join_request(p_id uuid) returns uuid
language sql security definer set search_path = ''
as $$ select private.decide_join(p_id, true) $$;
create function public.deny_join_request(p_id uuid) returns uuid
language sql security definer set search_path = ''
as $$ select private.decide_join(p_id, false) $$;
grant execute on function public.approve_join_request(uuid), public.deny_join_request(uuid) to authenticated;
