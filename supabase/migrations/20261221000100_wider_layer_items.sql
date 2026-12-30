-- Notices and calendar dates for the college or for everyone on the syllabus, not only the class (the smart add box).
--
-- PRODUCT RULES (founder's decision, 2026-12-21)
--   * The class layer is unchanged: any member posts, the same thing posted again merges, the class sees it at once.
--   * A post for the college ('college') or for everyone on the syllabus ('ktu', the word files.share_level and
--     private.can_see already use for the university circle) reaches that circle only once a SECOND distinct person
--     has posted the same thing. Until then only its poster (and anyone who merged into it) sees it; the app says
--     "waiting for one more person to confirm".
--   * The count is class_items.seen_via. For a wider item it is the first poster plus every OTHER person who posted
--     the same thing from an account past the vote tenure (20261213000102). Unlike the class layer there is no
--     fallback to counting everyone when nobody qualifies, and a deleted account's repeat post stops counting: both
--     would let two brand-new accounts confirm each other.
--
-- MERGE RULE (wider items; mirrors prototype/src/data/api/demo-wide.ts)
--   A wider post joins an existing item of the same layer and circle (college_id for 'college', university_id for
--   'ktu'), not retracted, only when kind, date (and time) and title (lower-cased, trimmed) are all equal. The same
--   source text alone is not enough: the second person must have posted the title and date that everyone will read.
--   Each sighting keeps the poster's OWN class in item_sightings.class_id, so vote tenure is checked in that class.
--   Class posts (post_or_merge) never merge into a wider item, and the other way round.
--   The pasted message is not stored on a wider item (source_text stays null): only the title, kind and date go wide.
--
-- WHO CAN DO WHAT TO A WIDER ITEM
--   * correct and confirm are refused: one person's edit would change what two people agreed on. Post it again instead.
--   * Anyone who can read it can flag it; anyone who posted it can take their own post back, from any class.
--   * item_confirmers names nobody: the people are in other classes.
-- Idempotent where it can be: if not exists, create or replace, drop policy if exists.

alter table public.class_items add column if not exists layer text not null default 'class';
alter table public.class_items add column if not exists college_id uuid references public.colleges (id) on delete cascade;
alter table public.class_items add column if not exists university_id uuid references public.universities (id) on delete cascade;
alter table public.class_items drop constraint if exists class_items_layer_check;
alter table public.class_items add constraint class_items_layer_check check (
  layer = 'class'
  or (layer = 'college' and college_id is not null)
  or (layer = 'ktu' and university_id is not null));

create index if not exists class_items_wide_idx on public.class_items (layer, college_id, university_id, kind, due_day)
  where layer <> 'class' and retracted_at is null;
create index if not exists class_items_college_idx on public.class_items (college_id);
create index if not exists class_items_university_idx on public.class_items (university_id);

-- Distinct people a wider item needs before anyone but its posters can read it. One constant, like the flag threshold.
create or replace function private.wide_confirmers() returns int
language sql immutable set search_path = ''
as $$ select 2 $$;
revoke all on function private.wide_confirmers() from public, anon, authenticated;
grant execute on function private.wide_confirmers() to authenticated;

-- Has the signed-in person posted, merged, confirmed or corrected this item? Security definer so the read policy on
-- class_items can ask without going through item_sightings' own policy (which reads class_items: a loop).
create or replace function private.has_sighting(p_item uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.item_sightings where item_id = p_item and user_id = (select auth.uid()))
$$;
revoke all on function private.has_sighting(uuid) from public, anon, authenticated;
grant execute on function private.has_sighting(uuid) to authenticated;

-- ---------- who can read an item ----------
drop policy if exists class_items_read on public.class_items;
create policy class_items_read on public.class_items for select to authenticated
  using (
    (select private.is_admin())
    or (hidden_at is null and retracted_at is null and (
          (layer = 'class' and private.is_member(class_id))
          -- a wider item that still waits: only the people who posted it
          or (layer <> 'class' and private.is_active() and (created_by = (select auth.uid()) or private.has_sighting(id)))
          -- a confirmed wider item: everyone in that college, or under that university
          or (layer <> 'class' and seen_via >= private.wide_confirmers()
              and private.can_see(layer, null, college_id, university_id, null)))));

-- ---------- post_or_merge: class posts never merge into a wider item ----------
-- Copied from its latest definition (20261217000700_notice_due_day_timezone.sql); the changes are `i.layer = 'class'`, and
-- for a calendar's rows (p_source_kind = 'upload'): two rows are the same notice only when their titles are equal too
-- (two papers on one day are two exams), and they have their own hourly allowance, since a calendar is many rows.
create or replace function public.post_or_merge(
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
  v_day date := private.class_due_day(p_class, p_due);
  v_item uuid;
  v_row public.class_items;
begin
  if char_length(v_title) not between 1 and 200 then raise exception 'title must be 1 to 200 characters' using errcode = '22023'; end if;
  if p_text is not null and char_length(p_text) > 4000 then raise exception 'text is too long' using errcode = '22023'; end if;
  v_hash := case when char_length(v_norm) >= 12 then encode(sha256(convert_to(v_norm, 'utf8')), 'hex') end;
  if p_source_kind = 'upload' then
    perform private.rate_limit('post_upload', v_uid::text, 120, interval '1 hour');
  else
    perform private.rate_limit('post', v_uid::text, 30, interval '1 hour');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_class::text, 0));  -- two simultaneous posts of one notice merge

  select i.id into v_item
    from public.class_items i
   where i.class_id = p_class and i.layer = 'class' and i.retracted_at is null
     and (p_source_kind is distinct from 'upload' or lower(i.title) = lower(v_title))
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

