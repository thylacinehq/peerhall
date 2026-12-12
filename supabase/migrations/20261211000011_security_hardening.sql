-- Security hardening found in the pre-alpha audit.
--  1. A user could point their own profile at any college (UPDATE college_id) and so read that
--     college's files, classes and people. College now changes only through join_class().
--  2. A user could insert a files row whose storage_path points into someone else's folder, and the
--     notes_read policy would then let them read that object. The path must sit in the uploader's folder.
--  3. Takedown requests and grievances accepted unbounded text and unlimited volume, and an admin
--     update could rewrite the record. Added length limits, a per-user daily cap, and a trigger that
--     freezes everything except the workflow columns.
--  4. Account deletion now also queues the preview images of the deleted files.

-- 1. Profiles
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;
alter table public.profiles add constraint profiles_display_name_len check (char_length(display_name) <= 80);

-- 2. Files: storage_path must be {uploader}/... and titles are bounded
drop policy files_insert on public.files;
create policy files_insert on public.files for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and (class_id is null or private.is_member(class_id))
    and status = 'uploaded' and taken_down_at is null
    and (storage_path is null or (storage_path like (select auth.uid())::text || '/%' and storage_path !~ '\.\.'))
  );
alter table public.files add constraint files_title_len check (char_length(title) between 1 and 300);

-- 3. Takedowns and grievances
alter table public.takedown_requests
  add constraint takedown_text_len check (
    char_length(requester_name) <= 120
    and char_length(coalesce(requester_email, '')) <= 254
    and char_length(coalesce(target_description, '')) <= 2000
    and char_length(reason) between 1 and 2000);
alter table public.grievances
  add constraint grievance_text_len check (
    char_length(body) between 1 and 5000 and char_length(coalesce(contact_email, '')) <= 254);

create function private.cap_submissions() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare n integer;
begin
  if tg_table_name = 'takedown_requests' then
    select count(*) into n from public.takedown_requests
      where requester_id = new.requester_id and created_at > now() - interval '24 hours';
  else
    select count(*) into n from public.grievances
      where user_id = new.user_id and created_at > now() - interval '24 hours';
  end if;
  if n >= 10 then raise exception 'too many submissions today' using errcode = '54000'; end if;
  return new;
end $$;
revoke all on function private.cap_submissions() from public;
create trigger takedown_cap before insert on public.takedown_requests
  for each row execute function private.cap_submissions();
create trigger grievance_cap before insert on public.grievances
  for each row execute function private.cap_submissions();

-- The log is append-and-progress: only the workflow columns may change, and a closed record is final.
-- Scrubbing the person (account deletion sets requester_id/user_id to NULL) and ON DELETE SET NULL on file_id stay allowed.
create function private.freeze_takedown() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at
     or new.ack_due_at is distinct from old.ack_due_at or new.resolve_due_at is distinct from old.resolve_due_at
     or new.reason is distinct from old.reason or new.target_description is distinct from old.target_description
     or (new.file_id is distinct from old.file_id and new.file_id is not null)
     or (new.requester_id is distinct from old.requester_id and new.requester_id is not null)
     or (new.requester_id is not null and (new.requester_name is distinct from old.requester_name
                                           or new.requester_email is distinct from old.requester_email)) then
    raise exception 'takedown record fields are immutable' using errcode = '42501';
  end if;
  if old.resolved_at is not null and (new.status is distinct from old.status or new.resolved_at is distinct from old.resolved_at
       or new.resolution_note is distinct from old.resolution_note or new.acknowledged_at is distinct from old.acknowledged_at) then
    raise exception 'a closed takedown record is final' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.freeze_takedown() from public;
create trigger takedown_freeze before update on public.takedown_requests
  for each row execute function private.freeze_takedown();

create function private.freeze_grievance() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at
     or new.ack_due_at is distinct from old.ack_due_at or new.resolve_due_at is distinct from old.resolve_due_at
     or new.body is distinct from old.body or new.category is distinct from old.category
     or (new.user_id is distinct from old.user_id and new.user_id is not null)
     or (new.user_id is not null and new.contact_email is distinct from old.contact_email) then
    raise exception 'grievance record fields are immutable' using errcode = '42501';
  end if;
  if old.resolved_at is not null and (new.status is distinct from old.status or new.resolved_at is distinct from old.resolved_at
       or new.response is distinct from old.response or new.acknowledged_at is distinct from old.acknowledged_at) then
    raise exception 'a closed grievance record is final' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.freeze_grievance() from public;
create trigger grievance_freeze before update on public.grievances
  for each row execute function private.freeze_grievance();

-- 4. Account deletion also queues preview images (the worker deletes everything under {file_id}/).
create or replace function private.erase_user(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.pending_storage_deletions (bucket, path)
    select 'notes', storage_path from public.files where uploader_id = p_user and storage_path is not null;
  insert into public.pending_storage_deletions (bucket, path)
    select 'previews', id::text || '/' from public.files where uploader_id = p_user;
  delete from public.files where uploader_id = p_user;

  update public.kept_answers set author_id = null where author_id = p_user;
  update public.class_messages set author_id = null where author_id = p_user;

  delete from public.conversation_messages where author_id = p_user;
  delete from public.conversations where kind = 'dm'
    and id in (select conversation_id from public.conversation_members where user_id = p_user);
  delete from public.conversation_members where user_id = p_user;
  delete from public.conversations c
    where not exists (select 1 from public.conversation_members m where m.conversation_id = c.id);

  update public.takedown_requests
     set requester_id = null, requester_name = 'deleted user', requester_email = null
   where requester_id = p_user;
  update public.grievances set user_id = null, contact_email = null where user_id = p_user;

  delete from auth.users where id = p_user;
end $$;
revoke all on function private.erase_user(uuid) from public;
