-- Notices and calendar dates for the college or for everyone on the syllabus, not only the class (the smart add box).
--
-- PRODUCT RULES (founder's decision, 2026-12-21)
--   * The class layer is unchanged: any member posts, the same thing posted again merges, the class sees it at once.
--   * A post for the college ('college') or for everyone on the syllabus ('ktu', the word files.share_level and
--     private.can_see already use for the university circle) reaches that circle only once a SECOND distinct person
--     has posted the same thing. Until then only its poster (and anyone who merged into it) sees it; the app says
--     "waiting for one more person to confirm".
--   * The count is class_items.seen_via, which recompute_item already takes from private.effective_sightings: a
--     brand-new account (vote tenure, 20261213000102) does not count as the second person.
--
-- MERGE RULE (wider items; mirrors prototype/src/data/api/demo-wide.ts)
--   A wider post joins an existing item of the same layer and circle (college_id for 'college', university_id for
--   'ktu'), not retracted, when
--     (a) its normalised text hash equals the hash of any sighting of that item, or
--     (b) it has a date, and kind, due day and title (lower-cased, trimmed) are all equal.
--   Each sighting keeps the poster's OWN class in item_sightings.class_id, so vote tenure is checked in that class.
--   Class posts (post_or_merge) never merge into a wider item, and the other way round.
--
-- NOT CHANGED HERE: confirm_item, correct_item, flag_item and retract_item still require membership of the item's
-- class (its first poster's). A college-mate in another class confirms by posting the same thing; widening flag and
-- correct to the whole circle is follow-up work.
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
create index if not exists item_sightings_text_hash_idx on public.item_sightings (text_hash) where text_hash is not null;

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
-- Copied from its latest definition (20261217000700_notice_due_day_timezone.sql); the only change is `i.layer = 'class'`.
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
  perform private.rate_limit('post', v_uid::text, 30, interval '1 hour');
  perform pg_advisory_xact_lock(hashtextextended(p_class::text, 0));  -- two simultaneous posts of one notice merge

  select i.id into v_item
    from public.class_items i
   where i.class_id = p_class and i.layer = 'class' and i.retracted_at is null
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
  v_day date := private.class_due_day(p_class, p_due);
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
     and ((v_hash is not null and exists (select 1 from public.item_sightings s where s.item_id = i.id and s.text_hash = v_hash))
          or (p_due is not null and i.kind = p_kind and i.due_day = v_day and lower(i.title) = lower(v_title)))
   order by i.created_at limit 1;

  if v_item is null then
    insert into public.class_items (class_id, layer, college_id, university_id, kind, title, source_text, due, all_day, source_kind, created_by)
      values (p_class, p_layer, v_college, v_univ, p_kind, v_title, p_text, p_due, coalesce(p_all_day, false), p_source_kind, v_uid)
      returning id into v_item;
    insert into public.item_sightings (item_id, class_id, user_id, kind, source_kind, text_hash, title, due, all_day, due_checked)
      values (v_item, p_class, v_uid, 'post', p_source_kind, v_hash, v_title, p_due, coalesce(p_all_day, false), v_checked);
  elsif not exists (select 1 from public.item_sightings s
                     where s.item_id = v_item and s.user_id = v_uid and s.text_hash is not distinct from v_hash
                       and s.due is not distinct from p_due and s.all_day = coalesce(p_all_day, false)
                       and s.due_checked = v_checked) then
    -- The poster's own class goes on the sighting: their vote tenure is checked there.
    insert into public.item_sightings (item_id, class_id, user_id, kind, source_kind, text_hash, due, all_day, due_checked)
      values (v_item, p_class, v_uid, 'merge', p_source_kind, v_hash, p_due, coalesce(p_all_day, false), v_checked);
  end if;
  perform private.recompute_item(v_item);
  select * into v_row from public.class_items where id = v_item;
  return v_row;
end $$;
revoke all on function public.post_wide_item(uuid, text, text, text, text, timestamptz, boolean, boolean, text) from public, anon;
grant execute on function public.post_wide_item(uuid, text, text, text, text, timestamptz, boolean, boolean, text) to authenticated;
