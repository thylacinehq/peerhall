-- A notice's due day in the class's own time zone, not always Asia/Kolkata.
-- post_or_merge and recompute_item wrote class_items.due_day as the date in Asia/Kolkata for every class. Two notices
-- merge when their kind, subject and due day match, so a class in another zone could split one notice in two near
-- midnight, or merge two that fall on different local days. The zone is now the one the app reads for the class:
-- the college's own, else its university's (classInfo in prototype/src/data/api/supabase.ts). Asia/Kolkata is used
-- only when neither is set, or the stored name is not a zone the server knows.
-- The two functions are copied from their latest definitions (20261212100002_class_items.sql and
-- 20261213000102_sybil_resistance.sql) with only the zone expression changed. Existing rows are recomputed once.
-- Idempotent: create or replace, repeatable revokes and grants, and the backfill only touches rows that differ.

-- The date p_due falls on in the class's zone. Null when p_due is null.
create or replace function private.class_due_day(p_class uuid, p_due timestamptz) returns date
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_tz text;
begin
  if p_due is null then return null; end if;
  select coalesce(nullif(trim(col.timezone), ''), nullif(trim(u.timezone), '')) into v_tz
    from public.classes c
    join public.colleges col on col.id = c.college_id
    left join public.universities u on u.id = col.university_id
   where c.id = p_class;
  begin
    return (p_due at time zone coalesce(v_tz, 'Asia/Kolkata'))::date;
  exception when invalid_parameter_value then
    -- A zone name the server does not know must not stop a class from posting.
    return (p_due at time zone 'Asia/Kolkata')::date;
  end;
end $$;
revoke all on function private.class_due_day(uuid, timestamptz) from public, anon, authenticated;

-- ---------- recompute_item ----------
create or replace function private.recompute_item(p_item uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_due timestamptz; v_all boolean := false; v_title text; v_subject uuid;
  v_seen int; v_flags int; v_state text; v_hide boolean; v_class uuid;
begin
  select class_id into v_class from public.class_items where id = p_item;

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

-- ---------- post_or_merge ----------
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

-- ---------- existing rows ----------
update public.class_items i
   set due_day = private.class_due_day(i.class_id, i.due)
 where i.due is not null and i.due_day is distinct from private.class_due_day(i.class_id, i.due);
