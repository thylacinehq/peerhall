-- The class week in one transaction (staging gaps #4 and #43).
--
-- Before this, the app rewrote the class timetable as "insert every row, then delete every old row": two requests,
-- so a failure in between left duplicates, two people editing at once could double the week, and every tap wrote
-- the whole week to timetable_history (and to the 300-changes-an-hour limit). A class with no rows also had no way
-- to get days and bell times at all, because empty periods were never stored.
--
-- public.replace_timetable(p_class, p_rows, p_if_empty) takes the whole week the app wants and, in one transaction:
--   * deletes the class's rows that are not in it (and exact duplicates left by the old two-step write),
--   * inserts the rows that are new.
--   Rows that did not change are not touched, so a tap is one or two history rows, not the whole week.
--   A free period is a row with no subject and no room: that is how a week that was just set up keeps its bell times.
--   p_if_empty: only when the class has no rows yet ("Set up the week"). Two people setting up at once: the second
--   gets PH0TT and the app says so, instead of silently replacing the first one's week.
-- Times are stored as entered (time without time zone): the class's wall clock, no zone is assumed.
-- Same rules as the table's own policies: any member, not a suspended account. set_by is stamped by the existing
-- trigger and every change still goes to timetable_history.
-- Idempotent: create or replace, and the grants are repeatable.

-- The week the app sent, one row per distinct entry, with a blank room as no room.
create or replace function private.timetable_rows(p_rows jsonb)
returns table (weekday smallint, starts_at time, ends_at time, subject_id uuid, room text)
language sql immutable set search_path = ''
as $$
  select distinct x.weekday, x.starts_at, x.ends_at, x.subject_id, nullif(trim(x.room), '')
    from jsonb_to_recordset(p_rows) as x(weekday smallint, starts_at time, ends_at time, subject_id uuid, room text)
$$;
revoke all on function private.timetable_rows(jsonb) from public, anon, authenticated;

create or replace function public.replace_timetable(p_class uuid, p_rows jsonb, p_if_empty boolean default false)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_member(p_class);
  v_gone int;
  v_new int;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rows must be a list' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 7 * 24 then
    raise exception 'too many periods' using errcode = '22023';
  end if;
  -- One setter at a time per class: a second edit waits for the first to commit, then sees its rows.
  perform 1 from public.classes where id = p_class for update;
  if p_if_empty and exists (select 1 from public.timetable_entries where class_id = p_class) then
    raise exception 'the class timetable is already set' using errcode = 'PH0TT';
  end if;

  if exists (select 1 from private.timetable_rows(p_rows) n
              where n.weekday is null or n.weekday not between 1 and 7
                 or n.starts_at is null or n.ends_at is null or n.ends_at <= n.starts_at
                 or char_length(coalesce(n.room, '')) > 60) then
    raise exception 'a period has a bad day, time or room' using errcode = '22023';
  end if;

  delete from public.timetable_entries e
   where e.class_id = p_class
     and (not exists (select 1 from private.timetable_rows(p_rows) n
                       where n.weekday = e.weekday and n.starts_at = e.starts_at and n.ends_at = e.ends_at
                         and n.subject_id is not distinct from e.subject_id and n.room is not distinct from e.room)
          or exists (select 1 from public.timetable_entries d
                      where d.class_id = p_class and d.id < e.id
                        and d.weekday = e.weekday and d.starts_at = e.starts_at and d.ends_at = e.ends_at
                        and d.subject_id is not distinct from e.subject_id and d.room is not distinct from e.room));
  get diagnostics v_gone = row_count;

  insert into public.timetable_entries (class_id, weekday, starts_at, ends_at, subject_id, room, set_by)
    select p_class, n.weekday, n.starts_at, n.ends_at, n.subject_id, n.room, v_uid
      from private.timetable_rows(p_rows) n
     where not exists (select 1 from public.timetable_entries e
                        where e.class_id = p_class
                          and n.weekday = e.weekday and n.starts_at = e.starts_at and n.ends_at = e.ends_at
                          and n.subject_id is not distinct from e.subject_id and n.room is not distinct from e.room);
  get diagnostics v_new = row_count;

  return v_gone + v_new;
end $$;

revoke all on function public.replace_timetable(uuid, jsonb, boolean) from public, anon;
grant execute on function public.replace_timetable(uuid, jsonb, boolean) to authenticated;
