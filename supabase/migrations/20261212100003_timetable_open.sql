-- The class timetable is editable by ANY member (founder's decision: no rep gate), with a history of who changed what.
-- Personal overrides are unchanged: study_blocks stay private to their owner and are never written here.
--
-- Conflicting edits: last write wins on the live row, and every change is kept in timetable_history (old and new
-- row, who, when) so a bad edit can be put back by hand or, later, by an undo RPC. A member can make at most 300
-- timetable changes an hour, which bounds what one vandal can do before the others notice.
-- set_by is stamped by a trigger from the JWT, so a member cannot attribute an edit to someone else.

alter table public.timetable_entries add column updated_at timestamptz not null default now();

drop policy timetable_rep_insert on public.timetable_entries;
drop policy timetable_rep_update on public.timetable_entries;
drop policy timetable_rep_delete on public.timetable_entries;
create policy timetable_member_insert on public.timetable_entries for insert to authenticated
  with check (private.is_member(class_id));
create policy timetable_member_update on public.timetable_entries for update to authenticated
  using (private.is_member(class_id)) with check (private.is_member(class_id));
create policy timetable_member_delete on public.timetable_entries for delete to authenticated
  using (private.is_member(class_id));

create table public.timetable_history (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  entry_id uuid not null,  -- no FK: the entry may be deleted, and that is exactly what the history records
  action text not null check (action in ('set', 'change', 'remove')),
  old_row jsonb,
  new_row jsonb,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default clock_timestamp()
);
create index timetable_history_class_idx on public.timetable_history (class_id, changed_at desc);
create index timetable_history_changed_by_idx on public.timetable_history (changed_by);
alter table public.timetable_history enable row level security;
grant select on public.timetable_history to authenticated;
create policy timetable_history_read on public.timetable_history for select to authenticated
  using (private.is_member(class_id) or (select private.is_admin()));

create function private.stamp_timetable() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.set_by := coalesce((select auth.uid()), new.set_by);
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.stamp_timetable() from public;
create trigger timetable_stamp before insert or update on public.timetable_entries
  for each row execute function private.stamp_timetable();

create function private.log_timetable() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.classes where id = old.class_id) then
    return old;  -- the whole class is being deleted
  end if;
  if v_uid is not null then perform private.rate_limit('timetable', v_uid::text, 300, interval '1 hour'); end if;
  insert into public.timetable_history (class_id, entry_id, action, old_row, new_row, changed_by)
    values (coalesce(new.class_id, old.class_id), coalesce(new.id, old.id),
            case tg_op when 'INSERT' then 'set' when 'UPDATE' then 'change' else 'remove' end,
            case when tg_op = 'INSERT' then null else to_jsonb(old) end,
            case when tg_op = 'DELETE' then null else to_jsonb(new) end, v_uid);
  return coalesce(new, old);
end $$;
revoke all on function private.log_timetable() from public;
create trigger timetable_log after insert or update or delete on public.timetable_entries
  for each row execute function private.log_timetable();
