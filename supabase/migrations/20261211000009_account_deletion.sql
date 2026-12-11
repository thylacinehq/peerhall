-- Account deletion. What happens to each thing the user owns:
--   deleted:     profile, class memberships, study sessions and blocks, consents, uploaded files
--                (pages and placements cascade), the user's messages in DMs and groups, all DMs, groups left empty
--   anonymised:  kept answers (author_id -> NULL, text stays), class chat messages (author_id -> NULL),
--                timetable set_by, placements the user made by hand (placed_by -> NULL)
--   kept, scrubbed: takedown requests and grievances (user_id -> NULL, name/email blanked) as a compliance record
--   queued:      storage objects of deleted files go to pending_storage_deletions; the worker removes bytes via the Storage API
-- Existing access tokens stay valid until they expire; sign the user out before calling this.

create function private.erase_user(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.pending_storage_deletions (bucket, path)
    select 'notes', storage_path from public.files where uploader_id = p_user and storage_path is not null;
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

  -- Everything else hangs off auth.users with ON DELETE CASCADE / SET NULL.
  delete from auth.users where id = p_user;
end $$;
revoke all on function private.erase_user(uuid) from public;

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  perform private.erase_user(v_uid);
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
