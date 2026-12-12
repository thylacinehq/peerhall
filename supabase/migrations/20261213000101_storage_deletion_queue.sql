-- Account deletion that really deletes. Findings: research 2026-12-13 items 1 and 2.
--   * Supabase refuses to delete an auth user who owns Storage objects, and rows deleted from public.files left the
--     PDF and its previews in the bucket for ever. So: (a) every deleted files row queues its storage objects, whatever
--     deleted it; (b) erasing a person is split in two. The data wipe stays in SQL (private.erase_user_data); the
--     Edge Function delete-account empties Storage through the Storage API and then deletes the auth user.
--   * Founder decision on shared files: they are NOT deleted by default. A file shared with a class (class_id set or a
--     share_level wider than 'class') stays, with its bytes untouched; the uploader is detached (uploader_id = NULL,
--     which the app shows as "a former member"). p_delete_shared => true also deletes them. A file that is the target of
--     a takedown request that was not rejected is always deleted. The terms must say this (counsel to review).
--   * delete_my_account() is dropped: it deleted auth.users from SQL, which fails on a real project once the user owns
--     objects, and it let a client skip the Storage step. The only way in is the Edge Function (service role).

-- (a) Every deleted file queues its objects: the PDF, and the previews folder {file_id}/.
create function private.queue_file_storage() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.storage_path is not null then
    insert into public.pending_storage_deletions (bucket, path) values ('notes', old.storage_path);
  end if;
  insert into public.pending_storage_deletions (bucket, path) values ('previews', old.id::text || '/');
  return old;
end $$;
revoke all on function private.queue_file_storage() from public;
create trigger files_queue_storage after delete on public.files
  for each row execute function private.queue_file_storage();

-- (b) The data wipe, without touching auth.users and without queueing by hand (the trigger does it).
create function private.erase_user_data(p_user uuid, p_delete_shared boolean default false) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_kept text[];
begin
  delete from public.files f
   where f.uploader_id = p_user
     and (p_delete_shared
          or (f.class_id is null and f.share_level = 'class')
          or exists (select 1 from public.takedown_requests t where t.file_id = f.id and t.status <> 'rejected'));

  -- What is left is shared and kept. Let go of the uploader, and of Storage ownership so the auth user can go.
  select array_agg(storage_path) filter (where storage_path is not null) into v_kept
    from public.files where uploader_id = p_user;
  update public.files set uploader_id = null where uploader_id = p_user;
  if v_kept is not null then
    update storage.objects set owner = null where bucket_id = 'notes' and name = any (v_kept);
    -- Newer Storage versions keep the owner in a second column.
    if exists (select 1 from information_schema.columns
                where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner_id') then
      execute 'update storage.objects set owner_id = null where bucket_id = ''notes'' and name = any ($1)' using v_kept;
    end if;
  end if;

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
end $$;
revoke all on function private.erase_user_data(uuid, boolean) from public, anon, authenticated;

-- Kept for callers inside the database (tests, a SQL-editor emergency): wipe, then delete the auth user.
-- On a real project this fails while the user still owns Storage objects; use the Edge Function.
create or replace function private.erase_user(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.erase_user_data(p_user, false);
  delete from auth.users where id = p_user;
end $$;
revoke all on function private.erase_user(uuid) from public;

-- Called by the Edge Function with the service role, after it has checked the caller's JWT.
create function public.erase_account_data(p_user uuid, p_delete_shared boolean default false) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.erase_user_data(p_user, coalesce(p_delete_shared, false));
end $$;
revoke all on function public.erase_account_data(uuid, boolean) from public, anon, authenticated;
grant execute on function public.erase_account_data(uuid, boolean) to service_role;

drop function public.delete_my_account();