-- ---------- post_wide_item ----------
-- Post for the college or for everyone on the syllabus. The poster must be a member of p_class; the circle is that
-- class's college (or its university). No subject: subjects belong to one program.
create or replace function public.post_wide_item(
  p_class uuid, p_layer text, p_kind text, p_title text, p_text text default null,
  p_due timestamptz default null, p_all_day boolean default false, p_due_checked boolean default false,
  p_source_kind text default 'paste')
returns public.class_items
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_member(p_class);
  v_college uuid;
  v_univ uuid;
  v_title text := trim(coalesce(p_title, ''));
  v_norm text := trim(regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', ' ', 'g'));
  v_hash text;
  v_all boolean := coalesce(p_all_day, false) and p_due is not null;
  v_checked boolean := coalesce(p_due_checked, false) and p_due is not null;
  v_item uuid;
  v_row public.class_items;
begin
  if p_layer is null or p_layer not in ('college', 'ktu') then raise exception 'layer must be college or ktu' using errcode = '22023'; end if;
  if char_length(v_title) not between 1 and 200 then raise exception 'title must be 1 to 200 characters' using errcode = '22023'; end if;
  if p_text is not null and char_length(p_text) > 4000 then raise exception 'text is too long' using errcode = '22023'; end if;
  select c.college_id, col.university_id into v_college, v_univ
    from public.classes c join public.colleges col on col.id = c.college_id
   where c.id = p_class;
  v_hash := case when char_length(v_norm) >= 12 then encode(sha256(convert_to(v_norm, 'utf8')), 'hex') end;
  -- A calendar is many rows at once: its own bucket, so one calendar does not use up the day's notice posts.
  perform private.rate_limit('post_wide', v_uid::text, 60, interval '1 hour');
  perform pg_advisory_xact_lock(hashtextextended((case when p_layer = 'ktu' then v_univ else v_college end)::text, 1));

  select i.id into v_item
    from public.class_items i
   where i.layer = p_layer and i.retracted_at is null
     and (case when p_layer = 'ktu' then i.university_id = v_univ else i.college_id = v_college end)
     and i.kind = p_kind and lower(i.title) = lower(v_title)
     and i.due is not distinct from p_due and i.all_day = v_all
   order by i.created_at limit 1;

  if v_item is null then
    insert into public.class_items (class_id, layer, college_id, university_id, kind, title, source_text, due, all_day, source_kind, created_by)
      values (p_class, p_layer, v_college, v_univ, p_kind, v_title, null, p_due, v_all, p_source_kind, v_uid)
      returning id into v_item;
    insert into public.item_sightings (item_id, class_id, user_id, kind, source_kind, text_hash, title, due, all_day, due_checked)
      values (v_item, p_class, v_uid, 'post', p_source_kind, v_hash, v_title, p_due, v_all, v_checked);
  elsif not exists (select 1 from public.item_sightings s
                     where s.item_id = v_item and s.user_id = v_uid and s.text_hash is not distinct from v_hash
                       and s.due is not distinct from p_due and s.all_day = v_all
                       and s.due_checked = v_checked) then
    -- The poster's own class goes on the sighting: their vote tenure is checked there.
    insert into public.item_sightings (item_id, class_id, user_id, kind, source_kind, text_hash, due, all_day, due_checked)
      values (v_item, p_class, v_uid, 'merge', p_source_kind, v_hash, p_due, v_all, v_checked);
  end if;
  perform private.recompute_item(v_item);
  select * into v_row from public.class_items where id = v_item;
  return v_row;
end $$;
revoke all on function public.post_wide_item(uuid, text, text, text, text, timestamptz, boolean, boolean, text) from public, anon;
grant execute on function public.post_wide_item(uuid, text, text, text, text, timestamptz, boolean, boolean, text) to authenticated;

-- ---------- counting, correcting, flagging and taking back a wider item ----------
-- Each is copied from its latest definition; class items behave exactly as before.

-- Who may flag or take back an item: a member of its class, or for a wider item anyone who can read it (its posters
-- while it waits, its whole circle once confirmed).
create or replace function private.require_item_reader(p_item uuid, p_class uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_it public.class_items;
begin
  select * into v_it from public.class_items where id = p_item;
  if v_it.layer = 'class' then return private.require_member(p_class); end if;
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not private.is_active() then raise exception 'account suspended' using errcode = 'PH002'; end if;
  if private.has_sighting(p_item) or (v_it.hidden_at is null and v_it.retracted_at is null
     and v_it.seen_via >= private.wide_confirmers()
     and private.can_see(v_it.layer, null, v_it.college_id, v_it.university_id, null)) then
    return v_uid;
  end if;
  raise exception 'no such item' using errcode = 'P0002';
end $$;
revoke all on function private.require_item_reader(uuid, uuid) from public, anon, authenticated;

-- From 20261217000700.
create or replace function private.recompute_item(p_item uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_due timestamptz; v_all boolean := false; v_title text; v_subject uuid;
  v_seen int; v_flags int; v_state text; v_hide boolean; v_class uuid; v_layer text;
begin
  select class_id, layer into v_class, v_layer from public.class_items where id = p_item;

  -- date: one current vote per person
  with latest as (
    select distinct on (coalesce(user_id::text, id::text)) due, all_day, created_at
      from private.effective_sightings(p_item) where due is not null
     order by coalesce(user_id::text, id::text), created_at desc, id desc),
  tally as (select due, all_day, count(*) n, max(created_at) at from latest group by due, all_day)
  select due, all_day into v_due, v_all from tally order by n desc, at desc limit 1;
  v_all := coalesce(v_all, false);

  with latest as (
    select distinct on (coalesce(user_id::text, id::text)) title, created_at
      from private.effective_sightings(p_item) where title is not null
     order by coalesce(user_id::text, id::text), created_at desc, id desc),
  tally as (select title, count(*) n, max(created_at) at from latest group by title)
  select title into v_title from tally order by n desc, at desc limit 1;

  with latest as (
    select distinct on (coalesce(user_id::text, id::text)) subject_id, created_at
      from private.effective_sightings(p_item) where subject_id is not null
     order by coalesce(user_id::text, id::text), created_at desc, id desc),
  tally as (select subject_id, count(*) n, max(created_at) at from latest group by subject_id)
  select subject_id into v_subject from tally order by n desc, at desc limit 1;

  v_state := case
    when v_due is null then 'none'
    when exists (select 1 from private.effective_sightings(p_item)
                  where due_checked and due = v_due and all_day = v_all) then 'checked'
    else 'inferred' end;

  select count(distinct coalesce(user_id::text, id::text)) into v_seen from private.effective_sightings(p_item);
  select count(*) into v_flags from public.item_flags f where f.item_id = p_item and private.vote_counts(f.user_id, v_class);
  if v_layer <> 'class' then
    -- Wider items: the first poster, plus other people past the tenure in the class they posted from. No fallback.
    select count(distinct coalesce(user_id::text, id::text)) into v_seen from public.item_sightings
     where item_id = p_item and (kind = 'post' or (user_id is not null and private.vote_counts(user_id, class_id)));
    -- A flag counts from anyone past the tenure in any class: readers are not all in the first poster's.
    select count(*) into v_flags from public.item_flags f where f.item_id = p_item and exists (
      select 1 from public.class_members m where m.user_id = f.user_id and m.joined_at <= now() - private.vote_tenure());
  end if;
  v_hide := v_flags >= private.removal_flag_threshold() and v_flags > v_seen;

  update public.class_items
     set title = coalesce(v_title, title), subject_id = v_subject, due = v_due, all_day = v_all,
         due_day = private.class_due_day(v_class, v_due), date_state = v_state,
         seen_via = greatest(v_seen, 1), flag_count = v_flags,
         hidden_at = case when v_hide then coalesce(hidden_at, now()) else null end,
         updated_at = now()
   where id = p_item;
end $$;
revoke all on function private.recompute_item(uuid) from public, anon, authenticated;

-- From 20261212100002.
create or replace function public.correct_item(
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
  if exists (select 1 from public.class_items where id = p_item and layer <> 'class') then
    raise exception 'post it yourself to confirm a notice for more than the class' using errcode = '42501';
  end if;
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

create or replace function public.confirm_item(p_item uuid) returns public.class_items
language plpgsql security definer set search_path = ''
as $$
declare
  v_class uuid := private.item_class(p_item);
  v_uid uuid;
  v_it public.class_items;
begin
  if v_class is null then raise exception 'no such item' using errcode = 'P0002'; end if;
  if exists (select 1 from public.class_items where id = p_item and layer <> 'class') then
    raise exception 'post it yourself to confirm a notice for more than the class' using errcode = '42501';
  end if;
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

create or replace function public.flag_item(p_item uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_class uuid := private.item_class(p_item);
  v_uid uuid;
begin
  if v_class is null then raise exception 'no such item' using errcode = 'P0002'; end if;
  v_uid := private.require_item_reader(p_item, v_class);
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

create or replace function public.retract_item(p_item uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_class uuid := private.item_class(p_item);
  v_uid uuid;
  v_others int;
begin
  if v_class is null then raise exception 'no such item' using errcode = 'P0002'; end if;
  v_uid := private.require_item_reader(p_item, v_class);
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

-- From 20261213000102.
create or replace function public.item_confirmers(p_item uuid)
returns table (display_name text, kind text, at timestamptz, counts boolean, new_member boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare v_class uuid := private.item_class(p_item);
begin
  if v_class is null then raise exception 'no such item' using errcode = 'P0002'; end if;
  if exists (select 1 from public.class_items where id = p_item and layer <> 'class') then return; end if;
  perform private.require_member(v_class);
  return query
    select coalesce(nullif(trim(p.display_name), ''), 'A classmate'), l.kind, l.created_at,
           (l.kind = 'post' or private.vote_counts(l.user_id, v_class)),
           not private.vote_counts(l.user_id, v_class)
      from (select distinct on (s.user_id) s.user_id, s.kind, s.created_at
              from public.item_sightings s where s.item_id = p_item and s.user_id is not null
             order by s.user_id, s.created_at desc, s.id desc) l
      left join public.profiles p on p.id = l.user_id
     order by l.created_at
     limit 200;
end $$;
revoke all on function public.item_confirmers(uuid) from public, anon;
grant execute on function public.item_confirmers(uuid) to authenticated;
