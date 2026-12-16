-- The class moves to the next term (staging gap #14).
--
-- Before this, a class's stage (classes.semester) was set once by create_class and never changed: next term the label,
-- the subjects and the upload list all stayed on the old one, and a joiner who picked the new stage did not find the
-- class and started an empty duplicate.
--
-- Founder decision: the class confirms the move; the calendar only suggests it. So:
--   * public.advance_stage(p_class, p_to): any member moves the class one stage, forward or back (an undo). Every
--     move is kept in public.class_stage_changes with who made it. p_to is the stage the person SAW as next, so two
--     classmates pressing at once move the class once: the second call finds it already there and changes nothing.
--   No cap from the curriculum: a scheme whose later stages are not loaded yet must not hold the class back. The app
--   only suggests a move while the scheme has a next stage.
--   * joins (class_exists, request_to_join) match the exact stage first; failing that, a class of the same college,
--     programme and division one stage BELOW, if it has sat there for at least 4 months (most of a term), i.e. a class
--     nobody has moved yet. Not any stage: a college runs one class per batch, and batches are a stage or two apart,
--     so "ignore the stage" outright would send a junior to the seniors' class. A wrong match costs little anyway,
--     because a join request needs a yes from someone already in the class.
--   create_class keeps its exact (college, programme, stage, division) uniqueness.
-- Idempotent: if-not-exists, create or replace, drop-then-create policy, repeatable grants.

-- ---------- Who moved the class, and when ----------
create table if not exists public.class_stage_changes (
  id bigint generated always as identity primary key,
  class_id uuid not null references public.classes (id) on delete cascade,
  from_stage smallint not null,
  to_stage smallint not null,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists class_stage_changes_class_idx on public.class_stage_changes (class_id, changed_at desc);
create index if not exists class_stage_changes_by_idx on public.class_stage_changes (changed_by) where changed_by is not null;
alter table public.class_stage_changes enable row level security;
revoke all on public.class_stage_changes from public, anon, authenticated;
grant select on public.class_stage_changes to authenticated;
drop policy if exists class_stage_changes_read on public.class_stage_changes;
create policy class_stage_changes_read on public.class_stage_changes for select to authenticated
  using (private.is_member(class_id));

-- When the class reached its current stage: the last move, or the day it was made.
create or replace function private.stage_since(p_class uuid) returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select coalesce((select max(s.changed_at) from public.class_stage_changes s where s.class_id = p_class),
                  (select c.created_at from public.classes c where c.id = p_class))
$$;
revoke all on function private.stage_since(uuid) from public, anon, authenticated;

-- ---------- advance_stage ----------
create or replace function public.advance_stage(p_class uuid, p_to int)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_member(p_class);
  v_from int;
begin
  if p_to is null or p_to not between 1 and 8 then raise exception 'bad stage' using errcode = '22023'; end if;
  -- One move at a time per class: a second press waits for the first, then finds the class already there.
  select semester into v_from from public.classes where id = p_class for update;
  if v_from = p_to then return p_to; end if;
  if abs(p_to - v_from) <> 1 then raise exception 'move the class one stage at a time' using errcode = '22023'; end if;
  perform private.rate_limit('advance_stage', v_uid::text, 6, interval '1 day');
  perform private.rate_limit('advance_stage_class', p_class::text, 4, interval '1 day');
  begin
    update public.classes set semester = p_to where id = p_class;
  exception when unique_violation then
    raise exception 'another class for that stage already exists' using errcode = '23505';
  end;
  insert into public.class_stage_changes (class_id, from_stage, to_stage, changed_by) values (p_class, v_from, p_to, v_uid);
  return p_to;
end $$;
revoke all on function public.advance_stage(uuid, int) from public, anon;
grant execute on function public.advance_stage(uuid, int) to authenticated;

-- ---------- Finding the class a joiner means ----------
-- The exact stage, else the same college, programme and division one stage below that has not moved for 4 months.
create or replace function private.find_class(p_college uuid, p_program uuid, p_stage int, p_division text)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select c.id
    from public.classes c
   where c.college_id = p_college and c.program_id = p_program
     and c.division = private.norm_division(p_division)
     and (c.semester = p_stage
          or (c.semester = p_stage - 1 and private.stage_since(c.id) <= now() - interval '4 months'))
   order by (c.semester = p_stage) desc
   limit 1
$$;
revoke all on function private.find_class(uuid, uuid, int, text) from public, anon, authenticated;

create or replace function public.class_exists(p_college uuid, p_program uuid, p_stage int, p_division text default '')
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  perform private.rate_limit('class_exists', v_uid::text, 60, interval '1 hour');
  return private.find_class(p_college, p_program, p_stage, p_division) is not null;
end $$;
grant execute on function public.class_exists(uuid, uuid, int, text) to authenticated;

create or replace function public.request_to_join(p_college uuid, p_program uuid, p_stage int, p_division text default '')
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
  v_class := private.find_class(p_college, p_program, p_stage, p_division);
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
