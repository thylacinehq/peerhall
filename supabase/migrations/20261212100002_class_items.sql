-- Class notices (and dates, timetable-change notices, anything a card can hold): one merged item per real-world
-- thing, with a sighting for every person who posted, repeated, confirmed or corrected it.
--
-- PRODUCT RULES (founder's decision)
--   * Any member of a class can post. The rep role has no approval power here. Trust = distinct people.
--   * The same thing posted by several people MERGES into one item; each extra distinct person is one more
--     "seen via". The same person posting twice does not add to it.
--   * Writes go through the RPCs below only. There is no INSERT/UPDATE/DELETE grant on these tables.
--
-- MERGE RULE (mirrors dedupeCards in prototype/src/ingest/notice.ts)
--   A new post joins an existing item of the same class when
--     (a) its normalised text hash equals the hash of any sighting of that item, or
--     (b) kind <> 'other', it has a date, and kind + subject + due day (Asia/Kolkata) are all equal.
--   Differences from the client: the hash is computed here (sha256 of lower-cased text with every run of
--   non a-z0-9 replaced by one space) and is NOT used when the normalised text is shorter than 12 characters,
--   which also stops all-Malayalam/Hindi notices (which normalise to nothing) from merging into one. Several
--   candidates: the oldest wins; items are never merged into each other afterwards.
--
-- DATE STATE (never auto-publish an inferred date)
--   'none'      no date.
--   'inferred'  a date exists but no person has looked at it and said so (it came from the parser).
--   'checked'   at least one sighting for exactly this date has due_checked = true (the poster picked or approved
--               the date in the app, or a member confirmed / corrected it).
--   Notifications, calendars and countdowns must use only date_state = 'checked'. 'inferred' is shown as "not sure".
--
-- CONFLICTING CORRECTIONS
--   Every person has at most one current vote per field: their LATEST sighting that carries that field.
--     date (due + all_day): voters are every sighting with a date (post, merge, confirm, correct).
--     title, subject:        voters are the creating post and corrections only (a repeated post never re-titles).
--   The value with the most distinct voters wins. A tie goes to the value whose latest vote is newest.
--   So a correction beats the lone original poster at once (1 v 1, newest), a second person agreeing with the
--   original beats the corrector (2 v 1), and the item can be flipped back by the same arithmetic. History stays
--   in item_sightings.
--
-- REMOVING A WRONG POST (open founder question, safest simple rule)
--   * Any member who did NOT post or confirm it can flag it (one flag each, flag_item).
--   * The item is hidden when distinct flags >= N AND flags > seen_via. N = private.removal_flag_threshold(), one constant.
--     More people vouching than flagging keeps it up; a flagged item recovers by itself if enough people confirm it.
--   * Someone who posted it can retract_item: if they are the only person who ever saw it, it is gone for good
--     (retracted_at); otherwise only their own sightings are withdrawn.
--   * Hidden and retracted items stay in the table (not deleted) for an admin; members cannot read them.

create function private.removal_flag_threshold() returns int
language sql immutable set search_path = ''
as $$ select 3 $$;

create table public.class_items (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  kind text not null check (kind in ('exam', 'series-test', 'assignment', 'lab-record', 'viva', 'holiday',
    'timetable-change', 'registration', 'fee', 'event', 'other')),
  title text not null check (char_length(title) between 1 and 200),
  source_text text check (char_length(source_text) <= 4000),
  subject_id uuid references public.subjects (id) on delete set null,
  due timestamptz,
  all_day boolean not null default false,
  due_day date,
  date_state text not null default 'none' check (date_state in ('none', 'inferred', 'checked')),
  seen_via integer not null default 1,
  flag_count integer not null default 0,
  source_kind text not null check (source_kind in ('paste', 'chat', 'email', 'telegram', 'upload')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  hidden_at timestamptz,
  retracted_at timestamptz,
  check (due is not null or date_state = 'none')
);
create index class_items_class_idx on public.class_items (class_id, created_at desc);
create index class_items_merge_idx on public.class_items (class_id, kind, due_day) where retracted_at is null;
create index class_items_subject_idx on public.class_items (subject_id);
create index class_items_created_by_idx on public.class_items (created_by);

create table public.item_sightings (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.class_items (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,  -- anonymised on account deletion; still counts once
  kind text not null check (kind in ('post', 'merge', 'confirm', 'correct')),
  source_kind text not null check (source_kind in ('paste', 'chat', 'email', 'telegram', 'upload')),
  text_hash text,
  title text,
  subject_id uuid references public.subjects (id) on delete set null,
  due timestamptz,
  all_day boolean not null default false,
  due_checked boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index item_sightings_item_idx on public.item_sightings (item_id, created_at);
create index item_sightings_class_idx on public.item_sightings (class_id);
create index item_sightings_hash_idx on public.item_sightings (class_id, text_hash) where text_hash is not null;
create index item_sightings_user_idx on public.item_sightings (user_id);
create index item_sightings_subject_idx on public.item_sightings (subject_id);

create table public.item_flags (
  item_id uuid not null references public.class_items (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
create index item_flags_user_idx on public.item_flags (user_id);

alter table public.class_items enable row level security;
alter table public.item_sightings enable row level security;
alter table public.item_flags enable row level security;

grant select on public.class_items, public.item_sightings, public.item_flags to authenticated;
create policy class_items_read on public.class_items for select to authenticated
  using ((private.is_member(class_id) and hidden_at is null and retracted_at is null) or (select private.is_admin()));
create policy item_sightings_read on public.item_sightings for select to authenticated
  using ((private.is_member(class_id)
          and exists (select 1 from public.class_items i where i.id = item_id and i.hidden_at is null and i.retracted_at is null))
         or (select private.is_admin()));
create policy item_flags_read on public.item_flags for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

-- ---------- Recompute an item from its sightings and flags ----------
create function private.recompute_item(p_item uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_due timestamptz; v_all boolean := false; v_title text; v_subject uuid;
  v_seen int; v_flags int; v_state text; v_hide boolean;
begin
  -- date: one current vote per person
  with latest as (
    select distinct on (coalesce(user_id::text, id::text)) due, all_day, created_at
      from public.item_sightings where item_id = p_item and due is not null
     order by coalesce(user_id::text, id::text), created_at desc, id desc),
  tally as (select due, all_day, count(*) n, max(created_at) at from latest group by due, all_day)
  select due, all_day into v_due, v_all from tally order by n desc, at desc limit 1;
  v_all := coalesce(v_all, false);

  with latest as (
    select distinct on (coalesce(user_id::text, id::text)) title, created_at
      from public.item_sightings where item_id = p_item and title is not null
     order by coalesce(user_id::text, id::text), created_at desc, id desc),
  tally as (select title, count(*) n, max(created_at) at from latest group by title)
  select title into v_title from tally order by n desc, at desc limit 1;

  with latest as (
    select distinct on (coalesce(user_id::text, id::text)) subject_id, created_at
      from public.item_sightings where item_id = p_item and subject_id is not null
     order by coalesce(user_id::text, id::text), created_at desc, id desc),
  tally as (select subject_id, count(*) n, max(created_at) at from latest group by subject_id)
  select subject_id into v_subject from tally order by n desc, at desc limit 1;

  v_state := case
    when v_due is null then 'none'
    when exists (select 1 from public.item_sightings
                  where item_id = p_item and due_checked and due = v_due and all_day = v_all) then 'checked'
    else 'inferred' end;

  select count(distinct coalesce(user_id::text, id::text)) into v_seen from public.item_sightings where item_id = p_item;
  select count(*) into v_flags from public.item_flags where item_id = p_item;
  v_hide := v_flags >= private.removal_flag_threshold() and v_flags > v_seen;

  update public.class_items
     set title = coalesce(v_title, title), subject_id = v_subject, due = v_due, all_day = v_all,
         due_day = (v_due at time zone 'Asia/Kolkata')::date, date_state = v_state,
         seen_via = greatest(v_seen, 1), flag_count = v_flags,
         hidden_at = case when v_hide then coalesce(hidden_at, now()) else null end,
         updated_at = now()
   where id = p_item;
end $$;
revoke all on function private.recompute_item(uuid) from public, anon, authenticated;

-- Shared guard: signed in, active, member of the class.
create function private.require_member(p_class uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if not private.is_member(p_class) then raise exception 'not a member of this class' using errcode = '42501'; end if;
  return v_uid;
end $$;
revoke all on function private.require_member(uuid) from public, anon, authenticated;

-- ---------- post_or_merge ----------
create function public.post_or_merge(
  p_class uuid, p_kind text, p_title text, p_text text default null,
  p_due timestamptz default null, p_all_day boolean default false, p_due_checked boolean default false,
  p_subject uuid default null, p_source_kind text default 'paste')
returns public.class_items
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_member(p_class);
  v_title text := trim(coalesce(p_title, ''));
  v_norm text := trim(regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', ' ', 'g'));
  v_hash text;
  v_day date := (p_due at time zone 'Asia/Kolkata')::date;
  v_item uuid;
  v_row public.class_items;
begin
  if char_length(v_title) not between 1 and 200 then raise exception 'title must be 1 to 200 characters' using errcode = '22023'; end if;
  if p_text is not null and char_length(p_text) > 4000 then raise exception 'text is too long' using errcode = '22023'; end if;
  v_hash := case when char_length(v_norm) >= 12 then encode(sha256(convert_to(v_norm, 'utf8')), 'hex') end;
  perform private.rate_limit('post', v_uid::text, 30, interval '1 hour');
  perform pg_advisory_xact_lock(hashtextextended(p_class::text, 0));  -- two simultaneous posts of one notice merge

  select i.id into v_item
    from public.class_items i
   where i.class_id = p_class and i.retracted_at is null
     and ((v_hash is not null and exists (select 1 from public.item_sightings s where s.item_id = i.id and s.text_hash = v_hash))
          or (p_kind <> 'other' and p_due is not null and i.kind = p_kind
              and i.subject_id is not distinct from p_subject and i.due_day = v_day))
   order by i.created_at limit 1;

  if v_item is null then
    insert into public.class_items (class_id, kind, title, source_text, subject_id, due, all_day, source_kind, created_by)
      values (p_class, p_kind, v_title, p_text, p_subject, p_due, coalesce(p_all_day, false), p_source_kind, v_uid)
      returning id into v_item;
    insert into public.item_sightings (item_id, class_id, user_id, kind, source_kind, text_hash, title, subject_id, due, all_day, due_checked)
      values (v_item, p_class, v_uid, 'post', p_source_kind, v_hash, v_title, p_subject, p_due, coalesce(p_all_day, false),
              coalesce(p_due_checked, false) and p_due is not null);
  elsif not exists (select 1 from public.item_sightings s
                     where s.item_id = v_item and s.user_id = v_uid and s.text_hash is not distinct from v_hash
                       and s.due is not distinct from p_due and s.all_day = coalesce(p_all_day, false)
                       and s.due_checked = (coalesce(p_due_checked, false) and p_due is not null)) then
    -- same person, same content again adds nothing; anything new from them is a new sighting.
    insert into public.item_sightings (item_id, class_id, user_id, kind, source_kind, text_hash, due, all_day, due_checked)
      values (v_item, p_class, v_uid, 'merge', p_source_kind, v_hash, p_due, coalesce(p_all_day, false),
              coalesce(p_due_checked, false) and p_due is not null);
  end if;
  perform private.recompute_item(v_item);
  select * into v_row from public.class_items where id = v_item;
  return v_row;
end $$;
revoke all on function public.post_or_merge(uuid, text, text, text, timestamptz, boolean, boolean, uuid, text) from public, anon;
grant execute on function public.post_or_merge(uuid, text, text, text, timestamptz, boolean, boolean, uuid, text) to authenticated;

-- Retracted items are gone for everybody. A hidden one can still be confirmed (that is how it recovers).
create function private.item_class(p_item uuid) returns uuid
language sql stable security definer set search_path = ''
as $$ select class_id from public.class_items where id = p_item and retracted_at is null $$;
revoke all on function private.item_class(uuid) from public, anon, authenticated;

-- ---------- confirm ----------
-- "I looked at this and it is right." Adds one sighting that votes for the item's current date and checks it.
create function public.confirm_item(p_item uuid) returns public.class_items
language plpgsql security definer set search_path = ''
as $$
declare
  v_class uuid := private.item_class(p_item);
  v_uid uuid;
  v_it public.class_items;
begin
  if v_class is null then raise exception 'no such item' using errcode = 'P0002'; end if;
  v_uid := private.require_member(v_class);
  perform private.rate_limit('item_action', v_uid::text, 120, interval '1 hour');
  select * into v_it from public.class_items where id = p_item;
  delete from public.item_flags where item_id = p_item and user_id = v_uid;  -- changed their mind
  if not exists (select 1 from public.item_sightings s where s.item_id = p_item and s.user_id = v_uid
                  and s.due is not distinct from v_it.due and s.due_checked = (v_it.due is not null)) then
    insert into public.item_sightings (item_id, class_id, user_id, kind, source_kind, due, all_day, due_checked)
      values (p_item, v_class, v_uid, 'confirm', 'paste', v_it.due, v_it.all_day, v_it.due is not null);
  end if;
  perform private.recompute_item(p_item);
  select * into v_it from public.class_items where id = p_item;
  return v_it;
end $$;
revoke all on function public.confirm_item(uuid) from public, anon;
grant execute on function public.confirm_item(uuid) to authenticated;

-- ---------- correct ----------
-- A member says the title, date or subject is wrong. A new sighting; see CONFLICTING CORRECTIONS above.
create function public.correct_item(
  p_item uuid, p_title text default null, p_due timestamptz default null,
  p_all_day boolean default false, p_subject uuid default null)
returns public.class_items
language plpgsql security definer set search_path = ''
as $$
declare
  v_class uuid := private.item_class(p_item);
  v_uid uuid;
  v_title text := nullif(trim(coalesce(p_title, '')), '');
  v_it public.class_items;
begin
  if v_class is null then raise exception 'no such item' using errcode = 'P0002'; end if;
  v_uid := private.require_member(v_class);
  if v_title is null and p_due is null and p_subject is null then
    raise exception 'nothing to correct' using errcode = '22023';
  end if;
  if v_title is not null and char_length(v_title) > 200 then raise exception 'title is too long' using errcode = '22023'; end if;
  perform private.rate_limit('item_action', v_uid::text, 120, interval '1 hour');
  delete from public.item_flags where item_id = p_item and user_id = v_uid;
  insert into public.item_sightings (item_id, class_id, user_id, kind, source_kind, title, subject_id, due, all_day, due_checked)
    values (p_item, v_class, v_uid, 'correct', 'paste', v_title, p_subject, p_due, coalesce(p_all_day, false), p_due is not null);
  perform private.recompute_item(p_item);
  select * into v_it from public.class_items where id = p_item;
  return v_it;
end $$;
revoke all on function public.correct_item(uuid, text, timestamptz, boolean, uuid) from public, anon;
grant execute on function public.correct_item(uuid, text, timestamptz, boolean, uuid) to authenticated;

-- ---------- flag and retract ----------
create function public.flag_item(p_item uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_class uuid := private.item_class(p_item);
  v_uid uuid;
begin
  if v_class is null then raise exception 'no such item' using errcode = 'P0002'; end if;
  v_uid := private.require_member(v_class);
  if exists (select 1 from public.item_sightings where item_id = p_item and user_id = v_uid) then
    raise exception 'you posted or confirmed this; retract it instead' using errcode = 'P0001';
  end if;
  perform private.rate_limit('item_action', v_uid::text, 120, interval '1 hour');
  insert into public.item_flags (item_id, user_id, reason) values (p_item, v_uid, left(p_reason, 500))
    on conflict do nothing;
  perform private.recompute_item(p_item);
end $$;
revoke all on function public.flag_item(uuid, text) from public, anon;
grant execute on function public.flag_item(uuid, text) to authenticated;

create function public.retract_item(p_item uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_class uuid := private.item_class(p_item);
  v_uid uuid;
  v_others int;
begin
  if v_class is null then raise exception 'no such item' using errcode = 'P0002'; end if;
  v_uid := private.require_member(v_class);
  if not exists (select 1 from public.item_sightings where item_id = p_item and user_id = v_uid) then
    raise exception 'you did not post this' using errcode = '42501';
  end if;
  select count(distinct coalesce(user_id::text, id::text)) into v_others from public.item_sightings
   where item_id = p_item and user_id is distinct from v_uid;
  if v_others = 0 then
    update public.class_items set retracted_at = now(), updated_at = now() where id = p_item;
  else
    delete from public.item_sightings where item_id = p_item and user_id = v_uid;
    perform private.recompute_item(p_item);
  end if;
end $$;
revoke all on function public.retract_item(uuid) from public, anon;
grant execute on function public.retract_item(uuid) to authenticated;
