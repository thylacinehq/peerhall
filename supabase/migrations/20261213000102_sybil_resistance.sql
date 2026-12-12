-- Sybil resistance for confirmations and flags (research 2026-12-13, item 9).
-- Accounts are cheap, so a vote only COUNTS once its voter has been in the class for private.vote_tenure() (72 hours,
-- the one constant). Votes from newer members are still recorded (history, and they age in); until they do they weigh
-- nothing toward seen_via, the checked date, the title/subject/date tallies, or hiding.
--   votes = sightings of kind confirm, correct and merge (a merge is a repeat post, i.e. a "me too"), and every flag.
--   NOT votes: the creating 'post', so a brand-new class can still make its first notice and a lone poster is never
--   silenced; and sightings whose person is gone (account deleted, user_id NULL), who already counted.
-- Maturing is judged when an item is recomputed (on the next post, confirm, correct or flag), so a card can show a
-- newcomer's vote as not yet counting for a while after the 72 hours; item_confirmers() reports the live truth.
-- Fallback: if nothing on an item counts (the poster retracted), all sightings are used so the card keeps its date.

create function private.vote_tenure() returns interval
language sql immutable set search_path = ''
as $$ select interval '72 hours' $$;

-- Does this person's vote count right now?
create function private.vote_counts(p_user uuid, p_class uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_user is null
      or exists (select 1 from public.class_members m
                  where m.class_id = p_class and m.user_id = p_user
                    and m.joined_at <= now() - private.vote_tenure())
$$;
revoke all on function private.vote_counts(uuid, uuid) from public, anon, authenticated;

-- The sightings that count for an item. Falls back to all of them when none count (the poster retracted).
create function private.effective_sightings(p_item uuid) returns setof public.item_sightings
language sql stable security definer set search_path = ''
as $$
  with counted as (
    select s.* from public.item_sightings s
     where s.item_id = p_item and (s.kind = 'post' or private.vote_counts(s.user_id, s.class_id)))
  select * from counted
  union all
  select s.* from public.item_sightings s
   where s.item_id = p_item and not exists (select 1 from counted)
$$;
revoke all on function private.effective_sightings(uuid) from public, anon, authenticated;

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
         due_day = (v_due at time zone 'Asia/Kolkata')::date, date_state = v_state,
         seen_via = greatest(v_seen, 1), flag_count = v_flags,
         hidden_at = case when v_hide then coalesce(hidden_at, now()) else null end,
         updated_at = now()
   where id = p_item;
end $$;
revoke all on function private.recompute_item(uuid) from public, anon, authenticated;

-- Who has seen this item, for the card ("Anu, Rahul and 3 others"). Members of the class only. One row per person
-- (their latest sighting). `counts` is false while their vote has not aged in; `new_member` marks someone who joined
-- inside the tenure window so the card can say "joined today". Never returns user ids or emails.
create function public.item_confirmers(p_item uuid)
returns table (display_name text, kind text, at timestamptz, counts boolean, new_member boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare v_class uuid := private.item_class(p_item);
begin
  if v_class is null then raise exception 'no such item' using errcode = 'P0002'; end if;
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
